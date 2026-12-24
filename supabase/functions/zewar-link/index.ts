// Supabase Edge Function: zewar-link
// Connects a signed-in person to their Zewar portfolio and fetches what it shares: jewellery
// totals, and each investment and property when the person shares those.
// The decisions live in logic.ts; this file wires them to Supabase and to Zewar.
//
// Auth: a signed-in user's JWT. Zewar's link token stays on this side, in
// public.qadr_zewar_links, which only the service role can read.
//
// Zewar's endpoint can be changed with the ZEWAR_FUNCTION_URL secret.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { authenticatedUserId } from "../fx-rate/validate.ts";
import { handleAction, type LinkRow, type ZewarHolding, type ZewarInvestment, type ZewarShares } from "./logic.ts";

const DEFAULT_ZEWAR_URL = "https://sqowmkghrcdbuieqkktp.supabase.co/functions/v1/sifr";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return jsonResponse({ error: "Server is not configured." }, 503);
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const userId = await authenticatedUserId(req.headers.get("authorization"), (jwt) =>
    admin.auth.getUser(jwt),
  );
  if (!userId) return jsonResponse({ error: "Authentication required." }, 401);

  const text = await req.text();
  if (text.length > 200_000) return jsonResponse({ error: "That request is too large." }, 413);
  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse(text || "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body." }, 400);
  }

  const zewarUrl = Deno.env.get("ZEWAR_FUNCTION_URL") || DEFAULT_ZEWAR_URL;
  const table = () => admin.from("qadr_zewar_links");

  try {
    const result = await handleAction(body, {
      now: new Date(),
      async load() {
        const { data, error } = await table()
          .select("token, item_id, summary, can_import, synced_at, shares, investments, hidden")
          .eq("user_id", userId)
          .maybeSingle();
        if (error) throw error;
        if (!data) return null;
        return {
          token: String(data.token),
          item_id: data.item_id ?? null,
          summary: Array.isArray(data.summary) ? (data.summary as ZewarHolding[]) : [],
          can_import: data.can_import === true,
          synced_at: data.synced_at ?? null,
          shares: data.shares && typeof data.shares === "object" ? (data.shares as ZewarShares) : null,
          investments: Array.isArray(data.investments) ? (data.investments as ZewarInvestment[]) : [],
          hidden: Array.isArray(data.hidden) ? (data.hidden as unknown[]).filter((id): id is string => typeof id === "string") : [],
        };
      },
      async save(row: LinkRow) {
        const { error } = await table().upsert({ user_id: userId, ...row }, { onConflict: "user_id" });
        if (error) throw error;
      },
      async remove() {
        const { error } = await table().delete().eq("user_id", userId);
        if (error) throw error;
      },
      async ownsItem(itemId: string) {
        const { data, error } = await admin
          .from("qadr_net_worth_items")
          .select("id")
          .eq("id", itemId)
          .eq("user_id", userId)
          .eq("kind", "asset")
          .maybeSingle();
        if (error) throw error;
        return Boolean(data);
      },
      async zewar(action, payload, token) {
        const response = await fetch(zewarUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ action, ...payload }),
          signal: AbortSignal.timeout(10_000),
        });
        const replyBody = await response.json().catch(() => null);
        return { status: response.status, body: replyBody };
      },
    });
    return jsonResponse(result.body, result.status);
  } catch (e) {
    console.error(e);
    return jsonResponse({ error: "Zewar couldn't be updated just now. Try again in a moment." }, 500);
  }
});
