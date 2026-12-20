-- 2026-12-20: builder accounts, job sites, invoices, change requests, the money book, warehouse spot.
-- Safe to run more than once. Builders only ever reach their own data, and only through the functions below.

-- ── Admin check, tightened: the signed-in user must be the confirmed account that owns an admin email.
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins a join auth.users u on lower(u.email) = lower(a.email)
                 where u.id = auth.uid() and u.email_confirmed_at is not null)
$$;
revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

-- ── Customers: one row per builder. user_id is set when the builder has an account.
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid unique references auth.users (id) on delete set null,
  name text not null default '' check (char_length(name) <= 200),
  business text check (char_length(business) <= 200),
  phone text check (char_length(phone) <= 60),
  email text check (char_length(email) <= 200),
  abn text check (char_length(abn) <= 40),
  terms_days int not null default 0 check (terms_days between 0 and 120),
  linked boolean not null default false, -- Bala has confirmed which past orders are theirs
  notes text check (char_length(notes) <= 2000) -- only Bala sees these
);
create table if not exists public.addresses (
  id bigint generated always as identity primary key,
  customer_id uuid not null references public.customers (id) on delete cascade,
  label text not null default '' check (char_length(label) <= 60),
  line text not null check (char_length(line) between 1 and 300),
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists addresses_customer_idx on public.addresses (customer_id);

-- ── Orders: who it belongs to, where it goes, when it is needed, where it sits in the warehouse, proof of delivery.
alter table public.enquiries add column if not exists customer_id uuid references public.customers (id) on delete set null;
alter table public.enquiries add column if not exists address text;
alter table public.enquiries add column if not exists need_by text;
alter table public.enquiries add column if not exists bay text;
alter table public.enquiries add column if not exists docket_path text;
alter table public.enquiries add column if not exists via text not null default 'website';
do $$ begin
  alter table public.enquiries add constraint enquiries_more_chk check (char_length(address) <= 300 and char_length(need_by) <= 60
    and char_length(bay) <= 60 and char_length(docket_path) <= 300 and via in ('website', 'account', 'whatsapp', 'phone', 'in person', 'email'));
exception when duplicate_object then null; end $$;
create index if not exists enquiries_customer_idx on public.enquiries (customer_id);

-- ── Invoices: Bala's own invoice (photo or PDF), its amount and due date, and whether he has been paid.
create table if not exists public.invoices (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  enquiry_id bigint not null references public.enquiries (id) on delete cascade,
  amount numeric(12, 2) not null check (amount >= 0 and amount < 10000000),
  due_date date,
  file_path text check (char_length(file_path) <= 300),
  paid_on date,
  asked_at timestamptz, -- last time the admin asked "did they pay?" and Bala said no
  reminded_at timestamptz
);
create index if not exists invoices_enquiry_idx on public.invoices (enquiry_id);

-- ── Change requests from builders.
create table if not exists public.change_requests (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  enquiry_id bigint not null references public.enquiries (id) on delete cascade,
  customer_id uuid references public.customers (id) on delete set null,
  message text not null check (char_length(message) between 1 and 1000),
  done_at timestamptz
);
create index if not exists change_requests_enquiry_idx on public.change_requests (enquiry_id);

-- ── The money book: money in and money out, with an optional receipt photo.
create table if not exists public.money (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  day date not null default ((now() at time zone 'Australia/Sydney')::date),
  kind text not null check (kind in ('in', 'out')),
  amount numeric(12, 2) not null check (amount > 0 and amount < 10000000),
  what text not null default '' check (char_length(what) <= 200),
  receipt_path text check (char_length(receipt_path) <= 300),
  invoice_id bigint unique references public.invoices (id) on delete cascade
);
create index if not exists money_day_idx on public.money (day desc);

-- Marking an invoice paid writes "money in" to the book; un-marking takes it out again.
create or replace function private.invoice_paid() returns trigger
language plpgsql security definer set search_path = '' as $$
declare who text;
begin
  if new.paid_on is not null and (tg_op = 'INSERT' or old.paid_on is null) then
    select coalesce(nullif(c.business, ''), c.name, e.name) into who from public.enquiries e left join public.customers c on c.id = e.customer_id where e.id = new.enquiry_id;
    insert into public.money (day, kind, amount, what, invoice_id)
      values (new.paid_on, 'in', greatest(new.amount, 0.01), left('Paid · ' || coalesce(who, '') || ' #' || new.enquiry_id, 200), new.id)
      on conflict (invoice_id) do update set day = excluded.day, amount = excluded.amount;
  elsif new.paid_on is null and tg_op = 'UPDATE' and old.paid_on is not null then
    delete from public.money where invoice_id = new.id;
  elsif new.paid_on is not null and tg_op = 'UPDATE' then
    update public.money set day = new.paid_on, amount = greatest(new.amount, 0.01) where invoice_id = new.id;
  end if;
  return null;
end $$;
revoke all on function private.invoice_paid() from public, anon, authenticated;
drop trigger if exists invoice_paid_trg on public.invoices;
create trigger invoice_paid_trg after insert or update on public.invoices for each row execute function private.invoice_paid();

-- ── Row security: Bala sees and changes everything; builders get nothing directly (only the functions below).
alter table public.customers enable row level security;
alter table public.addresses enable row level security;
alter table public.invoices enable row level security;
alter table public.change_requests enable row level security;
alter table public.money enable row level security;
do $$ declare t text; begin
  foreach t in array array['customers', 'addresses', 'invoices', 'change_requests', 'money'] loop
    execute format('drop policy if exists "admins do everything" on public.%I', t);
    execute format('create policy "admins do everything" on public.%I for all to authenticated using (private.is_admin()) with check (private.is_admin())', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
grant update (status, notes, due_date, quote, customer_id, address, need_by, bay, docket_path, items, name, phone, email, suburb, business, via) on public.enquiries to authenticated;
grant select (id, created_at, kind, name, phone, email, suburb, business, abn, message, items, status, status_at, notes, due_date, quote, log,
              customer_id, address, need_by, bay, docket_path, via) on public.enquiries to authenticated;

-- ── Spam limits apply to the public only; Bala adding a phone order is never limited.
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
-- The browser can only send the public enquiry fields. Tying an order to a customer happens only inside the checked functions
-- (acct_send for builders, admin_add_order for Bala), which run with the owner's rights.
revoke insert on public.enquiries from anon, authenticated;
grant insert (kind, name, phone, email, suburb, business, abn, message, items) on public.enquiries to anon, authenticated;

create or replace function public.admin_add_order(p jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare nid bigint; c public.customers;
begin
  if not private.is_admin() then raise exception 'Not an admin'; end if;
  if nullif(p ->> 'customer_id', '') is not null then select * into c from public.customers where id = (p ->> 'customer_id')::uuid; end if;
  if jsonb_typeof(coalesce(p -> 'items', '[]'::jsonb)) <> 'array' then raise exception 'Bad items'; end if;
  insert into public.enquiries (kind, name, phone, email, business, suburb, message, items, customer_id, address, need_by, via, notes, due_date)
  values ('Order', left(coalesce(nullif(p ->> 'name', ''), nullif(c.business, ''), c.name, 'Customer'), 200), left(coalesce(nullif(p ->> 'phone', ''), nullif(c.phone, ''), '-'), 60),
          nullif(left(coalesce(p ->> 'email', c.email), 200), ''), nullif(left(coalesce(p ->> 'business', c.business), 200), ''), nullif(left(p ->> 'suburb', 200), ''),
          nullif(left(p ->> 'message', 3000), ''), coalesce(p -> 'items', '[]'::jsonb), c.id, nullif(left(p ->> 'address', 300), ''), nullif(left(p ->> 'need_by', 60), ''),
          case when p ->> 'via' in ('whatsapp', 'phone', 'in person', 'email') then p ->> 'via' else 'phone' end, nullif(left(p ->> 'notes', 4000), ''), nullif(p ->> 'due_date', '')::date)
  returning id into nid;
  if nullif(p ->> 'status', '') in ('ordered', 'making', 'ready') then update public.enquiries set status = p ->> 'status' where id = nid; end if;
  return nid;
end $$;

-- ── Private files: invoices, dockets and receipts. Path: o/<order id>/... for an order's papers, money/... for receipts.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('docs', 'docs', false, 8388608, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.my_customer_id() returns uuid
language sql stable security definer set search_path = '' as $$ select c.id from public.customers c where c.user_id = auth.uid() and auth.uid() is not null $$;
revoke all on function private.my_customer_id() from public, anon;
grant execute on function private.my_customer_id() to authenticated;

drop policy if exists "admins manage docs" on storage.objects;
create policy "admins manage docs" on storage.objects for all to authenticated using (bucket_id = 'docs' and private.is_admin()) with check (bucket_id = 'docs' and private.is_admin());
drop policy if exists "builders read their own papers" on storage.objects;
create or replace function private.owns_order(p_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_id ~ '^[0-9]{1,18}$' and exists (select 1 from public.enquiries e where e.id = p_id::bigint and e.customer_id is not null and e.customer_id = private.my_customer_id())
$$;
revoke all on function private.owns_order(text) from public, anon;
grant execute on function private.owns_order(text) to authenticated;
create policy "builders read their own papers" on storage.objects for select to authenticated
  using (bucket_id = 'docs' and (storage.foldername(name))[1] = 'o' and private.owns_order((storage.foldername(name))[2]));

-- ── What a builder can do, all checked here.
-- Their own profile (made on first sign-in) and job sites.
create or replace function public.acct_me() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); c public.customers; em text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if uid is null then raise exception 'Sign in first' using errcode = 'P0001'; end if;
  if private.is_admin() then return jsonb_build_object('admin', true); end if; -- Bala's own login is not a customer
  select * into c from public.customers where user_id = uid;
  if not found then
    if (select count(*) from public.customers where created_at > now() - interval '1 hour' and user_id is not null) > 100 then
      raise exception 'Too many new accounts right now. Please try again later.' using errcode = 'P0001';
    end if;
    insert into public.customers (user_id, email, name) values (uid, left(em, 200), left(coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', auth.jwt() -> 'user_metadata' ->> 'name', ''), 200))
    returning * into c;
  end if;
  return jsonb_build_object('id', c.id, 'name', c.name, 'business', c.business, 'phone', c.phone, 'email', c.email, 'abn', c.abn,
    'terms_days', c.terms_days, 'linked', c.linked, 'admin', private.is_admin(),
    'addresses', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'label', a.label, 'line', a.line, 'is_default', a.is_default) order by a.is_default desc, a.id)
                           from public.addresses a where a.customer_id = c.id), '[]'::jsonb));
end $$;

create or replace function public.acct_save(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare cid uuid := private.my_customer_id();
begin
  if cid is null then raise exception 'Sign in first' using errcode = 'P0001'; end if;
  update public.customers set
    name = left(trim(coalesce(p ->> 'name', name)), 200), business = nullif(left(trim(coalesce(p ->> 'business', '')), 200), ''),
    phone = nullif(left(regexp_replace(coalesce(p ->> 'phone', ''), '[^0-9+ ()-]', '', 'g'), 60), ''),
    abn = nullif(left(regexp_replace(coalesce(p ->> 'abn', ''), '[^0-9 ]', '', 'g'), 40), '')
  where id = cid;
end $$;

create or replace function public.acct_address(p jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare cid uuid := private.my_customer_id(); aid bigint := nullif(p ->> 'id', '')::bigint; ln text := left(trim(coalesce(p ->> 'line', '')), 300);
        lb text := left(trim(coalesce(p ->> 'label', '')), 60); df boolean := coalesce((p ->> 'is_default')::boolean, false);
begin
  if cid is null then raise exception 'Sign in first' using errcode = 'P0001'; end if;
  if p ->> 'delete' = 'true' then delete from public.addresses where id = aid and customer_id = cid; return aid; end if;
  if ln = '' then raise exception 'Type the address' using errcode = 'P0001'; end if;
  if aid is null then
    if (select count(*) from public.addresses where customer_id = cid) >= 20 then raise exception 'Up to 20 job sites' using errcode = 'P0001'; end if;
    insert into public.addresses (customer_id, label, line, is_default) values (cid, lb, ln, df or not exists (select 1 from public.addresses where customer_id = cid)) returning id into aid;
  else
    update public.addresses set label = lb, line = ln, is_default = df or is_default where id = aid and customer_id = cid;
    if not found then raise exception 'Not found' using errcode = 'P0001'; end if;
  end if;
  if df then update public.addresses set is_default = (id = aid) where customer_id = cid; end if;
  return aid;
end $$;

-- Their orders: only safe columns (never Bala's notes, quote workings or the warehouse spot).
create or replace function public.acct_orders() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id, 'created_at', e.created_at, 'kind', e.kind, 'items', e.items, 'status', e.status, 'status_at', e.status_at,
    'log', e.log, 'due_date', e.due_date, 'address', e.address, 'need_by', e.need_by, 'via', e.via, 'message', e.message,
    'docket', e.docket_path is not null and e.status in ('delivered', 'closed'), 'docket_path', case when e.status in ('delivered', 'closed') then e.docket_path end,
    'invoices', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'amount', i.amount, 'due_date', i.due_date, 'paid', i.paid_on is not null, 'file_path', i.file_path) order by i.id)
                          from public.invoices i where i.enquiry_id = e.id), '[]'::jsonb),
    'changes', coalesce((select jsonb_agg(jsonb_build_object('at', r.created_at, 'message', r.message, 'done', r.done_at is not null) order by r.id)
                         from public.change_requests r where r.enquiry_id = e.id), '[]'::jsonb)
  ) order by e.created_at desc), '[]'::jsonb)
  from public.enquiries e where private.my_customer_id() is not null and e.customer_id = private.my_customer_id()
