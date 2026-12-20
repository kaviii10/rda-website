-- STOP: on a database that already has the 2026-12 migrations, this old base would undo their security rules.
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'admins' and column_name = 'user_id') then
    raise exception 'setup.sql is the old base. This database has newer rules: run only supabase/migrations/*.sql';
  end if;
end $$;

-- Royal Doors Australia: Supabase setup. Safe to run more than once.
-- Everyone can read the catalogue and send an enquiry (with a spam limit).
-- Only admins (emails in public.admins) can change anything or read enquiries.
-- Helper functions live in the "private" schema, which the public API cannot reach.

create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ── tables ──────────────────────────────────────────────────────────────────────────────────────────────
-- The whole catalogue (doors, ranges, timbers, Our work photos, business details) as one JSON document.
create table if not exists public.site (
  id int primary key default 1 check (id = 1),
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by text
);
-- Every save keeps the previous version (last 50), so a mistake can be undone from the admin.
create table if not exists public.site_history (
  id bigint generated always as identity primary key,
  saved_at timestamptz not null default now(),
  saved_by text,
  data jsonb not null
);
create table if not exists public.admins (email text primary key);
create table if not exists public.enquiries (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  kind text not null default 'Enquiry' check (char_length(kind) <= 40),
  name text not null check (char_length(name) between 1 and 200),
  phone text not null check (char_length(phone) between 1 and 60),
  email text check (char_length(email) <= 200),
  suburb text check (char_length(suburb) <= 200),
  business text check (char_length(business) <= 200),
  abn text check (char_length(abn) <= 40),
  message text check (char_length(message) <= 4000),
  items jsonb not null default '[]' check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 100 and pg_column_size(items) < 40000)
);
alter table public.enquiries add column if not exists sender text; -- salted hash of the sender's IP address, only for the spam limit
-- Order tracking: where each enquiry is up to, Bala's own notes, a due date, the quote he sent and a timeline.
alter table public.enquiries add column if not exists status text not null default 'new';
alter table public.enquiries add column if not exists status_at timestamptz not null default now();
alter table public.enquiries add column if not exists notes text;
alter table public.enquiries add column if not exists due_date date;
alter table public.enquiries add column if not exists quote jsonb;
alter table public.enquiries add column if not exists log jsonb not null default '[]';
do $$ begin
  alter table public.enquiries add constraint enquiries_status_chk check (status in ('new', 'quoted', 'ordered', 'making', 'ready', 'delivered', 'closed'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.enquiries add constraint enquiries_notes_chk check (char_length(notes) <= 4000);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.enquiries add constraint enquiries_quote_chk check (quote is null or (jsonb_typeof(quote) = 'object' and pg_column_size(quote) < 40000));
exception when duplicate_object then null; end $$;
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'enquiries' and column_name = 'done') then
    update public.enquiries set status = 'closed' where done and status = 'new';
    alter table public.enquiries drop column done;
  end if;
end $$;
create index if not exists enquiries_created_idx on public.enquiries (created_at desc);

-- Phone alerts (web push): one row per phone or computer that Bala turned alerts on for.
create table if not exists public.push_subs (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) <= 1000 and endpoint ~ '^https://'),
  p256dh text not null check (char_length(p256dh) between 20 and 200),
  auth text not null check (char_length(auth) between 8 and 100),
  label text check (char_length(label) <= 100),
  created_at timestamptz not null default now()
);

-- Private: a random salt for hashing IPs, password recovery codes, and reset attempts.
create table if not exists private.secrets (id int primary key default 1 check (id = 1), salt text not null default encode(extensions.gen_random_bytes(24), 'hex'));
insert into private.secrets (id) values (1) on conflict do nothing;
alter table private.secrets add column if not exists notify_key text not null default encode(extensions.gen_random_bytes(24), 'hex');
alter table private.secrets add column if not exists notify_url text; -- https://<project>.supabase.co/functions/v1/notify-new (set once, see README)
create table if not exists private.recovery_codes (user_id uuid primary key references auth.users (id) on delete cascade, code_hash text not null, created_at timestamptz not null default now());
create table if not exists private.reset_attempts (id bigint generated always as identity primary key, email text not null, at timestamptz not null default now(), ok boolean not null default false);

-- ── who is an admin ─────────────────────────────────────────────────────────────────────────────────────
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins a where lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', '')))
$$;
revoke all on function private.is_admin() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_admin() to authenticated;

