-- Royal Doors Australia: hardening, round 2 (second red-team review). Safe to run more than once.

-- ── 1. Order items: a short list of flat objects with plain values ───────────────────────────────────────────
-- An item whose value was itself an object (for example {"toString":0}) made the admin page throw and stay on
-- "Loading…". Items may now only hold text, numbers, true/false or empty, and no key may shadow a built-in name.
alter table public.enquiries drop constraint if exists enquiries_items_small_chk;
alter table public.enquiries add constraint enquiries_items_small_chk
  check (pg_column_size(items) < 24000 and jsonb_array_length(items) <= 100
         and not jsonb_path_exists(items, '$[*] ? (@.type() != "object")')
         and not jsonb_path_exists(items, '$[*].* ? (@.type() == "object" || @.type() == "array")')
         and not jsonb_path_exists(items, '$[*].keyvalue() ? (@.key like_regex "^(toString|valueOf|toJSON|constructor|__proto__|hasOwnProperty|isPrototypeOf|propertyIsEnumerable|toLocaleString)$")'));

-- ── 2. The email check keeps ? & # out again (they can change a mailto: link) ──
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

-- ── 3. Alerts: one builder cannot use up everyone's alerts ──
create or replace function private.enquiry_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k text; u text; hour_n int; day_n int; mine int;
begin
  select notify_key, notify_url into k, u from private.secrets where id = 1;
  if new.via in ('whatsapp', 'phone', 'in person', 'email') then return null; end if; -- Bala typed it in himself
  if new.customer_id is null then
    -- Website enquiries: up to 8 alerts an hour (the 9th says "many enquiries") and 40 a day.
    select count(*) filter (where e.created_at > now() - interval '1 hour'), count(*) into hour_n, day_n
      from public.enquiries e where e.created_at > now() - interval '1 day' and e.customer_id is null;
  else
    -- Builder accounts: up to 3 alerts a day for each builder, and 60 a day for all of them together.
    select count(*) filter (where e.customer_id = new.customer_id), count(*) into mine, day_n
      from public.enquiries e where e.created_at > now() - interval '1 day' and e.customer_id is not null;
    if mine > 3 or day_n > 60 then return null; end if;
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

create or replace function private.change_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k text; u text; n int; d int; mine int;
begin
  select notify_key, notify_url into k, u from private.secrets where id = 1;
  select count(*) filter (where c.created_at > now() - interval '1 hour'), count(*), count(*) filter (where c.customer_id is not distinct from new.customer_id)
    into n, d, mine from public.change_requests c where c.created_at > now() - interval '1 day';
  if u is not null and mine <= 3 and n <= 12 and d <= 60 then
    perform net.http_post(url := u, body := jsonb_build_object('change', new.id),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-key', k), timeout_milliseconds := 8000);
  end if;
  return null;
exception when others then return null;
end $$;
revoke all on function private.change_notify() from public, anon, authenticated;

-- ── 4. Accounts need a confirmed email; invite codes: one at a time, never on an account that is already joined ──
create or replace function private.my_customer_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select c.id from public.customers c join auth.users u on u.id = c.user_id
   where c.user_id = auth.uid() and auth.uid() is not null and u.email_confirmed_at is not null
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
  if not exists (select 1 from auth.users u where u.id = uid and u.email_confirmed_at is not null) then
    raise exception 'Please confirm your email first' using errcode = 'P0001';
  end if;
  select * into c from public.customers where user_id = uid;
  if not found then
    if (select count(*) from public.customers where created_at > now() - interval '1 hour' and user_id is not null) > 100 then
      raise exception 'Too many new accounts right now. Please try again later.' using errcode = 'P0001';
    end if;
    insert into public.customers (user_id, email, name) values (uid, left(em, 200), left(coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', auth.jwt() -> 'user_metadata' ->> 'name', ''), 200))
    on conflict (user_id) do nothing;
    select * into c from public.customers where user_id = uid;
  elsif em <> '' and c.email is distinct from left(em, 200) then
    update public.customers set email = left(em, 200) where id = c.id returning * into c;
  end if;
  return jsonb_build_object('id', c.id, 'name', c.name, 'business', c.business, 'phone', c.phone, 'email', c.email, 'abn', c.abn,
    'terms_days', c.terms_days, 'linked', c.linked, 'admin', false,
    'addresses', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'label', a.label, 'line', a.line, 'is_default', a.is_default) order by a.is_default desc, a.id)
                           from public.addresses a where a.customer_id = c.id), '[]'::jsonb));
end $$;

create or replace function public.acct_claim(p_code text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me public.customers; x public.customers;
        h text := encode(extensions.digest(upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')), 'sha256'), 'hex');
begin
  select * into me from public.customers where id = private.my_customer_id();
  if me.id is null then raise exception 'Sign in first' using errcode = 'P0001'; end if;
  if me.linked then raise exception 'Your account is already joined to your orders. Call us if something is missing.' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('acct_claim:' || auth.uid()::text)); -- one try at a time, so the 5-a-day limit holds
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

-- Joining by email: the account's email must be confirmed, and the customer's email must be one Bala typed
-- (the admin never copies an email from a website enquiry into a saved customer).
create or replace function public.admin_link(p_account uuid, p_existing uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.customers; x public.customers;
begin
  if not private.is_admin() then raise exception 'Not an admin'; end if;
  select * into a from public.customers where id = p_account; select * into x from public.customers where id = p_existing;
  if a.id is null or x.id is null or a.id = x.id or a.user_id is null or x.user_id is not null then raise exception 'Cannot join these' using errcode = 'P0001'; end if;
  if not exists (select 1 from auth.users u where u.id = a.user_id and u.email_confirmed_at is not null and lower(u.email) = lower(trim(coalesce(a.email, '')))) then
    raise exception 'That account has not confirmed its email yet.' using errcode = 'P0001';
  end if;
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
  foreach f in array array['acct_me()', 'acct_claim(text)', 'admin_link(uuid, uuid)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
