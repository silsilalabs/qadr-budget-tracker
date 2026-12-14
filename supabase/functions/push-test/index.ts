// Supabase Edge Function: push-test
// Sends a test Web Push notification to every browser the signed-in user has
// subscribed. Port of pocketbase/pb_hooks/web_push.pb.js. PocketBase needed an
// external relay because its JS runtime lacked P-256 crypto; Deno has it, so
// this function signs and encrypts pushes itself with VAPID.
//
// Auth: user JWT (deploy with verify_jwt = true).
// Rate limit: 3 per hour, 60s between sends (tracked in qadr_notification_log).
//
// Secrets (Supabase dashboard, Edge Functions > Secrets):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (e.g. "mailto:you@example.com").
// VAPID_PUBLIC_KEY must match the app's VITE_VAPID_PUBLIC_KEY build variable.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { isAllowedPushEndpoint } from "./validate.ts";
import { BRAND_NAME } from "../_shared/brand.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" },
  });
}

const TEST_MESSAGE = {
  title: `${BRAND_NAME}: Test notification`,
  body: "Web Push notifications are working for this browser.",
  url: "/?settings=notifications",
  tag: "qadr-test",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ message: "Method not allowed." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return json({ message: "Server is not configured." }, 503);
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: userData, error: userErr } = await admin.auth.getUser(jwt);
  const user = userData?.user;
  if (userErr || !user) return json({ message: "Authentication required." }, 401);

  const oneHourAgo = new Date(Date.now() - 3600 * 1000).toISOString();
  const oneMinAgoMs = Date.now() - 60 * 1000;
  const { data: recent } = await admin
    .from("qadr_notification_log")
    .select("sent_at")
    .eq("user_id", user.id)
    .eq("channel", "push")
    .eq("event_type", "test")
    .gte("sent_at", oneHourAgo)
    .order("sent_at", { ascending: false })
    .limit(10);
  if ((recent?.length ?? 0) >= 3) {
    return json(
      { message: "Rate limit exceeded. You can send up to 3 test push notifications per hour." },
      429,
    );
  }
  if (recent && recent.length > 0 && Date.parse(recent[0].sent_at) >= oneMinAgoMs) {
    return json(
      { message: "Please wait a minute before sending another test push notification." },
      429,
    );
  }

  const { data: allSubs } = await admin
    .from("qadr_push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", user.id)
    .limit(50);
  // Never send to an endpoint that isn't a known browser push service.
  const subs = (allSubs ?? []).filter((sub) => isAllowedPushEndpoint(sub.endpoint));
  if (subs.length === 0) {
    return json({ message: "No Web Push subscriptions found for your account." }, 400);
  }

  const publicKey = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
  const privateKey = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
  const subject = Deno.env.get("VAPID_SUBJECT") ?? "";
  if (!publicKey || !privateKey || !subject) {
    return json(
      { message: "Web Push is not configured on the server yet (VAPID secrets are missing)." },
      503,
    );
  }
  webpush.setVapidDetails(subject, publicKey, privateKey);

  const payload = JSON.stringify(TEST_MESSAGE);
  let sentCount = 0;
  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        payload,
        { TTL: 60 },
      );
      sentCount++;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 0;
      if (status === 404 || status === 410) {
        // Subscription expired or was revoked: clean it up.
        await admin.from("qadr_push_subscriptions").delete().eq("id", sub.id);
      } else {
        console.error("Test push send failed", status, String(err));
      }
    }
  }

  if (sentCount === 0) {
    return json(
      {
        message:
          "Could not deliver test push notification. Check the VAPID secrets and browser subscription.",
      },
      502,
    );
  }

  const nowKey = String(Date.now());
  await admin.from("qadr_notification_log").insert({
    user_id: user.id,
    dedup_key: `push:test:${nowKey}:${crypto.randomUUID().slice(0, 8)}`,
    channel: "push",
    event_type: "test",
    period_key: nowKey,
    subject: TEST_MESSAGE.title,
  });

  return json({
    ok: true,
    message: `Test push notification sent to ${sentCount} ${sentCount === 1 ? "device" : "devices"}.`,
  });
});
