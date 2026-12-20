-- Royal Doors Australia: hardening after the red-team review of builder accounts.
-- Safe to run more than once.

-- ── 1. Admin rights belong to one exact login, and only to a password sign-in ──────────────────────────────────
-- Before: any confirmed login with an admin email was admin. With Google and email codes switched on, someone who
-- can sign in to Google with Bala's email, or read his inbox, would have become admin without his password.
alter table public.admins add column if not exists user_id uuid unique references auth.users (id) on delete cascade;
update public.admins a set user_id = u.id from auth.users u
 where a.user_id is null and lower(u.email) = lower(a.email) and u.email_confirmed_at is not null
   and u.created_at < '2026-12-21'; -- only the logins made before builder sign-up existed

-- "This login belongs to an admin", however it signed in. Keeps admin logins out of the builder functions.
create or replace function private.is_admin_user() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    exists (select 1 from public.admins a where a.user_id = auth.uid())
    or exists (select 1 from public.admins a join auth.users u on lower(u.email) = lower(a.email) where u.id = auth.uid()))
$$;
revoke all on function private.is_admin_user() from public, anon;
grant execute on function private.is_admin_user() to authenticated;

-- Admin rights: the bound login, signed in with its password (not Google, not an email code, not a magic link).
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins a join auth.users u on u.id = a.user_id
                  where u.id = auth.uid() and u.email_confirmed_at is not null)
     and exists (select 1 from jsonb_array_elements(case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end) m
                  where m ->> 'method' = 'password')
$$;

create or replace function public.alert_targets()
returns table (id bigint, endpoint text, p256dh text, auth text, user_id uuid)
language sql stable security definer set search_path = '' as $$
  select p.id, p.endpoint, p.p256dh, p.auth, p.user_id from public.push_subs p
   where exists (select 1 from public.admins a where a.user_id = p.user_id)
$$;
revoke all on function public.alert_targets() from public, anon, authenticated;
grant execute on function public.alert_targets() to service_role;

create or replace function private.admin_removed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.push_subs p where p.user_id = old.user_id
     or p.user_id in (select u.id from auth.users u where lower(u.email) = lower(old.email));
  return old;
end $$;
revoke all on function private.admin_removed() from public, anon, authenticated;

-- Recovery codes: only the bound admin login; failed tries for other emails no longer count toward the shared lock.
create or replace function public.check_recovery_code(p_email text, p_code text, p_consume boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid; h text; c text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')); e text := lower(trim(coalesce(p_email, '')));
        known boolean := exists (select 1 from public.admins a where lower(a.email) = e);
begin
  if (select count(*) from private.reset_attempts a where a.email = e and not a.ok and a.at > now() - interval '1 hour') >= 5
     or (known and (select count(*) from private.reset_attempts a where not a.ok and a.at > now() - interval '1 hour') >= 30) then
    raise exception 'Too many tries' using errcode = 'P0001';
  end if;
  select u.id, r.code_hash into uid, h from public.admins a join auth.users u on u.id = a.user_id join private.recovery_codes r on r.user_id = u.id
   where lower(a.email) = e and lower(u.email) = e;
  if uid is null or h is null or extensions.crypt(c, h) <> h then
    if known then insert into private.reset_attempts (email, ok) values (e, false); end if;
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

-- ── 2. Builder side: never the admin's login, never an anonymous session ──────────────────────────────────────
create or replace function private.my_customer_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select c.id from public.customers c
   where c.user_id = auth.uid() and auth.uid() is not null
     and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
     and not private.is_admin_user()
$$;
revoke all on function private.my_customer_id() from public, anon;
grant execute on function private.my_customer_id() to authenticated;

create or replace function public.acct_me() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); c public.customers; em text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if uid is null then raise exception 'Sign in first' using errcode = 'P0001'; end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then raise exception 'Sign in first' using errcode = 'P0001'; end if;
  if private.is_admin_user() then return jsonb_build_object('admin', true); end if; -- Bala's own login is not a customer
  select * into c from public.customers where user_id = uid;
  if not found then
    if (select count(*) from public.customers where created_at > now() - interval '1 hour' and user_id is not null) > 100 then
      raise exception 'Too many new accounts right now. Please try again later.' using errcode = 'P0001';
    end if;
    insert into public.customers (user_id, email, name) values (uid, left(em, 200), left(coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', auth.jwt() -> 'user_metadata' ->> 'name', ''), 200))
    on conflict (user_id) do nothing;
    select * into c from public.customers where user_id = uid;
  elsif em <> '' and c.email is distinct from left(em, 200) then
    update public.customers set email = left(em, 200) where id = c.id returning * into c; -- keep the sign-in email current
  end if;
  return jsonb_build_object('id', c.id, 'name', c.name, 'business', c.business, 'phone', c.phone, 'email', c.email, 'abn', c.abn,
    'terms_days', c.terms_days, 'linked', c.linked, 'admin', false,
    'addresses', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'label', a.label, 'line', a.line, 'is_default', a.is_default) order by a.is_default desc, a.id)
                           from public.addresses a where a.customer_id = c.id), '[]'::jsonb));