-- The admin page asks "am I an admin?" (runs with the caller's own rights).
create or replace function public.is_admin() returns boolean
language sql stable security invoker set search_path = '' as $$ select private.is_admin() $$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- ── history of every save ───────────────────────────────────────────────────────────────────────────────
create or replace function private.site_before_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.site_history (saved_by, data) values (old.updated_by, old.data);
  delete from public.site_history where id not in (select id from public.site_history order by id desc limit 50);
  new.updated_at := now();
  new.updated_by := coalesce(auth.jwt() ->> 'email', new.updated_by);
  return new;
end $$;
revoke all on function private.site_before_update() from public, anon, authenticated;
drop trigger if exists site_history_trg on public.site;
create trigger site_history_trg before update on public.site for each row execute function private.site_before_update();
drop function if exists public.site_before_update();

-- ── spam limit for enquiries (updated 2026-12-20, see migrations/) ────────────────────
-- Smaller rows: items must be a short list of objects. NOT VALID = existing rows are left alone.
do $$ begin
  alter table public.enquiries add constraint enquiries_items_small_chk
    check (pg_column_size(items) < 24000 and jsonb_array_length(items) <= 100
           and not jsonb_path_exists(items, '$[*] ? (@.type() != "object")')) not valid;
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.enquiries add constraint enquiries_message_small_chk check (char_length(message) <= 3000) not valid;
exception when duplicate_object then null; end $$;

-- Spam limit: one enquiry checked at a time (so parallel sends can't all slip past the count),
-- 5 per sender per 10 minutes and 20 per day, 60 in total per 10 minutes and 200 per day.
create or replace function private.enquiry_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ip text; recent int; mine int; day_all int; day_mine int;
begin
  perform pg_advisory_xact_lock(hashtext('enquiry_guard'));
  ip := coalesce(nullif(current_setting('request.headers', true)::json ->> 'cf-connecting-ip', ''),
                 trim(regexp_replace(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), '^.*,', '')));
  new.sender := encode(extensions.digest((select salt from private.secrets where id = 1) || ip, 'sha256'), 'hex');
  if new.email is not null and new.email <> '' and new.email !~ '^[^@\s?&#<>"]+@[^@\s?&#<>"]+\.[A-Za-z]{2,}$' then
    raise exception 'Please check the email address.' using errcode = 'P0001';
  end if;
  new.created_at := now();
  new.status := 'new'; new.status_at := now(); new.notes := null; new.due_date := null; new.quote := null;
  new.log := jsonb_build_array(jsonb_build_object('at', now(), 'status', 'new'));
  select count(*) filter (where e.sender = new.sender and e.created_at > now() - interval '10 minutes'),
         count(*) filter (where e.created_at > now() - interval '10 minutes'),
         count(*) filter (where e.sender = new.sender),
         count(*)
    into mine, recent, day_mine, day_all
    from public.enquiries e where e.created_at > now() - interval '1 day';
  if mine >= 5 or recent >= 60 or day_mine >= 20 or day_all >= 200 then
    raise exception 'Too many messages right now. Please call us instead.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function private.enquiry_guard() from public, anon, authenticated;
drop trigger if exists enquiry_guard_trg on public.enquiries;
create trigger enquiry_guard_trg before insert on public.enquiries for each row execute function private.enquiry_guard();

-- When Bala changes an order's status, note when (and keep the last 50 steps as a timeline).
create or replace function private.enquiry_on_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.created_at := old.created_at; new.sender := old.sender;
  if new.status is distinct from old.status then
    new.status_at := now();
    new.log := (select coalesce(jsonb_agg(x order by n), '[]'::jsonb) from (
      select x, n from jsonb_array_elements(coalesce(old.log, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('at', now(), 'status', new.status))) with ordinality t(x, n)
      order by n desc limit 50) y);
  else
    new.log := old.log; new.status_at := old.status_at;
  end if;
  return new;
end $$;
revoke all on function private.enquiry_on_update() from public, anon, authenticated;
drop trigger if exists enquiry_update_trg on public.enquiries;
create trigger enquiry_update_trg before update on public.enquiries for each row execute function private.enquiry_on_update();

-- New enquiry: ask the notify-new Edge Function to send a phone alert. Never blocks the enquiry.
create extension if not exists pg_net with schema extensions;
create or replace function private.enquiry_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k text; u text; hour_n int; day_n int;
begin
  select notify_key, notify_url into k, u from private.secrets where id = 1;
  -- Alert limit, so a flood of fake enquiries cannot flood Bala's phone or use up the email quota:
  -- up to 8 alerts an hour (the 9th says "many enquiries") and 40 a day.
  select count(*) filter (where e.created_at > now() - interval '1 hour'), count(*) into hour_n, day_n
    from public.enquiries e where e.created_at > now() - interval '1 day';
  if u is not null and hour_n <= 9 and day_n <= 40 then
    perform net.http_post(url := u, body := jsonb_build_object('id', new.id, 'many', hour_n = 9),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-key', k), timeout_milliseconds := 8000);
  end if;
  return null;
exception when others then return null;
end $$;
revoke all on function private.enquiry_notify() from public, anon, authenticated;
drop trigger if exists enquiry_notify_trg on public.enquiries;
create trigger enquiry_notify_trg after insert on public.enquiries for each row execute function private.enquiry_notify();

-- Devices that get alerts: only those of people who are still admins (used by the notify-new function).
create or replace function public.alert_targets() returns table (id bigint, endpoint text, p256dh text, auth text, user_id uuid)
language sql stable security definer set search_path = '' as $$
  select p.id, p.endpoint, p.p256dh, p.auth, p.user_id from public.push_subs p join auth.users u on u.id = p.user_id
   where exists (select 1 from public.admins a where lower(a.email) = lower(u.email))
$$;
revoke all on function public.alert_targets() from public, anon, authenticated;
grant execute on function public.alert_targets() to service_role;

-- Removing someone from admins also switches off their alerts.
create or replace function private.admin_removed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.push_subs p using auth.users u where u.id = p.user_id and lower(u.email) = lower(old.email);
  return old;
end $$;
revoke all on function private.admin_removed() from public, anon, authenticated;
drop trigger if exists admin_removed_trg on public.admins;
create trigger admin_removed_trg after delete on public.admins for each row execute function private.admin_removed();

-- At most 10 devices with alerts per admin.
create or replace function private.push_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.user_id := auth.uid(); new.created_at := now();
  if (select count(*) from public.push_subs p where p.user_id = auth.uid()) >= 10 then
    raise exception 'Alerts are on for 10 devices already. Turn one off first.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function private.push_guard() from public, anon, authenticated;
drop trigger if exists push_guard_trg on public.push_subs;
create trigger push_guard_trg before insert on public.push_subs for each row execute function private.push_guard();

-- ── password recovery codes (instead of email, which the free plan cannot send to Bala) ─────────────────
-- The admin page makes a random 16-character code, shows it once, and stores only its bcrypt hash here.
create or replace function public.set_recovery_code(code text) returns void
language plpgsql security definer set search_path = '' as $$
declare c text := upper(regexp_replace(coalesce(code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if not private.is_admin() then raise exception 'Not an admin'; end if;
  if length(c) < 16 then raise exception 'Code too short'; end if;
  insert into private.recovery_codes (user_id, code_hash) values (auth.uid(), extensions.crypt(c, extensions.gen_salt('bf', 10)))
  on conflict (user_id) do update set code_hash = excluded.code_hash, created_at = now();
end $$;
revoke all on function public.set_recovery_code(text) from public, anon;
grant execute on function public.set_recovery_code(text) to authenticated;

create or replace function public.has_recovery_code() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.recovery_codes r where r.user_id = auth.uid())
$$;
revoke all on function public.has_recovery_code() from public, anon;
grant execute on function public.has_recovery_code() to authenticated;

-- Used only by the reset-password Edge Function (service role). 5 wrong tries per email per hour, 30 overall.
-- p_consume = false: check only. p_consume = true: check and delete the code (after the new password is saved).
create or replace function public.check_recovery_code(p_email text, p_code text, p_consume boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid; h text; c text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')); e text := lower(trim(coalesce(p_email, '')));
begin
  if (select count(*) from private.reset_attempts a where a.email = e and not a.ok and a.at > now() - interval '1 hour') >= 5
     or (select count(*) from private.reset_attempts a where not a.ok and a.at > now() - interval '1 hour') >= 30 then
    raise exception 'Too many tries' using errcode = 'P0001';
  end if;
  select u.id, r.code_hash into uid, h from auth.users u join private.recovery_codes r on r.user_id = u.id
   where lower(u.email) = e and exists (select 1 from public.admins a where lower(a.email) = e);
  if uid is null or h is null or extensions.crypt(c, h) <> h then
    insert into private.reset_attempts (email, ok) values (e, false);
    return null;
  end if;
  if p_consume then
    delete from private.recovery_codes where user_id = uid;
    insert into private.reset_attempts (email, ok) values (e, true);
  end if;
  delete from private.reset_attempts where at < now() - interval '7 days';
  return uid;
end $$;
revoke all on function public.check_recovery_code(text, text, boolean) from public, anon, authenticated;
grant execute on function public.check_recovery_code(text, text, boolean) to service_role;

-- ── row level security and column rights ────────────────────────────────────────────────────────────────
alter table public.site enable row level security;
alter table public.site_history enable row level security;
alter table public.admins enable row level security;
alter table public.enquiries enable row level security;
alter table public.push_subs enable row level security;
alter table private.secrets enable row level security;
alter table private.recovery_codes enable row level security;
alter table private.reset_attempts enable row level security;

drop policy if exists "anyone reads the catalogue" on public.site;
create policy "anyone reads the catalogue" on public.site for select to anon, authenticated using (true);
drop policy if exists "admins change the catalogue" on public.site;
create policy "admins change the catalogue" on public.site for update to authenticated using (private.is_admin()) with check (private.is_admin());
drop policy if exists "admins create the catalogue" on public.site;
create policy "admins create the catalogue" on public.site for insert to authenticated with check (private.is_admin());

drop policy if exists "admins read history" on public.site_history;
create policy "admins read history" on public.site_history for select to authenticated using (private.is_admin());

drop policy if exists "anyone sends an enquiry" on public.enquiries;
create policy "anyone sends an enquiry" on public.enquiries for insert to anon, authenticated with check (true);
drop policy if exists "admins read enquiries" on public.enquiries;
create policy "admins read enquiries" on public.enquiries for select to authenticated using (private.is_admin());
drop policy if exists "admins update enquiries" on public.enquiries;
create policy "admins update enquiries" on public.enquiries for update to authenticated using (private.is_admin()) with check (private.is_admin());
drop policy if exists "admins delete enquiries" on public.enquiries;
create policy "admins delete enquiries" on public.enquiries for delete to authenticated using (private.is_admin());

drop policy if exists "admins add their own alert devices" on public.push_subs;
create policy "admins add their own alert devices" on public.push_subs for insert to authenticated with check (private.is_admin() and user_id = auth.uid());
drop policy if exists "admins see their own alert devices" on public.push_subs;
create policy "admins see their own alert devices" on public.push_subs for select to authenticated using (private.is_admin() and user_id = auth.uid());
drop policy if exists "admins remove their own alert devices" on public.push_subs;
create policy "admins remove their own alert devices" on public.push_subs for delete to authenticated using (user_id = auth.uid());

-- Only the columns each role needs: the public cannot see who saved last, or send fields it should not set.
revoke all on public.site, public.site_history, public.admins, public.enquiries, public.push_subs from anon, authenticated;
grant select (id, data, updated_at) on public.site to anon, authenticated;
grant update (data) on public.site to authenticated;
grant insert (id, data) on public.site to authenticated;
grant select on public.site_history to authenticated;
grant insert (kind, name, phone, email, suburb, business, abn, message, items) on public.enquiries to anon, authenticated;
grant select (id, created_at, kind, name, phone, email, suburb, business, abn, message, items, status, status_at, notes, due_date, quote, log) on public.enquiries to authenticated;
grant update (status, notes, due_date, quote) on public.enquiries to authenticated;
grant insert (endpoint, p256dh, auth, label) on public.push_subs to authenticated;
grant select (id, endpoint, label, created_at) on public.push_subs to authenticated;
grant delete on public.push_subs to authenticated;
-- The notify-new Edge Function (service role) reads new enquiries and the alert devices, and removes dead devices.
grant select on public.enquiries to service_role;
grant select, delete on public.push_subs to service_role;
grant delete on public.enquiries to authenticated;

-- ── photos: anyone can view, only admins can upload or delete. 10 MB per file, images only ───────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "admins upload photos" on storage.objects;
create policy "admins upload photos" on storage.objects for insert to authenticated with check (bucket_id = 'photos' and private.is_admin());
drop policy if exists "admins change photos" on storage.objects;
create policy "admins change photos" on storage.objects for update to authenticated using (bucket_id = 'photos' and private.is_admin());
drop policy if exists "admins delete photos" on storage.objects;
create policy "admins delete photos" on storage.objects for delete to authenticated using (bucket_id = 'photos' and private.is_admin());

-- ── clips: Bala's own short videos (home opening, closing film). Anyone can view, only admins can upload or delete.
--    12 MB per file, MP4 or MOV only. Run this once in the SQL editor to create the bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('clips', 'clips', true, 12582912, array['video/mp4', 'video/quicktime'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "admins upload clips" on storage.objects;
create policy "admins upload clips" on storage.objects for insert to authenticated with check (bucket_id = 'clips' and private.is_admin());
drop policy if exists "admins change clips" on storage.objects;
create policy "admins change clips" on storage.objects for update to authenticated using (bucket_id = 'clips' and private.is_admin());
drop policy if exists "admins delete clips" on storage.objects;
create policy "admins delete clips" on storage.objects for delete to authenticated using (bucket_id = 'clips' and private.is_admin());
