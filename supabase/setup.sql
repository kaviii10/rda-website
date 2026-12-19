-- Royal Doors Australia: Supabase setup. Safe to run more than once.
-- Everyone can read the catalogue and send an enquiry. Only admins (emails in public.admins) can change anything.

-- The whole catalogue (doors, ranges, timbers, Our work photos, business details) as one JSON document.
create table if not exists public.site (
  id int primary key default 1 check (id = 1),
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by text
);

-- Every save keeps the previous version, so a mistake can be undone from the admin.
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

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins a where lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', '')))
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

create or replace function public.site_before_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.site_history (saved_by, data) values (old.updated_by, old.data);
  delete from public.site_history where id not in (select id from public.site_history order by id desc limit 50);
  new.updated_at := now();
  new.updated_by := coalesce(auth.jwt() ->> 'email', new.updated_by);
  return new;
end $$;
drop trigger if exists site_history_trg on public.site;
create trigger site_history_trg before update on public.site for each row execute function public.site_before_update();

alter table public.site enable row level security;
alter table public.site_history enable row level security;
alter table public.admins enable row level security;
alter table public.enquiries enable row level security;

drop policy if exists "anyone reads the catalogue" on public.site;
create policy "anyone reads the catalogue" on public.site for select to anon, authenticated using (true);
drop policy if exists "admins change the catalogue" on public.site;
create policy "admins change the catalogue" on public.site for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admins create the catalogue" on public.site;
create policy "admins create the catalogue" on public.site for insert to authenticated with check (public.is_admin());

drop policy if exists "admins read history" on public.site_history;
create policy "admins read history" on public.site_history for select to authenticated using (public.is_admin());

drop policy if exists "anyone sends an enquiry" on public.enquiries;
create policy "anyone sends an enquiry" on public.enquiries for insert to anon, authenticated with check (done = false);
drop policy if exists "admins read enquiries" on public.enquiries;
create policy "admins read enquiries" on public.enquiries for select to authenticated using (public.is_admin());
drop policy if exists "admins update enquiries" on public.enquiries;
create policy "admins update enquiries" on public.enquiries for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admins delete enquiries" on public.enquiries;
create policy "admins delete enquiries" on public.enquiries for delete to authenticated using (public.is_admin());

grant select on public.site to anon, authenticated;
grant insert, update on public.site to authenticated;
grant select on public.site_history to authenticated;
grant insert on public.enquiries to anon, authenticated;
grant select, update, delete on public.enquiries to authenticated;

-- Photos: anyone can view, only admins can upload or delete. 10 MB per file, images only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "admins upload photos" on storage.objects;
create policy "admins upload photos" on storage.objects for insert to authenticated with check (bucket_id = 'photos' and public.is_admin());
drop policy if exists "admins change photos" on storage.objects;
create policy "admins change photos" on storage.objects for update to authenticated using (bucket_id = 'photos' and public.is_admin());
drop policy if exists "admins delete photos" on storage.objects;
create policy "admins delete photos" on storage.objects for delete to authenticated using (bucket_id = 'photos' and public.is_admin());
