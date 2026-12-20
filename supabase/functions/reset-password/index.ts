// Royal Doors Australia: reset an admin password with the recovery code (no email needed).
// POST { email, code, password }. The code is checked in the database (bcrypt, 5 wrong tries per email
// per hour), the new password is saved, the code app (if any) is turned off, then the code is used up and the admin makes a new one.
import { createClient } from 'npm:@supabase/supabase-js@2';


Deno.serve(async (req) => {
  // Any site may call this: it uses no cookies or logins, and the code check is rate-limited in the database.
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'content-type, apikey, authorization, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply({ error: 'Use POST.' }, 405);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return reply({ error: 'Bad request.' }, 400); }
  const email = String(body.email ?? '').trim().toLowerCase().slice(0, 200);
  const code = String(body.code ?? '').slice(0, 64);
  const password = String(body.password ?? '');
  if (!email || code.replace(/[^A-Za-z0-9]/g, '').length < 16) return reply({ error: 'Type your email and the 16-character recovery code.' }, 400);
  if (password.length < 12 || password.length > 72) return reply({ error: 'The new password needs 12 to 72 characters.' }, 400);

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
  const check = (consume: boolean) => sb.rpc('check_recovery_code', { p_email: email, p_code: code, p_consume: consume });

  const first = await check(false);
  if (first.error) return first.error.message.includes('Too many')
    ? reply({ error: 'Too many wrong tries. Wait an hour, then try again.' }, 429)
    : reply({ error: 'Could not check the code. Try again.' }, 500);
  if (!first.data) return reply({ error: 'That email and recovery code do not match.' }, 400);

  const upd = await sb.auth.admin.updateUserById(first.data as string, { password, user_metadata: { must_change_password: false } });
  if (upd.error) return reply({ error: 'Could not save that password: ' + upd.error.message }, 400);

  // A lost phone is the usual reason for a reset, so the code app is turned off too; the admin sets it up again.
  const fs = await sb.auth.admin.mfa.listFactors({ userId: first.data as string });
  for (const f of fs.data?.factors ?? []) await sb.auth.admin.mfa.deleteFactor({ id: f.id, userId: first.data as string });

  await check(true); // use the code up; the admin page asks for a new one at the next login
  return reply({ ok: true });
});
