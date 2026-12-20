// Royal Doors Australia: phone alerts (web push) for new enquiries.
// 1. The database calls this when an enquiry arrives (header x-notify-key must match NOTIFY_KEY).
// 2. A logged-in admin can call it with {"test": true} to get a test alert on their own devices.
// Secrets: NOTIFY_KEY, VAPID_PUBLIC, VAPID_PRIVATE, VAPID_SUBJECT (set with `supabase secrets set`).
// Optional email alerts: RESEND_API_KEY and ALERT_EMAIL (a free resend.com account made with ALERT_EMAIL).
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import webpush from "npm:web-push@3.6.7";

const env = (k: string) => Deno.env.get(k) ?? "";
const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
webpush.setVapidDetails(env("VAPID_SUBJECT") || "mailto:admin@example.com", env("VAPID_PUBLIC"), env("VAPID_PRIVATE"));

// Only real push services, so a bad row can never make this function call anything else.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/, /\.notify\.windows\.com$/, /^push\.apple\.com$/];
const extra = env("PUSH_TEST_HOST"); // only set briefly while testing
function allowed(endpoint: string) {
  try { const u = new URL(endpoint); return u.protocol === "https:" && (PUSH_HOSTS.some((r) => r.test(u.hostname)) || (!!extra && u.hostname === extra)); }
  catch { return false; }
}
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
function same(a: string, b: string) { // constant-time compare
  if (!a || !b || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0;
}
const clip = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

async function send(subs: { id: number; endpoint: string; p256dh: string; auth: string }[], msg: Record<string, unknown>) {
  let sent = 0;
  await Promise.all(subs.map(async (s) => {
    if (!allowed(s.endpoint)) return;
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(msg), { TTL: 86400, urgency: "high" });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await admin.from("push_subs").delete().eq("id", s.id); // phone turned alerts off
    }
  }));
  return sent;
}

// Email alert to Bala's own inbox (only if RESEND_API_KEY and ALERT_EMAIL are set). Plain text, no customer data beyond name and suburb.
async function email(subject: string, text: string) {
  const key = env("RESEND_API_KEY"), to = env("ALERT_EMAIL");
  if (!key || !to) return false;
  try {
    const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env("ALERT_FROM") || "RDA website <onboarding@resend.dev>", to: [to], subject: clip(subject, 100), text: text.slice(0, 2000) }) });
    return r.ok;
  } catch { return false; }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return reply(405, { ok: false });
  let body: { id?: unknown; test?: unknown; many?: unknown } = {};
  try { body = await req.json(); } catch { return reply(400, { ok: false }); }

  // Test alert from the admin page: only to the caller's own devices, and only if they are an admin.
  if (body.test === true) {
    const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: u } = await admin.auth.getUser(jwt);
    if (!u?.user?.email) return reply(401, { ok: false, error: "Log in again." });
    const asUser = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${jwt}` } } });
    const { data: isAdmin } = await asUser.rpc("is_admin"); // the same check the database uses
    if (isAdmin !== true) return reply(403, { ok: false });
    const { data: all } = await admin.rpc("alert_targets");
    const subs = (all ?? []).filter((s: { user_id: string }) => s.user_id === u.user.id);
    const sent = await send(subs ?? [], { title: "Alerts are working", body: "You will get an alert like this when a new enquiry comes in.", id: 0 });
    return reply(200, { ok: true, sent });
  }

  // New enquiry, called by the database.
  if (!same(req.headers.get("x-notify-key") ?? "", env("NOTIFY_KEY"))) return reply(401, { ok: false });
  // A builder asked for a change on an order (called by the database).
  const ch = Number((body as { change?: unknown }).change);
  if (Number.isInteger(ch) && ch > 0) {
    const { data: r } = await admin.from("change_requests").select("id, enquiry_id, created_at").eq("id", ch).maybeSingle();
    if (!r || Date.now() - new Date(r.created_at).getTime() > 15 * 60 * 1000) return reply(200, { ok: true, sent: 0 });
    const { data: e } = await admin.from("enquiries").select("id, name").eq("id", r.enquiry_id).maybeSingle();
    const msg = { title: "Change request", body: `${clip(e?.name, 60)} wants a change to order #${r.enquiry_id}`, id: r.enquiry_id };
    const { data: subs } = await admin.rpc("alert_targets");
    const [sent, mailed] = await Promise.all([send(subs ?? [], msg), email(msg.title, `${msg.body}\n\nOpen it:\n${env("ADMIN_URL")}#order/${r.enquiry_id}`)]);
    return reply(200, { ok: true, sent, mailed });
  }
  const id = Number(body.id);
  if (!Number.isInteger(id) || id <= 0) return reply(400, { ok: false });
  const { data: e } = await admin.from("enquiries").select("id, kind, name, suburb, items, created_at").eq("id", id).maybeSingle();
  if (!e || Date.now() - new Date(e.created_at).getTime() > 15 * 60 * 1000) return reply(200, { ok: true, sent: 0 }); // only fresh ones
  const n = Array.isArray(e.items) ? e.items.reduce((a: number, x: { qty?: number }) => a + (Number(x?.qty) || 1), 0) : 0;
  // Fixed titles only: the kind is typed by the public, so it never goes into the alert as-is.
  const title = /quote/i.test(String(e.kind)) ? "New quote request" : /trade/i.test(String(e.kind)) ? "New trade enquiry" : "New enquiry";
  const msg = body.many === true ? { title: "Lots of enquiries right now", body: "More than 8 in the last hour. Alerts pause for a while; open the admin to see them all.", id: 0 } : {
    title,
    body: `${clip(e.name, 60)}${e.suburb ? ", " + clip(e.suburb, 40) : ""}${n ? ` · ${n} door${n > 1 ? "s" : ""}` : ""}`,
    id: e.id,
  };
  const { data: subs } = await admin.rpc("alert_targets");
  const [sent, mailed] = await Promise.all([send(subs ?? [], msg), email(msg.title, `${msg.body}\n\nOpen the admin to see it and reply:\n${env("ADMIN_URL")}${msg.id ? "#order/" + msg.id : "#orders"}`)]);
  return reply(200, { ok: true, sent, mailed });
});