$$;

-- Send the quote list from their account (spam limits still apply).
create or replace function public.acct_send(p jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare c public.customers; ad text; nid bigint;
begin
  select * into c from public.customers where id = private.my_customer_id();
  if c.id is null then raise exception 'Sign in first' using errcode = 'P0001'; end if;
  if coalesce(c.phone, '') = '' then raise exception 'Add your phone number first' using errcode = 'P0001'; end if;
  if jsonb_typeof(p -> 'items') <> 'array' or jsonb_array_length(p -> 'items') not between 1 and 100 then raise exception 'Your quote list is empty' using errcode = 'P0001'; end if;
  if nullif(p ->> 'address_id', '') is not null then
    select left(case when a.label <> '' then a.label || ': ' else '' end || a.line, 300) into ad from public.addresses a where a.id = (p ->> 'address_id')::bigint and a.customer_id = c.id;
  elsif p ->> 'pickup' = 'true' then ad := 'Pick-up from the warehouse';
  end if;
  insert into public.enquiries (kind, name, phone, email, business, abn, message, items, customer_id, address, need_by, via, suburb)
  values ('Quote request', coalesce(nullif(c.name, ''), 'Account'), c.phone, nullif(c.email, ''), c.business, c.abn, nullif(left(p ->> 'message', 3000), ''), p -> 'items',
          c.id, ad, nullif(left(p ->> 'need_by', 60), ''), 'account', nullif(left(p ->> 'suburb', 200), ''))
  returning id into nid;
  return nid;
end $$;

-- Ask for a change on one of their orders (up to 10 a day).
create or replace function public.acct_change(p_order bigint, p_message text) returns void
language plpgsql security definer set search_path = '' as $$
declare cid uuid := private.my_customer_id(); m text := left(trim(coalesce(p_message, '')), 1000);
begin
  if cid is null then raise exception 'Sign in first' using errcode = 'P0001'; end if;
  if m = '' then raise exception 'Type the change' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.enquiries where id = p_order and customer_id = cid) then raise exception 'Not found' using errcode = 'P0001'; end if;
  if (select count(*) from public.change_requests where customer_id = cid and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Too many changes today. Please call us.' using errcode = 'P0001';
  end if;
  insert into public.change_requests (enquiry_id, customer_id, message) values (p_order, cid, m);
end $$;

-- Delete their account. Their order history stays with Royal Doors as a business record, without the login.
create or replace function public.acct_delete() returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in first' using errcode = 'P0001'; end if;
  if private.is_admin() then raise exception 'The admin account cannot be deleted here' using errcode = 'P0001'; end if;
  delete from public.addresses where customer_id = private.my_customer_id();
  update public.customers set user_id = null, linked = false where user_id = uid;
  delete from auth.users where id = uid;
end $$;

-- Bala: join a new account to the customer he already had (moves orders and job sites, keeps his notes and terms).
create or replace function public.admin_link(p_account uuid, p_existing uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.customers; x public.customers;
begin
  if not private.is_admin() then raise exception 'Not an admin'; end if;
  select * into a from public.customers where id = p_account; select * into x from public.customers where id = p_existing;
  if a.id is null or x.id is null or a.id = x.id or a.user_id is null or x.user_id is not null then raise exception 'Cannot join these' using errcode = 'P0001'; end if;
  update public.enquiries set customer_id = x.id where customer_id = a.id;
  update public.change_requests set customer_id = x.id where customer_id = a.id;
  update public.addresses set customer_id = x.id where customer_id = a.id;
  update public.customers set user_id = null where id = a.id;
  update public.customers set user_id = a.user_id, linked = true, email = coalesce(nullif(x.email, ''), a.email),
    phone = coalesce(nullif(x.phone, ''), a.phone), business = coalesce(nullif(x.business, ''), a.business) where id = x.id;
  delete from public.customers where id = a.id;
end $$;

do $$ declare f text; begin
  foreach f in array array['acct_me()', 'acct_save(jsonb)', 'acct_address(jsonb)', 'acct_orders()', 'acct_send(jsonb)', 'acct_change(bigint, text)', 'acct_delete()', 'admin_link(uuid, uuid)', 'admin_add_order(jsonb)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;

-- A change request sends Bala a phone alert (same limits as new enquiries: 8 an hour, 40 a day).
grant select on public.change_requests to service_role;
create or replace function private.change_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k text; u text; n int;
begin
  select notify_key, notify_url into k, u from private.secrets where id = 1;
  select count(*) into n from public.change_requests c where c.created_at > now() - interval '1 hour';
  if u is not null and n <= 8 then
    perform net.http_post(url := u, body := jsonb_build_object('change', new.id),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-key', k), timeout_milliseconds := 8000);
  end if;
  return null;
exception when others then return null;
end $$;
revoke all on function private.change_notify() from public, anon, authenticated;
drop trigger if exists change_notify_trg on public.change_requests;
create trigger change_notify_trg after insert on public.change_requests for each row execute function private.change_notify();
