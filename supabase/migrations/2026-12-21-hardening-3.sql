-- Royal Doors Australia: hardening, round 3 (defensive review). Safe to run more than once.

-- ── 1. The admin login gets a session only from its password ──────────────────────────────────────────────
-- Supabase calls this before it hands out any sign-in (and on every refresh). For the admin login, a session made by
-- an email code, a magic link, a reset link or Google is refused, so reading Bala's inbox is not enough to get in
-- (not even to set a new password). Switched on in Authentication → Hooks → Customize Access Token.
create or replace function private.admin_token_guard(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (select 1 from public.admins a where a.user_id::text = event ->> 'user_id')
     and not exists (select 1 from jsonb_array_elements(case when jsonb_typeof(event -> 'claims' -> 'amr') = 'array' then event -> 'claims' -> 'amr' else '[]'::jsonb end) m
                     where m ->> 'method' = 'password') then
    return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'This login only works with its password, on the admin page.'));
  end if;
  return event;
end $$;
revoke all on function private.admin_token_guard(jsonb) from public, anon, authenticated;
grant usage on schema private to supabase_auth_admin;
grant execute on function private.admin_token_guard(jsonb) to supabase_auth_admin;

-- Every admin row is tied to a login (no row can later be claimed by whoever signs up with that email first).
alter table public.admins alter column user_id set not null;

-- Recovery codes: matched on the bound login's current email.
create or replace function public.check_recovery_code(p_email text, p_code text, p_consume boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid; h text; c text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')); e text := lower(trim(coalesce(p_email, '')));
        known boolean := exists (select 1 from public.admins a join auth.users u on u.id = a.user_id where lower(u.email) = e);
begin
  if (select count(*) from private.reset_attempts a where a.email = e and not a.ok and a.at > now() - interval '1 hour') >= 5
     or (known and (select count(*) from private.reset_attempts a where not a.ok and a.at > now() - interval '1 hour') >= 30) then
    raise exception 'Too many tries' using errcode = 'P0001';
  end if;
  select u.id, r.code_hash into uid, h from public.admins a join auth.users u on u.id = a.user_id join private.recovery_codes r on r.user_id = u.id
   where lower(u.email) = e;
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

-- ── 2. Builder emails come from the login itself, never from a stored copy ──
create or replace function public.acct_me() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); c public.customers;
        em text := lower(coalesce((select u.email from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null), ''));
begin
  if uid is null then raise exception 'Sign in first' using errcode = 'P0001'; end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then raise exception 'Sign in first' using errcode = 'P0001'; end if;
  if private.is_admin_user() then return jsonb_build_object('admin', true); end if; -- Bala's own login is not a customer
  if em = '' then raise exception 'Please confirm your email first' using errcode = 'P0001'; end if;
  select * into c from public.customers where user_id = uid;
  if not found then
    if (select count(*) from public.customers where created_at > now() - interval '1 hour' and user_id is not null) > 100 then
      raise exception 'Too many new accounts right now. Please try again later.' using errcode = 'P0001';
    end if;
    insert into public.customers (user_id, email, name) values (uid, left(em, 200), left(coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', auth.jwt() -> 'user_metadata' ->> 'name', ''), 200))
    on conflict (user_id) do nothing;
    select * into c from public.customers where user_id = uid;
  elsif c.email is distinct from left(em, 200) then
    update public.customers set email = left(em, 200) where id = c.id returning * into c;
  end if;
  return jsonb_build_object('id', c.id, 'name', c.name, 'business', c.business, 'phone', c.phone, 'email', c.email, 'abn', c.abn,
    'terms_days', c.terms_days, 'linked', c.linked, 'admin', false,
    'addresses', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'label', a.label, 'line', a.line, 'is_default', a.is_default) order by a.is_default desc, a.id)
                           from public.addresses a where a.customer_id = c.id), '[]'::jsonb));
end $$;

-- ── 3. Invite codes live in a private table, keyed (HMAC) with the server secret; 64 bits; 7 days ──
create table if not exists private.invites (
  customer_id uuid primary key references public.customers (id) on delete cascade,
  code_hash text not null unique,
  until timestamptz not null
);
alter table private.invites enable row level security;
revoke all on private.invites from public, anon, authenticated;

