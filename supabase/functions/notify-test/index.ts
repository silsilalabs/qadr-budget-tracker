// Supabase Edge Function: notify-test
// Sends a test notification email to the signed-in user. Port of the
// `POST /api/qadr/notify-test` route in pocketbase/pb_hooks/notifications.pb.js.
//
// Auth: user JWT (deploy with verify_jwt = true).
// Rate limit: 3 per hour, 60s between sends (tracked in qadr_notification_log).
//
// Secrets (set in the Supabase dashboard, Edge Functions > Secrets):
//   SMTP_HOST, SMTP_PORT (default 465), SMTP_USER, SMTP_PASS,
//   SMTP_FROM (e.g. "Qadr <noreply@example.com>"), APP_URL (optional).
// Supabase blocks outbound port 25 and 587, so use 465 (implicit TLS)
// or another port your provider offers.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";
import { BRAND_COLORS, BRAND_NAME } from "../_shared/brand.ts";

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

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildTestEmail(appUrl: string) {
  const trimmed = appUrl.trim().replace(/\/+$/, "");
  const manageUrl = trimmed ? `${trimmed}/?settings=notifications` : "";
  const subject = `${BRAND_NAME}: Test notification email`;
  const line =
    `This is a test email from your ${BRAND_NAME} account confirming that email notifications are configured.`;
  const footerHtml = manageUrl
    ? `<p style="margin-top:24px;font-size:12px;color:${BRAND_COLORS.muted};">Manage or unsubscribe from these emails in <a href="${escapeHtml(manageUrl)}" style="color:${BRAND_COLORS.primary};">${BRAND_NAME} Notification Settings</a>.</p>`
    : `<p style="margin-top:24px;font-size:12px;color:${BRAND_COLORS.muted};">You can manage or turn off these emails anytime in ${BRAND_NAME} Settings → Notifications.</p>`;
  const html =
    `<!doctype html><html><body style="font-family:Inter,system-ui,Segoe UI,Roboto,sans-serif;color:${BRAND_COLORS.text};line-height:1.5;max-width:560px;margin:0 auto;padding:20px;">` +
    `<h2 style="margin:0 0 12px;font-size:18px;color:${BRAND_COLORS.primary};">${escapeHtml(subject)}</h2>` +
    `<p>${escapeHtml(line)}</p>` +
    footerHtml +
    "</body></html>";
  const text =
    line +
    (manageUrl
      ? `\n\nManage or unsubscribe: ${manageUrl}`
      : `\n\nManage or unsubscribe in ${BRAND_NAME} Settings -> Notifications.`);
  return { subject, html, text };
}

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
  if (!user.email) return json({ message: "No email address found for your account." }, 400);

  const oneHourAgo = new Date(Date.now() - 3600 * 1000).toISOString();
  const oneMinAgoMs = Date.now() - 60 * 1000;
  const { data: recent } = await admin
    .from("qadr_notification_log")
    .select("sent_at")
    .eq("user_id", user.id)
    .eq("channel", "email")
    .eq("event_type", "test")
    .gte("sent_at", oneHourAgo)
    .order("sent_at", { ascending: false })
    .limit(10);
  if ((recent?.length ?? 0) >= 3) {
    return json({ message: "Rate limit exceeded. You can send up to 3 test emails per hour." }, 429);
  }
  if (recent && recent.length > 0 && Date.parse(recent[0].sent_at) >= oneMinAgoMs) {
    return json({ message: "Please wait a minute before sending another test email." }, 429);
  }

  const host = Deno.env.get("SMTP_HOST") ?? "";
  const smtpUser = Deno.env.get("SMTP_USER") ?? "";
  const smtpPass = Deno.env.get("SMTP_PASS") ?? "";
  const from = Deno.env.get("SMTP_FROM") ?? "";
  const port = Number(Deno.env.get("SMTP_PORT") ?? "465");
  if (!host || !from) {
    return json(
      { message: "Email is not configured on the server yet (SMTP secrets are missing)." },
      503,
    );
  }

  const message = buildTestEmail(Deno.env.get("APP_URL") ?? "");
  try {
    const transport = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: smtpUser ? { user: smtpUser, pass: smtpPass } : undefined,
    });
    await transport.sendMail({
      from,
      to: user.email,
      subject: message.subject,
      html: message.html,
      text: message.text,
    });
  } catch (err) {
    console.error("Test email send failed", String(err));
    return json(
      { message: "Could not send test email. Check the SMTP secrets on the server." },
      502,
    );
  }

  const nowKey = String(Date.now());
  await admin.from("qadr_notification_log").insert({
    user_id: user.id,
    dedup_key: `email:test:${nowKey}:${crypto.randomUUID().slice(0, 8)}`,
    channel: "email",
    event_type: "test",
    period_key: nowKey,
    subject: message.subject.slice(0, 200),
  });

  return json({ ok: true, message: `Test email sent to ${user.email}.` });
});
