-- ── clips: Bala's own short videos (home opening, closing film). Anyone can view, only admins can upload or delete.
--    25 MB per file, MP4 or MOV only. Run this once in the SQL editor to create the bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('clips', 'clips', true, 26214400, array['video/mp4', 'video/quicktime'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "admins upload clips" on storage.objects;
create policy "admins upload clips" on storage.objects for insert to authenticated with check (bucket_id = 'clips' and private.is_admin());
drop policy if exists "admins change clips" on storage.objects;
create policy "admins change clips" on storage.objects for update to authenticated using (bucket_id = 'clips' and private.is_admin());
drop policy if exists "admins delete clips" on storage.objects;
create policy "admins delete clips" on storage.objects for delete to authenticated using (bucket_id = 'clips' and private.is_admin());
