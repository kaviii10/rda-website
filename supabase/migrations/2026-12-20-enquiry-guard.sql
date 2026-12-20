-- 2026-12-20: tighter enquiry spam limits (red-team finding 1) and well-formed items (finding 2).
-- Safe to run more than once. Paste into Supabase > SQL Editor > Run.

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
