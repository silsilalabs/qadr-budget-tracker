// Supabase Edge Function: household-activity-push
// Sends a Web Push to the other members of a household when something happens
// there: a new shared expense, a settle-up, someone joining or leaving, a role
// change. Rows come from qadr_household_activity (migration
// 20261218001000_household_activity.sql).
//
// Called by a Supabase Database Webhook on INSERT into
// public.qadr_household_activity, with the header
//   x-webhook-secret: <HOUSEHOLD_PUSH_SECRET>
// The body's record id is the only thing used from the request: the row is
// read again with the service role, so a forged body can't send made-up text.
//
// Secrets: HOUSEHOLD_PUSH_SECRET, plus the VAPID_* secrets push-test uses.
// Deploy with verify_jwt = false (the webhook secret is the check).
// Members opt out with qadr_notification_prefs.channels.household = false,
// and get nothing while channels.push is off.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { isAllowedPushEndpoint } from "../push-test/validate.ts";
import { pushFor, sameSecret, type ActivityRow } from "./message.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ message: "Method not allowed." }, 405);
  const secret = Deno.env.get("HOUSEHOLD_PUSH_SECRET") ?? "";
  if (!sameSecret(req.headers.get("x-webhook-secret") ?? "", secret)) {
    return json({ message: "Not allowed." }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const publicKey = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
  const privateKey = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
  const subject = Deno.env.get("VAPID_SUBJECT") ?? "";
  if (!supabaseUrl || !serviceKey || !publicKey || !privateKey || !subject) {
    return json({ message: "Server is not configured." }, 503);
  }

  let id = "";
  try {
    const body = await req.json();
    id = typeof body?.record?.id === "string" ? body.record.id : "";
  } catch {
    // fall through
  }
  if (!UUID.test(id)) return json({ message: "Missing activity id." }, 400);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: row } = await admin
    .from("qadr_household_activity")
    .select("id, household_id, actor_id, kind, subject_id, details")
    .eq("id", id)
    .maybeSingle<ActivityRow>();
  if (!row) return json({ ok: true, sent: 0 });

  const [{ data: household }, { data: members }] = await Promise.all([
    admin.from("qadr_households").select("name").eq("id", row.household_id).maybeSingle<{ name: string }>(),
    admin
      .from("qadr_household_members")
      .select("user_id")
      .eq("household_id", row.household_id)
      .eq("status", "active")
      .not("user_id", "is", null),
  ]);
  const memberIds = (members ?? []).map((m: { user_id: string }) => m.user_id);
  // People named in the row (actor, payer, payee, the member it's about).
  const d = row.details ?? {};
  const named = [row.actor_id, row.subject_id, d.user_id, d.from_user, d.to_user]
    .filter((v): v is string => typeof v === "string" && UUID.test(v));
  const ids = [...new Set([...memberIds, ...named])];
  const [{ data: settings }, { data: prefs }, { data: subs }] = await Promise.all([
    admin.from("qadr_user_settings").select("user_id, display_name").in("user_id", ids),
    admin.from("qadr_notification_prefs").select("user_id, channels").in("user_id", memberIds),
    admin.from("qadr_push_subscriptions").select("id, user_id, endpoint, p256dh, auth").in("user_id", memberIds).limit(500),
  ]);
  const names = new Map<string, string>();
  for (const s of settings ?? []) {
    const n = typeof s.display_name === "string" ? s.display_name.trim() : "";
    if (n) names.set(s.user_id, n);
  }
  const name = (uid: string | null) => (uid && names.get(uid)) || "Someone";
  const wants = new Map<string, boolean>();
  for (const p of prefs ?? []) {
    const c = (p.channels ?? {}) as Record<string, unknown>;
    wants.set(p.user_id, c.push === true && c.household !== false);
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);
  let sent = 0;
  let retry = false;
  for (const uid of memberIds) {
    if (!wants.get(uid)) continue;
    const message = pushFor(row, household?.name ?? "", uid, name);
    if (!message) continue;
    // One push per person per activity row, even if the webhook retries.
    const dedupKey = `household:${row.id}`;
    const { error: dupErr } = await admin.from("qadr_notification_log").insert({
      user_id: uid,
      dedup_key: dedupKey,
      channel: "push",
      event_type: `household_${row.kind}`,
      period_key: row.id,
      subject: message.title,
    });
    if (dupErr) continue;
    let delivered = 0;
    let failed = false;
    for (const sub of (subs ?? []).filter((s) => s.user_id === uid && isAllowedPushEndpoint(s.endpoint))) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify(message),
          { TTL: 3600 },
        );
        delivered++;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode ?? 0;
        if (status === 404 || status === 410) {
          await admin.from("qadr_push_subscriptions").delete().eq("id", sub.id);
        } else {
          console.error("Household push failed", status);
          failed = true;
        }
      }
    }
    sent += delivered;
    // Nothing reached this person and the failure may pass: release the claim
    // so the webhook's retry can try again. If one device got it, keep the
    // claim rather than send that device a second copy.
    if (failed && delivered === 0) {
      await admin.from("qadr_notification_log").delete()
        .eq("user_id", uid).eq("dedup_key", dedupKey);
      retry = true;
    }
  }
  if (retry) return json({ ok: false, sent, message: "Some pushes failed; retry." }, 502);
  return json({ ok: true, sent });
});
