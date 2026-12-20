-- Royal Doors Australia: the admin's authenticator app (a 6-digit code from a phone app, after the password).
-- Safe to run more than once. Run after the 2026-12-21 hardening files.

-- Admin rights: the bound login, signed in with its password, and, once an authenticator app is set up for that login,
-- with its 6-digit code as well (the session's "aal2" level). Before the app is set up, the password alone is enough.
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins a join auth.users u on u.id = a.user_id
                  where u.id = auth.uid() and u.email_confirmed_at is not null)
     and exists (select 1 from jsonb_array_elements(case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end) m
                  where m ->> 'method' = 'password')
     and (not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
          or coalesce(auth.jwt() ->> 'aal', '') = 'aal2')
$$;
revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

