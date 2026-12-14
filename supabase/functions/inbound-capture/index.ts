// Supabase Edge Function: inbound-capture
// Webhook for bank alerts sent from email forwarders (Cloudflare Email Workers,
// Postmark, Mailgun, Resend) or iOS Shortcuts / Tasker. Port of
// pocketbase/pb_hooks/inbound_capture.pb.js.
//
// Auth: NOT a Supabase JWT. Callers send their personal capture token
// (`flc_...`) in the body `token`, an `X-Qadr-Token` header, or
// `Authorization: Bearer flc_...`. Deploy with verify_jwt = false.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  constantTimeEqual,
  extractPayloadFields,
  MAX_PAYLOAD_BYTES,
  parseBankAlertText,
  sha256Hex,
  uaeDateString,
} from "./capture_lib.js";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-qadr-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ message: "Method not allowed." }, 405);

  const declaredLength = Number(req.headers.get("content-length") ?? "0");
  if (declaredLength > MAX_PAYLOAD_BYTES) {
    return json({ message: "Payload too large (max 64 KB)." }, 413);
  }

  const rawBody = await req.text();
  if (rawBody.length > MAX_PAYLOAD_BYTES) {
    return json({ message: "Payload too large (max 64 KB)." }, 413);
  }

  let body: Record<string, unknown> = {};
  const contentType = req.headers.get("content-type") ?? "";
  try {
    if (contentType.includes("application/x-www-form-urlencoded")) {
      body = Object.fromEntries(new URLSearchParams(rawBody));
    } else if (rawBody.trim()) {
      body = JSON.parse(rawBody);
    }
  } catch {
    return json({ message: "Invalid JSON payload." }, 400);
  }

  const payload = extractPayloadFields(
    body,
    req.headers.get("authorization") ?? "",
    req.headers.get("x-qadr-token") ?? "",
  );
  if (!payload.token) return json({ message: "Capture token is required." }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    return json({ message: "Server is not configured." }, 503);
  }
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const incomingHash = sha256Hex(payload.token);
  const { data: tokenRow, error: tokenErr } = await admin
    .from("qadr_capture_tokens")
    .select("user_id, token_hash, enabled")
    .eq("token_hash", incomingHash)
    .maybeSingle();
  if (tokenErr) return json({ message: "Could not verify capture token." }, 500);
  if (!tokenRow || !constantTimeEqual(tokenRow.token_hash, incomingHash)) {
    return json({ message: "Invalid capture token." }, 401);
  }
  if (!tokenRow.enabled) return json({ message: "Capture token is disabled." }, 403);
  const userId: string = tokenRow.user_id;
  if (!userId) return json({ message: "Invalid capture token owner." }, 401);

  if (!payload.rawText) return json({ message: "Alert text or html is required." }, 400);

  const rawText = String(payload.rawText).slice(0, 8000);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const oneMinAgoIso = new Date(nowMs - 60 * 1000).toISOString();
  const oneDayAgoIso = new Date(nowMs - 24 * 3600 * 1000).toISOString();

  // Rate limit: max 20 captured alerts per minute per user.
  const { count: recentCount } = await admin
    .from("qadr_captured_alerts")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("created_at_iso", oneMinAgoIso);
  if ((recentCount ?? 0) >= 20) {
    return json(
      { message: "Rate limit exceeded. Please wait a minute before sending more alerts." },
      429,
    );
  }

  const rawHash = sha256Hex(rawText.replace(/\s+/g, " ").trim());
  const { data: dup } = await admin
    .from("qadr_captured_alerts")
    .select("id")
    .eq("user_id", userId)
    .eq("raw_hash", rawHash)
    .gte("created_at_iso", oneDayAgoIso)
    .limit(1)
    .maybeSingle();
  if (dup) return json({ ok: true, deduplicated: true, id: dup.id });

  const parsed = parseBankAlertText(rawText, payload.subject, uaeDateString(new Date(nowMs)));
  if (parsed.is_skip) {
    return json({ ok: true, skipped: true, reason: parsed.skip_reason || "ignored" });
  }

  const { data: inserted, error: insertErr } = await admin
    .from("qadr_captured_alerts")
    .insert({
      user_id: userId,
      source: payload.source,
      subject: payload.subject,
      raw_text: rawText,
      raw_hash: rawHash,
      parsed_type: parsed.parsed_type,
      parsed_amount: parsed.parsed_amount,
      parsed_date: parsed.parsed_date,
      parsed_payee: parsed.parsed_payee,
      parsed_notes: parsed.parsed_notes,
      account_hint: parsed.account_hint,
      status: "pending",
      created_at_iso: nowIso,
    })
    .select("id")
    .single();
  if (insertErr || !inserted) {
    return json({ message: "Could not save captured alert." }, 500);
  }

  return json(
    {
      ok: true,
      id: inserted.id,
      parsed_type: parsed.parsed_type,
      parsed_amount: parsed.parsed_amount,
      parsed_date: parsed.parsed_date,
      parsed_payee: parsed.parsed_payee,
    },
    201,
  );
});
