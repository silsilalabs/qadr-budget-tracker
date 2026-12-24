// Supabase Edge Function: api
// The API behind people's own API keys. See docs/api.md for how to use it.
//
// Auth: NOT a Supabase JWT. Callers send an API key made in Settings (`sfk_...`) as
// `Authorization: Bearer sfk_...`. Deploy with verify_jwt = false.
//
// This file only connects the pieces: who may read what is decided in src/publicApi.ts, and
// each database function it calls limits its rows to the key's owner.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { today } from "../../../src/domain.ts";
import { apiErrorReply, handleApiRequest, type ApiReply, type ApiStore } from "../../../src/publicApi.ts";
import { prepareRates, publicRateProvider, type CachedRate } from "./rates.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
};

function respond(reply: ApiReply): Response {
  return new Response(JSON.stringify(reply.body), {
    status: reply.status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...reply.headers,
    },
  });
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return respond(apiErrorReply(503, "unavailable", "The server is not configured."));
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const rpc = async <T>(fn: string, args: Record<string, unknown>): Promise<T> => {
    const { data, error } = await admin.rpc(fn, args);
    if (error) throw new Error(`${fn}: ${error.code ?? "failed"}`);
    return data as T;
  };
  const store: ApiStore = {
    open: (hash) => rpc("qadr_api_open", { p_hash: hash }),
    households: (user) => rpc("qadr_api_households", { p_user: user }),
    ledger: (user, household, range) =>
      rpc("qadr_api_ledger", { p_user: user, p_household: household, p_from: range?.from ?? null, p_to: range?.to ?? null }),
    netWorth: (user) => rpc("qadr_api_net_worth", { p_user: user }),
    transactions: (user, range, after, limit) =>
      rpc("qadr_api_transactions", {
        p_user: user,
        p_from: range.from,
        p_to: range.to,
        p_after_date: after?.date ?? null,
        p_after_id: after?.id ?? null,
        p_limit: limit,
      }),
    addTransaction: (user, value) => rpc("qadr_api_add_transaction", { p_user: user, p_value: value }),
    editTransaction: (user, id, changes) => rpc("qadr_api_edit_transaction", { p_user: user, p_id: id, p_changes: changes }),
  };
  const cachedRates = async (
    pairs: { from: string; to: string }[],
    since: string,
    until: string,
  ): Promise<CachedRate[]> => {
    const { data, error } = await admin
      .from("qadr_fx_rates")
      .select("base, quote, rate_date, rate, provider")
      .in("base", [...new Set(pairs.map((p) => p.from))])
      .in("quote", [...new Set(pairs.map((p) => p.to))])
      .gte("rate_date", since)
      .lte("rate_date", until)
      .order("rate_date", { ascending: false })
      .limit(1000);
    // Without the cache the public sources still answer.
    return error ? [] : ((data ?? []) as CachedRate[]);
  };

  const url = new URL(req.url);
  try {
    return respond(
      await handleApiRequest(
        {
          method: req.method,
          path: url.pathname.replace(/^(\/functions\/v1)?\/api(?=\/|$)/, "").replace(/\/$/, ""),
          params: url.searchParams,
          authorization: req.headers.get("authorization"),
          body: () => req.text(),
        },
        { store, today: today(), hash: sha256Hex, rates: (needs) => prepareRates(needs, cachedRates, publicRateProvider()) },
      ),
    );
  } catch (e) {
    // The function's name and error code only: never a key, an address or anyone's data.
    console.error("api failed:", e instanceof Error ? e.message : "unknown error");
    return respond(apiErrorReply(500, "server_error", "Something went wrong. Please try again."));
  }
});
