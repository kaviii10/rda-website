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
  items jsonb not null default '[]' check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 100 and pg_column_size(items) < 40000),
  done boolean not null default false
);
alter table public.enquiries add column if not exists sender text; -- salted hash of the sender's IP address, only for the spam limit

-- Private: a random salt for hashing IPs, password recovery codes, and reset attempts.
create table if not exists private.secrets (id int primary key default 1 check (id = 1), salt text not null default encode(extensions.gen_random_bytes(24), 'hex'));
insert into private.secrets (id) values (1) on conflict do nothing;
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

-- ── spam limit for enquiries: 5 per sender per 10 minutes, 60 in total per 10 minutes ────────────────────
create or replace function private.enquiry_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ip text; recent int; mine int;
begin
  ip := split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1);
  new.sender := encode(extensions.digest((select salt from private.secrets where id = 1) || ip, 'sha256'), 'hex');
  new.created_at := now();
  new.done := false;
  select count(*) filter (where e.sender = new.sender), count(*) into mine, recent
    from public.enquiries e where e.created_at > now() - interval '10 minutes';
  if mine >= 5 or recent >= 60 then
    raise exception 'Too many messages right now. Please call us instead.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function private.enquiry_guard() from public, anon, authenticated;
drop trigger if exists enquiry_guard_trg on public.enquiries;
create trigger enquiry_guard_trg before insert on public.enquiries for each row execute function private.enquiry_guard();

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

-- Only the columns each role needs: the public cannot see who saved last, or send fields it should not set.
revoke all on public.site, public.site_history, public.admins, public.enquiries from anon, authenticated;
grant select (id, data, updated_at) on public.site to anon, authenticated;
grant update (data) on public.site to authenticated;
grant insert (id, data) on public.site to authenticated;
grant select on public.site_history to authenticated;
grant insert (kind, name, phone, email, suburb, business, abn, message, items) on public.enquiries to anon, authenticated;
grant select (id, created_at, kind, name, phone, email, suburb, business, abn, message, items, done) on public.enquiries to authenticated;
grant update (done) on public.enquiries to authenticated;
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