end $$;

create or replace function public.acct_delete() returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in first' using errcode = 'P0001'; end if;
  if private.is_admin_user() then raise exception 'The admin account cannot be deleted here' using errcode = 'P0001'; end if;
  delete from public.addresses where customer_id = private.my_customer_id();
  update public.customers set user_id = null, linked = false where user_id = uid;
  delete from auth.users where id = uid;
end $$;

-- Change requests only on orders that are still going.
create or replace function public.acct_change(p_order bigint, p_message text) returns void
language plpgsql security definer set search_path = '' as $$
declare cid uuid := private.my_customer_id(); m text := left(trim(coalesce(p_message, '')), 1000);
begin
  if cid is null then raise exception 'Sign in first' using errcode = 'P0001'; end if;
  if m = '' then raise exception 'Type the change' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.enquiries where id = p_order and customer_id = cid and status not in ('delivered', 'closed')) then
    raise exception 'Not found' using errcode = 'P0001';
  end if;
  if (select count(*) from public.change_requests where customer_id = cid and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Too many changes today. Please call us.' using errcode = 'P0001';
  end if;
  insert into public.change_requests (enquiry_id, customer_id, message) values (p_order, cid, m);
end $$;

-- Change alerts: 8 an hour and 30 a day at most, so they cannot use up the email quota.
create or replace function private.change_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k text; u text; n int; d int;
begin
  select notify_key, notify_url into k, u from private.secrets where id = 1;
  select count(*) filter (where c.created_at > now() - interval '1 hour'), count(*) into n, d
    from public.change_requests c where c.created_at > now() - interval '1 day';
  if u is not null and n <= 8 and d <= 30 then
    perform net.http_post(url := u, body := jsonb_build_object('change', new.id),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-key', k), timeout_milliseconds := 8000);
  end if;
  return null;
exception when others then return null;
end $$;
revoke all on function private.change_notify() from public, anon, authenticated;

-- ── 3. Builders read only the exact papers meant for them ────────────────────────────────────────────────────
-- Before: anything in the order's folder (a docket before delivery, a replaced invoice). Now: only a file the order
-- points to: its invoices, and the docket once the order is delivered.
create or replace function private.can_read_doc(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.my_customer_id() is not null and (
    exists (select 1 from public.invoices i join public.enquiries e on e.id = i.enquiry_id
             where i.file_path = p_name and e.customer_id = private.my_customer_id())
    or exists (select 1 from public.enquiries e where e.docket_path = p_name and e.status in ('delivered', 'closed')
                and e.customer_id = private.my_customer_id()))
$$;
revoke all on function private.can_read_doc(text) from public, anon;
grant execute on function private.can_read_doc(text) to authenticated;
drop policy if exists "builders read their own papers" on storage.objects;
create policy "builders read their own papers" on storage.objects for select to authenticated
  using (bucket_id = 'docs' and private.can_read_doc(name));
drop function if exists private.owns_order(text);

-- ── 4. Spam from the public form cannot block builders' orders or silence their alerts ───────────────────────
create or replace function private.enquiry_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ip text; recent int; mine int; day_all int; day_mine int; adm boolean := private.is_admin();
begin
  perform pg_advisory_xact_lock(hashtext('enquiry_guard'));
  ip := coalesce(nullif(current_setting('request.headers', true)::json ->> 'cf-connecting-ip', ''),
                 trim(regexp_replace(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), '^.*,', '')));
  new.sender := encode(extensions.digest((select salt from private.secrets where id = 1) || coalesce(ip, ''), 'sha256'), 'hex');
  if new.email is not null and new.email <> '' and new.email !~ '^[^@\s<>"]+@[^@\s<>"]+\.[A-Za-z]{2,}$' then
    raise exception 'Please check the email address.' using errcode = 'P0001';
  end if;
  new.created_at := now();
  new.status := 'new'; new.status_at := now(); new.notes := case when adm then new.notes else null end;
  new.due_date := case when adm then new.due_date else null end; new.quote := null; new.bay := null; new.docket_path := null;
  new.log := jsonb_build_array(jsonb_build_object('at', now(), 'status', 'new'));
  if adm then return new; end if;
  if new.customer_id is not null then -- only acct_send can set this for a builder (the column cannot be sent directly)
    select count(*) filter (where e.created_at > now() - interval '1 hour'), count(*) into mine, day_mine
      from public.enquiries e where e.customer_id = new.customer_id and e.created_at > now() - interval '1 day';
    if mine >= 10 or day_mine >= 30 then raise exception 'Too many orders right now. Please call us.' using errcode = 'P0001'; end if;
    return new;
  end if;
  select count(*) filter (where e.sender = new.sender and e.created_at > now() - interval '10 minutes'),
         count(*) filter (where e.created_at > now() - interval '10 minutes'),
         count(*) filter (where e.sender = new.sender),
         count(*)
    into mine, recent, day_mine, day_all
    from public.enquiries e where e.created_at > now() - interval '1 day' and e.customer_id is null;
  if mine >= 5 or recent >= 60 or day_mine >= 20 or day_all >= 200 then
    raise exception 'Too many messages right now. Please call us instead.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function private.enquiry_guard() from public, anon, authenticated;

create or replace function private.enquiry_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k text; u text; hour_n int; day_n int;
begin
  select notify_key, notify_url into k, u from private.secrets where id = 1;
  -- Website enquiries: up to 8 alerts an hour (the 9th says "many enquiries") and 40 a day.
  -- Builder-account and phone orders count on their own: up to 25 a day.
  if new.via in ('whatsapp', 'phone', 'in person', 'email') then return null; end if; -- Bala typed it in himself
  if new.customer_id is null then
    select count(*) filter (where e.created_at > now() - interval '1 hour'), count(*) into hour_n, day_n
      from public.enquiries e where e.created_at > now() - interval '1 day' and e.customer_id is null;
  else
    select count(*) into day_n from public.enquiries e where e.created_at > now() - interval '1 day' and e.customer_id is not null;
    if day_n > 25 then return null; end if;
    hour_n := 0; day_n := 0;
  end if;
  if u is not null and hour_n <= 9 and day_n <= 40 then
    perform net.http_post(url := u, body := jsonb_build_object('id', new.id, 'many', hour_n = 9),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-key', k), timeout_milliseconds := 8000);
  end if;
  return null;
exception when others then return null;
end $$;
revoke all on function private.enquiry_notify() from public, anon, authenticated;

-- ── 5. Joining a login to an existing customer: by Bala's invite code, never by what the builder typed ────────
-- Name, business, phone and ABN can be copied off a van. Only the sign-in email is checked, so:
--   * Bala sends an invite code to the number HE already has; the builder types it in their account, or
--   * Bala joins them himself only when the sign-in email is the email he has on file.
alter table public.customers add column if not exists invite_hash text;
alter table public.customers add column if not exists invite_until timestamptz;
create table if not exists private.claim_attempts (user_id uuid not null, at timestamptz not null default now());
create index if not exists claim_attempts_user_idx on private.claim_attempts (user_id, at);
alter table private.claim_attempts enable row level security;
revoke all on private.claim_attempts from public, anon, authenticated;

create or replace function public.admin_invite(p_customer uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare raw text := upper(encode(extensions.gen_random_bytes(6), 'hex'));
begin
  if not private.is_admin() then raise exception 'Not an admin'; end if;
  update public.customers set invite_hash = encode(extensions.digest(raw, 'sha256'), 'hex'), invite_until = now() + interval '14 days'
   where id = p_customer and user_id is null;
  if not found then raise exception 'That customer already has a login' using errcode = 'P0001'; end if;
  return substr(raw, 1, 4) || '-' || substr(raw, 5, 4) || '-' || substr(raw, 9, 4);
end $$;

-- A wrong code returns false (no error), so the try is still counted: 5 tries a day.
create or replace function public.acct_claim(p_code text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me public.customers; x public.customers;
        h text := encode(extensions.digest(upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')), 'sha256'), 'hex');
begin
  select * into me from public.customers where id = private.my_customer_id();
  if me.id is null then raise exception 'Sign in first' using errcode = 'P0001'; end if;
  if (select count(*) from private.claim_attempts where user_id = auth.uid() and at > now() - interval '1 day') >= 5 then return false; end if;
  insert into private.claim_attempts (user_id) values (auth.uid());
  delete from private.claim_attempts where at < now() - interval '7 days';
  select * into x from public.customers where invite_hash = h and invite_until > now() and user_id is null for update;
  if x.id is null then return false; end if;
  update public.enquiries set customer_id = x.id where customer_id = me.id;
  update public.change_requests set customer_id = x.id where customer_id = me.id;
  update public.addresses set customer_id = x.id where customer_id = me.id;
  update public.customers set user_id = null where id = me.id;
  update public.customers set user_id = auth.uid(), linked = true, invite_hash = null, invite_until = null,
         email = coalesce(nullif(me.email, ''), x.email),
         phone = coalesce(nullif(x.phone, ''), me.phone), business = coalesce(nullif(x.business, ''), me.business), name = coalesce(nullif(x.name, ''), me.name)
   where id = x.id;
  delete from public.customers where id = me.id;
  return true;
end $$;

drop function if exists public.admin_link(uuid, uuid);
create or replace function public.admin_link(p_account uuid, p_existing uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.customers; x public.customers;
begin
  if not private.is_admin() then raise exception 'Not an admin'; end if;
  select * into a from public.customers where id = p_account; select * into x from public.customers where id = p_existing;
  if a.id is null or x.id is null or a.id = x.id or a.user_id is null or x.user_id is not null then raise exception 'Cannot join these' using errcode = 'P0001'; end if;
  if nullif(trim(x.email), '') is null or lower(trim(x.email)) <> lower(trim(coalesce(a.email, ''))) then
    raise exception 'The sign-in email is not the email you have for them. Send them an invite code instead.' using errcode = 'P0001';
  end if;
  update public.enquiries set customer_id = x.id where customer_id = a.id;
  update public.change_requests set customer_id = x.id where customer_id = a.id;
  update public.addresses set customer_id = x.id where customer_id = a.id;
  update public.customers set user_id = null where id = a.id;
  update public.customers set user_id = a.user_id, linked = true, invite_hash = null, invite_until = null,
    phone = coalesce(nullif(x.phone, ''), a.phone), business = coalesce(nullif(x.business, ''), a.business) where id = x.id;
  delete from public.customers where id = a.id;
end $$;

do $$ declare f text; begin
  foreach f in array array['acct_me()', 'acct_delete()', 'acct_change(bigint, text)', 'admin_link(uuid, uuid)', 'admin_invite(uuid)', 'acct_claim(text)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