create or replace function private.invite_hash(p_code text) returns text
language sql stable security definer set search_path = '' as $$
  select encode(extensions.hmac(upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')), (select s.salt from private.secrets s where s.id = 1), 'sha256'), 'hex')
$$;
revoke all on function private.invite_hash(text) from public, anon, authenticated;

create or replace function public.admin_invite(p_customer uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare raw text := upper(encode(extensions.gen_random_bytes(8), 'hex'));
begin
  if not private.is_admin() then raise exception 'Not an admin'; end if;
  if not exists (select 1 from public.customers where id = p_customer and user_id is null) then
    raise exception 'That customer already has a login' using errcode = 'P0001';
  end if;
  insert into private.invites (customer_id, code_hash, until) values (p_customer, private.invite_hash(raw), now() + interval '7 days')
  on conflict (customer_id) do update set code_hash = excluded.code_hash, until = excluded.until;
  return substr(raw, 1, 4) || '-' || substr(raw, 5, 4) || '-' || substr(raw, 9, 4) || '-' || substr(raw, 13, 4);
end $$;

create or replace function public.acct_claim(p_code text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me public.customers; x public.customers; h text := private.invite_hash(p_code);
begin
  perform pg_advisory_xact_lock(hashtext('acct_claim:' || coalesce(auth.uid()::text, '')));
  select * into me from public.customers where id = private.my_customer_id() for update;
  if me.id is null then raise exception 'Sign in first' using errcode = 'P0001'; end if;
  if me.linked then raise exception 'Your account is already joined to your orders. Call us if something is missing.' using errcode = 'P0001'; end if;
  if (select count(*) from private.claim_attempts where user_id = auth.uid() and at > now() - interval '1 day') >= 5 then return false; end if;
  insert into private.claim_attempts (user_id) values (auth.uid());
  delete from private.claim_attempts where at < now() - interval '7 days';
  select c.* into x from private.invites i join public.customers c on c.id = i.customer_id
   where i.code_hash = h and i.until > now() and c.user_id is null for update of c;
  if x.id is null then return false; end if;
  delete from private.invites where customer_id = x.id;
  update public.enquiries set customer_id = x.id where customer_id = me.id;
  update public.change_requests set customer_id = x.id where customer_id = me.id;
  update public.addresses set customer_id = x.id where customer_id = me.id;
  update public.customers set user_id = null where id = me.id;
  update public.customers set user_id = auth.uid(), linked = true, email = coalesce(nullif(me.email, ''), x.email),
         phone = coalesce(nullif(x.phone, ''), me.phone), business = coalesce(nullif(x.business, ''), me.business), name = coalesce(nullif(x.name, ''), me.name)
   where id = x.id;
  delete from public.customers where id = me.id;
  return true;
end $$;

-- Joining by email: the login's confirmed email must be the email Bala saved, and none of the customer's
-- orders may carry a different email (the customer might have been built from someone else's enquiry).
create or replace function public.admin_link(p_account uuid, p_existing uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.customers; x public.customers;
begin
  if not private.is_admin() then raise exception 'Not an admin'; end if;
  select * into a from public.customers where id = p_account; select * into x from public.customers where id = p_existing;
  if a.id is null or x.id is null or a.id = x.id or a.user_id is null or x.user_id is not null then raise exception 'Cannot join these' using errcode = 'P0001'; end if;
  if nullif(trim(x.email), '') is null or not exists (select 1 from auth.users u where u.id = a.user_id and u.email_confirmed_at is not null and lower(u.email) = lower(trim(x.email))) then
    raise exception 'The sign-in email is not the email you have for them. Send them an invite code instead.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.enquiries e where e.customer_id = x.id and nullif(trim(e.email), '') is not null and lower(trim(e.email)) <> lower(trim(x.email))) then
    raise exception 'Some of this customer''s orders have a different email. Check them, or send an invite code.' using errcode = 'P0001';
  end if;
  delete from private.invites where customer_id = x.id;
  update public.enquiries set customer_id = x.id where customer_id = a.id;
  update public.change_requests set customer_id = x.id where customer_id = a.id;
  update public.addresses set customer_id = x.id where customer_id = a.id;
  update public.customers set user_id = null where id = a.id;
  update public.customers set user_id = a.user_id, linked = true,
    phone = coalesce(nullif(x.phone, ''), a.phone), business = coalesce(nullif(x.business, ''), a.business) where id = x.id;
  delete from public.customers where id = a.id;
end $$;

alter table public.customers drop column if exists invite_hash;
alter table public.customers drop column if exists invite_until;

-- ── 4. Backstop: an order joins a customer who signs in on the website only if it carries their email ──
-- (admin_link and acct_claim move orders before the login is attached, so they are not affected.)
create or replace function private.enquiry_link_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare uid uuid; em text;
begin
  if new.customer_id is not null and new.customer_id is distinct from old.customer_id then
    select c.user_id into uid from public.customers c where c.id = new.customer_id;
    if uid is not null then
      select lower(u.email) into em from auth.users u where u.id = uid and u.email_confirmed_at is not null;
      if em is null or lower(trim(coalesce(old.email, ''))) <> em then
        raise exception 'This customer signs in on the website. Orders join their account only with the same email, or send them an invite code.' using errcode = 'P0001';
      end if;
    end if;
  end if;
  return new;
end $$;
revoke all on function private.enquiry_link_guard() from public, anon, authenticated;
drop trigger if exists enquiry_link_guard_trg on public.enquiries;
create trigger enquiry_link_guard_trg before update of customer_id on public.enquiries for each row execute function private.enquiry_link_guard();

-- ── 5. Builder orders: also an overall daily ceiling ──
create or replace function private.enquiry_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ip text; recent int; mine int; day_all int; day_mine int; adm boolean := private.is_admin();
begin
  perform pg_advisory_xact_lock(hashtext('enquiry_guard'));
  ip := coalesce(nullif(current_setting('request.headers', true)::json ->> 'cf-connecting-ip', ''),
                 trim(regexp_replace(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), '^.*,', '')));
  new.sender := encode(extensions.digest((select salt from private.secrets where id = 1) || coalesce(ip, ''), 'sha256'), 'hex');
  if new.email is not null and new.email <> '' and new.email !~ '^[^@\s?&#<>"]+@[^@\s?&#<>"]+\.[A-Za-z]{2,}$' then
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
    if mine >= 10 or day_mine >= 30 or (select count(*) from public.enquiries e where e.customer_id is not null and e.via = 'account'
          and e.created_at > now() - interval '1 day') >= 300 then
      raise exception 'Too many orders right now. Please call us.' using errcode = 'P0001';
    end if;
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

-- ── 6. New tables and functions start closed; every grant is written out on purpose ──
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated;

do $$ declare f text; begin
  foreach f in array array['acct_me()', 'acct_claim(text)', 'admin_link(uuid, uuid)', 'admin_invite(uuid)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
