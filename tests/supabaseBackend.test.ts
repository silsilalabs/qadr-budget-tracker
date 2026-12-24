import assert from "node:assert/strict";
import test from "node:test";
import {
  BackendError,
  MfaRequiredError,
  MissingCollectionError,
  resolveBackendConfig,
} from "../src/backendTypes.ts";
import { SupabaseBackend } from "../src/supabaseBackend.ts";

function b64url(obj: unknown): string {
  return Buffer.from(JSON.stringify(obj))
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function makeJwt(payload: Record<string, unknown>): string {
  return `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({
    sub: "11111111-1111-4111-8111-111111111111",
    aud: "authenticated",
    role: "authenticated",
    exp: Math.floor(Date.now() / 1000) + 3600,
    aal: "aal1",
    ...payload,
  })}.sig`;
}

function makeAuthPayload(overrides?: {
  aal?: "aal1" | "aal2";
  factors?: Array<{ id: string; factor_type: string; status: string }>;
  emailConfirmed?: boolean;
}) {
  const token = makeJwt({ aal: overrides?.aal ?? "aal1" });
  return {
    access_token: token,
    refresh_token: "refresh-tok-1",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: {
      id: "11111111-1111-4111-8111-111111111111",
      aud: "authenticated",
      role: "authenticated",
      email: "danish@example.test",
      email_confirmed_at:
        overrides?.emailConfirmed === false ? null : "2026-11-01T00:00:00Z",
      app_metadata: { provider: "email" },
      user_metadata: {},
      created_at: "2026-11-01T00:00:00Z",
      factors: overrides?.factors ?? [],
    },
  };
}

const json = (value: unknown, status = 200, headers?: Record<string, string>) =>
  new Response(status === 204 ? null : JSON.stringify(value), {
    status,
    headers:
      status === 204
        ? headers
        : { "Content-Type": "application/json", ...headers },
  });

type RouteHandler = (
  url: URL,
  init: RequestInit,
  body: unknown,
) => Response | Promise<Response>;

function createFixture(handler: RouteHandler) {
  const calls: Array<{
    method: string;
    path: string;
    search: string;
    headers: Headers;
    body: unknown;
  }> = [];
  const store = new Map<string, string>();
  const storage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };
  const fetcher = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const rawUrl =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const url = new URL(rawUrl);
    const method = (init.method ?? "GET").toUpperCase();
    const headers = new Headers(init.headers);
    let parsedBody: unknown = undefined;
    if (typeof init.body === "string") {
      try {
        parsedBody = JSON.parse(init.body);
      } catch {
        parsedBody = init.body;
      }
    } else if (init.body !== undefined) {
      parsedBody = init.body;
    }
    calls.push({
      method,
      path: url.pathname,
      search: url.search,
      headers,
      body: parsedBody,
    });
    return handler(url, init, parsedBody);
  }) as typeof fetch;

  const backend = new SupabaseBackend(
    "https://proj.supabase.co",
    "sb_publishable_test_key",
    storage,
    fetcher,
    {
      redirectTo: "https://qadr.silsilalabs.com/",
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  );
  return { backend, calls, store };
}

test("resolveBackendConfig selects pocketbase or supabase and auto-detects supabase when configured", () => {
  assert.equal(resolveBackendConfig({}), null);
  assert.deepEqual(
    resolveBackendConfig({ VITE_POCKETBASE_URL: "https://pb.danishali.dev" }),
    { kind: "pocketbase", url: "https://pb.danishali.dev" },
  );
  assert.deepEqual(
    resolveBackendConfig({
      VITE_SUPABASE_URL: "https://proj.supabase.co",
      VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_auto",
    }),
    {
      kind: "supabase",
      url: "https://proj.supabase.co",
      anonKey: "sb_publishable_auto",
    },
  );
  assert.deepEqual(
    resolveBackendConfig({
      VITE_BACKEND: "supabase",
      VITE_SUPABASE_URL: "https://proj.supabase.co",
      VITE_SUPABASE_ANON_KEY: "anon-key",
    }),
    {
      kind: "supabase",
      url: "https://proj.supabase.co",
      anonKey: "anon-key",
    },
  );
  assert.deepEqual(
    resolveBackendConfig({
      VITE_BACKEND: "supabase",
      VITE_SUPABASE_URL: "https://proj.supabase.co",
      VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_123",
    }),
    {
      kind: "supabase",
      url: "https://proj.supabase.co",
      anonKey: "sb_publishable_123",
    },
  );
  assert.equal(
    resolveBackendConfig({
      VITE_BACKEND: "supabase",
      VITE_SUPABASE_URL: "https://proj.supabase.co",
    }),
    null,
  );
});

test("SupabaseBackend validates HTTPS origin, publishable key, and rejects secret keys", () => {
  assert.throws(
    () => new SupabaseBackend("http://example.test", "key"),
    /HTTPS/,
  );
  assert.throws(
    () => new SupabaseBackend("https://proj.supabase.co", "   "),
    /key is required/i,
  );
  assert.throws(
    () => new SupabaseBackend("https://proj.supabase.co", "sb_secret_nope"),
    /secret key/i,
  );
  assert.doesNotThrow(
    () => new SupabaseBackend("http://127.0.0.1:54321", "key"),
  );
});

test("SupabaseBackend auth: signIn, googleEnabled, signUp, signOutEverywhere", async () => {
  const authPayload = makeAuthPayload();
  const f = createFixture((url, init, body) => {
    if (url.pathname === "/auth/v1/settings") {
      return json({ external: { email: true, google: true } });
    }
    if (
      url.pathname === "/auth/v1/token" &&
      url.searchParams.get("grant_type") === "password"
    ) {
      const creds = body as { email?: string; password?: string };
      if (creds.password === "wrong") {
        return json(
          { error: "invalid_grant", error_description: "Invalid login credentials" },
          400,
        );
      }
      return json(authPayload);
    }
    if (url.pathname === "/auth/v1/signup") {
      const creds = body as { email?: string };
      if (creds.email === "dup@example.test") {
        return json({
          id: "22222222-2222-4222-8222-222222222222",
          email: "dup@example.test",
          identities: [],
        });
      }
      return json({
        id: "33333333-3333-4333-8333-333333333333",
        email: creds.email,
        identities: [{ id: "id-1" }],
      });
    }
    if (url.pathname === "/auth/v1/logout") {
      assert.equal(url.searchParams.get("scope"), "global");
      return json(null, 204);
    }
    throw new Error(`Unhandled ${init.method ?? "GET"} ${url.pathname}`);
  });

  assert.equal(await f.backend.googleEnabled(), true);

  await assert.rejects(
    f.backend.signIn("danish@example.test", "wrong"),
    (e: unknown) =>
      e instanceof BackendError && e.message === "Incorrect email or password.",
  );

  await assert.rejects(
    f.backend.signUp("dup@example.test", "password123"),
    (e: unknown) =>
      e instanceof BackendError &&
      e.fields.email?.code === "validation_not_unique",
  );

  const pendingSignUp = await f.backend.signUp(
    "new@example.test",
    "password123",
  );
  assert.equal(pendingSignUp.session, null);
  assert.equal(pendingSignUp.verificationRequired, true);

  const events: unknown[] = [];
  f.backend.subscribe((s) => events.push(s));
  const session = await f.backend.signIn("danish@example.test", "secret123");
  assert.equal(session.user.id, "11111111-1111-4111-8111-111111111111");
  assert.equal(session.user.email, "danish@example.test");
  assert.equal(session.user.verified, true);
  assert.equal(session.user.mfaEnabled, false);
  assert.equal(events.length, 1);

  await f.backend.signOutEverywhere();
  assert.equal(events.at(-1), null);
  await assert.rejects(f.backend.load(), /sign in/i);
});

test("SupabaseBackend TOTP MFA: signIn challenge -> verifyMfaTotp -> enroll/disable", async () => {
  const verifiedFactor = {
    id: "factor-totp-1",
    factor_type: "totp",
    status: "verified",
  };
  let currentAal: "aal1" | "aal2" = "aal1";
  let enrolled = true;

  const f = createFixture((url, init, body) => {
    if (url.pathname === "/auth/v1/token") {
      return json(
        makeAuthPayload({
          aal: "aal1",
          factors: enrolled ? [verifiedFactor] : [],
        }),
      );
    }
    if (url.pathname === "/auth/v1/user") {
      return json(
        makeAuthPayload({
          aal: currentAal,
          factors: enrolled ? [verifiedFactor] : [],
        }).user,
      );
    }
    if (
      url.pathname === "/auth/v1/factors/factor-totp-1/challenge" &&
      (init.method ?? "GET").toUpperCase() === "POST"
    ) {
      return json({
        id: "challenge-99",
        type: "totp",
        expires_at: Math.floor(Date.now() / 1000) + 300,
      });
    }
    if (url.pathname === "/auth/v1/factors/factor-totp-1/verify") {
      const payload = body as { code?: string };
      if (payload.code !== "654321") {
        return json({ message: "Invalid TOTP code supplied" }, 422);
      }
      currentAal = "aal2";
      return json(
        makeAuthPayload({ aal: "aal2", factors: [verifiedFactor] }),
      );
    }
    if (
      url.pathname === "/auth/v1/factors/factor-totp-1" &&
      (init.method ?? "GET").toUpperCase() === "DELETE"
    ) {
      enrolled = false;
      return json({ id: "factor-totp-1" });
    }
    if (
      url.pathname === "/auth/v1/factors" &&
      (init.method ?? "GET").toUpperCase() === "POST"
    ) {
      return json({
        id: "factor-totp-2",
        type: "totp",
        totp: {
          qr_code: "<svg xmlns='http://www.w3.org/2000/svg'></svg>",
          secret: "JBSWY3DPEHPK3PXP",
          uri: "otpauth://totp/Qadr?secret=JBSWY3DPEHPK3PXP",
        },
      });
    }
    if (url.pathname === "/auth/v1/factors/factor-totp-2/challenge") {
      return json({
        id: "challenge-enroll",
        type: "totp",
        expires_at: Math.floor(Date.now() / 1000) + 300,
      });
    }
    if (url.pathname === "/auth/v1/factors/factor-totp-2/verify") {
      enrolled = true;
      currentAal = "aal2";
      return json(
        makeAuthPayload({
          aal: "aal2",
          factors: [{ id: "factor-totp-2", factor_type: "totp", status: "verified" }],
        }),
      );
    }
    throw new Error(`Unhandled ${init.method ?? "GET"} ${url.pathname}`);
  });

  const published: unknown[] = [];
  f.backend.subscribe((s) => published.push(s));

  let mfaErr: MfaRequiredError | null = null;
  await assert.rejects(
    f.backend.signIn("danish@example.test", "secret123"),
    (err: unknown) => {
      assert.ok(err instanceof MfaRequiredError);
      assert.equal(err.method, "totp");
      assert.equal(err.factorId, "factor-totp-1");
      assert.equal(err.challengeId, "challenge-99");
      mfaErr = err;
      return true;
    },
  );
  // Must not publish AAL1 session while MFA challenge is pending
  assert.equal(published.length, 0);

  await assert.rejects(
    f.backend.verifyMfaTotp(mfaErr!.factorId!, mfaErr!.challengeId!, "000000"),
    /Invalid or expired verification code/,
  );

  const verified = await f.backend.verifyMfaTotp(
    mfaErr!.factorId!,
    mfaErr!.challengeId!,
    " 654321 ",
  );
  assert.equal(verified.user.mfaEnabled, true);
  assert.equal(published.length, 1);

  const disabled = await f.backend.setMfaEnabled(false);
  assert.equal(disabled.user.mfaEnabled, false);

  const enrollment = await f.backend.enrollTotpMfa();
  assert.equal(enrollment.factorId, "factor-totp-2");
  assert.equal(enrollment.secret, "JBSWY3DPEHPK3PXP");
  assert.ok(enrollment.qrCode.startsWith("data:image/svg+xml;utf-8,"));

  const reEnabled = await f.backend.verifyTotpEnrollment(
    enrollment.factorId,
    "111222",
  );
  assert.equal(reEnabled.user.mfaEnabled, true);
});

test("SupabaseBackend translates empty strings to NULL on writes and normalizes NULLs on reads", async () => {
  const f = createFixture((url, init, body) => {
    if (url.pathname === "/auth/v1/token") {
      return json(makeAuthPayload());
    }
    if (
      url.pathname === "/rest/v1/qadr_transactions" &&
      (init.method ?? "GET").toUpperCase() === "POST"
    ) {
      const row = body as Record<string, unknown>;
      assert.equal(row.user_id, "11111111-1111-4111-8111-111111111111");
      assert.equal(row.category_id, null);
      assert.equal(row.to_account_id, "acc2");
      assert.equal(row.original_currency, "AED");
      assert.equal(row.original_amount, 4500);
      assert.equal(row.fx_rate, 1);
      assert.equal(row.fx_source, "same_currency");
      assert.equal(row.fx_status, "exact");
      return json({
        id: "tx0000000000001",
        type: "transfer",
        amount: 4500,
        account_id: "acc1",
        to_account_id: "acc2",
        category_id: null,
        date: "2026-11-20",
        payee: null,
        notes: null,
        tags: null,
        splits: null,
        receipt: null,
        original_currency: "AED",
        original_amount: 4500,
        fx_rate: 1,
        fx_rate_date: "2026-11-20",
        fx_source: "same_currency",
        fx_status: "exact",
      });
    }
    if (
      url.pathname === "/rest/v1/qadr_budgets" &&
      (init.method ?? "GET").toUpperCase() === "PATCH"
    ) {
      const row = body as Record<string, unknown>;
      assert.equal("user_id" in row, false);
      assert.equal(row.end_month, null);
      return json({
        id: "bud000000000001",
        category_id: "cat1",
        amount: 250000,
        start_month: "2026-11",
        end_month: null,
        household_id: null,
      });
    }
    throw new Error(`Unhandled ${init.method ?? "GET"} ${url.pathname}`);
  });

  await f.backend.signIn("danish@example.test", "secret123");
  const tx = await f.backend.save("transactions", {
    type: "transfer",
    amount: 4500,
    account_id: "acc1",
    to_account_id: "acc2",
    category_id: "",
    date: "2026-11-20",
    payee: "",
    notes: "",
    original_currency: "AED",
    original_amount: 4500,
    fx_rate: 1,
    fx_rate_date: "2026-11-20",
    fx_source: "same_currency",
    fx_status: "exact",
    user_id: "spoofed-id",
  });
  assert.equal(tx.id, "tx0000000000001");
  assert.equal(tx.category_id, null);
  assert.equal(tx.payee, "");
  assert.equal(tx.notes, "");
  assert.deepEqual(tx.tags, []);
  assert.deepEqual(tx.splits, []);
  assert.equal("receipt" in tx, false);
  assert.equal(tx.original_currency, "AED");
  assert.equal(tx.original_amount, 4500);
  assert.equal(tx.fx_rate, 1);
  assert.equal(tx.fx_source, "same_currency");
  assert.equal(tx.fx_status, "exact");

  const budget = await f.backend.save(
    "budgets",
    {
      category_id: "cat1",
      amount: 250000,
      start_month: "2026-11",
      end_month: "",
      user_id: "spoofed-id",
    },
    "bud000000000001",
  );
  assert.equal(budget.end_month, null);
  assert.equal("household_id" in budget, false);
});

test("SupabaseBackend probeCollection and load detect PGRST205 missing tables cleanly", async () => {
  const f = createFixture((url) => {
    if (url.pathname === "/auth/v1/token") return json(makeAuthPayload());
    if (url.pathname === "/rest/v1/qadr_accounts") {
      return json([
        {
          id: "acc1",
          name: "Checking",
          type: "current",
          opening_balance: 10000,
          opening_date: "2026-01-01",
          color: "#1d5b48",
          emoji: null,
          currency: null,
          household_id: null,
        },
      ]);
    }
    if (url.pathname === "/rest/v1/qadr_categories") {
      return json([
        {
          id: "cat1",
          name: "Food",
          description: null,
          color: "#ff0000",
          emoji: null,
          household_id: null,
        },
      ]);
    }
    if (url.pathname === "/rest/v1/qadr_transactions") {
      return json([]);
    }
    if (url.pathname === "/rest/v1/qadr_goals") {
      return json(
        {
          code: "PGRST205",
          message:
            "Could not find the table 'public.qadr_goals' in the schema cache",
        },
        404,
      );
    }
    return json([]);
  });

  await f.backend.signIn("danish@example.test", "secret123");
  assert.equal(await f.backend.probeCollection("accounts"), true);
  assert.equal(await f.backend.probeCollection("goals"), false);

  const ledger = await f.backend.load();
  assert.equal(ledger.accounts.length, 1);
  assert.equal(ledger.categories[0].description, "");
  assert.deepEqual(ledger.goals, []);
});

test("SupabaseBackend batch operations (createMany, updateTransactions, removeMany)", async () => {
  const f = createFixture((url, init, body) => {
    if (url.pathname === "/auth/v1/token") return json(makeAuthPayload());
    if (
      url.pathname === "/rest/v1/qadr_transactions" &&
      (init.method ?? "GET").toUpperCase() === "POST"
    ) {
      const rows = body as Array<Record<string, unknown>>;
      return json(
        rows.map((r, idx) => ({
          ...r,
          id: `created_${idx}`,
        })),
      );
    }
    if (url.pathname === "/rest/v1/rpc/qadr_update_transactions") {
      const { rows } = body as { rows: Array<Record<string, unknown>> };
      return json(rows);
    }
    if (
      url.pathname === "/rest/v1/qadr_transactions" &&
      (init.method ?? "GET").toUpperCase() === "DELETE"
    ) {
      return json(null, 204);
    }
    throw new Error(`Unhandled ${init.method ?? "GET"} ${url.pathname}`);
  });

  await f.backend.signIn("danish@example.test", "secret123");
  const txDrafts = Array.from({ length: 105 }, (_, i) => ({
    type: "expense" as const,
    amount: 100 + i,
    account_id: "acc1",
    to_account_id: null,
    category_id: "cat1",
    date: "2026-11-20",
    payee: `Shop ${i}`,
    notes: "",
  }));

  const createProgress: number[] = [];
  await f.backend.createMany("transactions", txDrafts, (n) =>
    createProgress.push(n),
  );
  assert.deepEqual(createProgress, [100, 105]);

  const toUpdate = txDrafts.slice(0, 2).map((t, i) => ({
    ...t,
    id: `tx_${i}`,
  }));
  const updateProgress: number[] = [];
  await f.backend.updateTransactions(toUpdate, (n, recs) => {
    updateProgress.push(n);
    assert.equal(recs[0].id, "tx_0");
  });
  assert.deepEqual(updateProgress, [2]);

  const deletedBatches: string[][] = [];
  await f.backend.removeMany("transactions", ["tx_0", "tx_1"], (ids) =>
    deletedBatches.push(ids),
  );
  assert.deepEqual(deletedBatches, [["tx_0", "tx_1"]]);
});

test("SupabaseBackend receipts use Storage bucket and signed URLs", async () => {
  const f = createFixture((url, init) => {
    if (url.pathname === "/auth/v1/token") return json(makeAuthPayload());
    if (
      url.pathname === "/rest/v1/qadr_transactions" &&
      (init.method ?? "GET").toUpperCase() === "POST"
    ) {
      return json({
        id: "txreceipt000001",
        type: "expense",
        amount: 5000,
        account_id: "acc1",
        to_account_id: null,
        category_id: "cat1",
        date: "2026-11-20",
        payee: "Cafe",
        notes: "",
        receipt: null,
      });
    }
    if (
      url.pathname ===
        "/storage/v1/object/receipts/txreceipt000001/coffee_bill.pdf" &&
      (init.method ?? "GET").toUpperCase() === "POST"
    ) {
      return json({ Key: "receipts/txreceipt000001/coffee_bill.pdf" });
    }
    if (
      url.pathname === "/rest/v1/qadr_transactions" &&
      (init.method ?? "GET").toUpperCase() === "PATCH"
    ) {
      return json({
        id: "txreceipt000001",
        type: "expense",
        amount: 5000,
        account_id: "acc1",
        to_account_id: null,
        category_id: "cat1",
        date: "2026-11-20",
        payee: "Cafe",
        notes: "",
        receipt: "coffee_bill.pdf",
      });
    }
    if (
      url.pathname ===
        "/storage/v1/object/sign/receipts/txreceipt000001/coffee_bill.pdf" &&
      (init.method ?? "GET").toUpperCase() === "POST"
    ) {
      return json({
        signedURL:
          "/object/sign/receipts/txreceipt000001/coffee_bill.pdf?token=signed-abc",
      });
    }
    if (
      url.pathname ===
        "/storage/v1/object/sign/receipts/txreceipt000001/coffee_bill.pdf" &&
      url.searchParams.get("token") === "signed-abc"
    ) {
      return new Response("PDF-BYTES", {
        status: 200,
        headers: { "Content-Type": "application/pdf" },
      });
    }
    throw new Error(`Unhandled ${init.method ?? "GET"} ${url.pathname}${url.search}`);
  });

  await f.backend.signIn("danish@example.test", "secret123");
  const file = new File(["PDF-BYTES"], "coffee bill.pdf", {
    type: "application/pdf",
  });
  const saved = await f.backend.saveTransactionWithReceipt(
    {
      type: "expense",
      amount: 5000,
      account_id: "acc1",
      category_id: "cat1",
      date: "2026-11-20",
      payee: "Cafe",
      notes: "",
    },
    undefined,
    file,
  );
  assert.equal(saved.receipt, "coffee_bill.pdf");

  const blob = await f.backend.getReceiptBlob("txreceipt000001", "coffee_bill.pdf");
  assert.equal(await blob.text(), "PDF-BYTES");
});

test("SupabaseBackend RPCs and Edge Functions preserve contracts and errors", async () => {
  const f = createFixture((url, init, body) => {
    if (url.pathname === "/auth/v1/token") return json(makeAuthPayload());
    if (url.pathname === "/rest/v1/rpc/qadr_household_invite") {
      assert.deepEqual(body, { household_id: "hh1", role: "viewer" });
      return json({
        id: "mem1",
        household_id: "hh1",
        user_id: null,
        role: "viewer",
        status: "pending",
        invite_code: "ABCD2345",
        member_email: null,
      });
    }
    if (url.pathname === "/rest/v1/rpc/qadr_household_join") {
      assert.deepEqual(body, { code: "ABCD2345" });
      return json({
        household: { id: "hh1", name: "Home", owner_id: "owner-1" },
        member: {
          id: "mem1",
          household_id: "hh1",
          user_id: "11111111-1111-4111-8111-111111111111",
          role: "viewer",
          status: "active",
          invite_code: null,
          member_email: "danish@example.test",
        },
      });
    }
    if (url.pathname === "/rest/v1/rpc/qadr_rotate_capture_token") {
      return json({
        id: "tok1",
        token: "flc_plain_secret",
        token_preview: "flc_plai…",
        enabled: true,
        default_account_id: null,
      });
    }
    if (url.pathname === "/functions/v1/notify-test") {
      return json({ ok: true, message: "Test email sent." });
    }
    if (url.pathname === "/functions/v1/push-test") {
      return json({ message: "Not Found" }, 404);
    }
    if (url.pathname === "/rest/v1/rpc/qadr_delete_account") {
      return json(
        {
          code: "PGRST202",
          message:
            "Could not find the function public.qadr_delete_account in the schema cache",
        },
        404,
      );
    }
    throw new Error(`Unhandled ${init.method ?? "GET"} ${url.pathname}`);
  });

  await f.backend.signIn("danish@example.test", "secret123");

  const invite = await f.backend.createHouseholdInvite("hh1", "viewer");
  assert.equal(invite.invite_code, "ABCD2345");
  assert.equal(invite.user_id, null);

  const joined = await f.backend.joinHouseholdByCode(" abcd2345 ");
  assert.equal(joined.household.id, "hh1");
  assert.equal(joined.member.status, "active");

  const rotated = await f.backend.rotateCaptureToken();
  assert.equal(rotated.token, "flc_plain_secret");

  const emailRes = await f.backend.sendTestNotificationEmail();
  assert.equal(emailRes.ok, true);

  await assert.rejects(
    f.backend.sendTestPushNotification(),
    (e: unknown) => e instanceof MissingCollectionError && e.status === 404,
  );

  await assert.rejects(
    f.backend.deleteAccount(),
    /Account deletion isn't enabled on the server yet/,
  );
});

test("SMS inbox fallback keeps identities across partial writes and retries", async () => {
  const saved = new Map<string, Record<string, unknown>>();
  let interrupt = true;
  const f = createFixture((url, init, body) => {
    if (url.pathname === "/auth/v1/token") return json(makeAuthPayload());
    assert.equal(url.pathname, "/rest/v1/qadr_captured_alerts");
    if (url.searchParams.has("on_conflict")) return json({ code: "42P10", message: "partial index" }, 400);
    if (init.method === "GET") return json([...saved.keys()].map(sms_hash => ({ sms_hash })));
    const rows = body as Array<Record<string, unknown>>;
    if (saved.size === 100 && interrupt) {
      interrupt = false;
      return json({ message: "Interrupted" }, 400);
    }
    for (const row of rows) {
      assert.match(String(row.id), /^[a-f0-9-]{36}$/);
      assert.ok(row.sms_hash);
      assert.equal(saved.has(String(row.sms_hash)), false);
      saved.set(String(row.sms_hash), row);
    }
    return json(rows);
  });
  await f.backend.signIn("danish@example.test", "secret123");
  const alerts = Array.from({ length: 120 }, (_, index) => ({
    sms_hash: "test-hash-" + index, source: "sms_native" as const, status: "pending" as const,
    subject: "Synthetic DIB", raw_text: "", parsed_type: "expense" as const,
    parsed_amount: 1250, parsed_date: "2026-11-01", parsed_payee: "Sample",
    parsed_notes: "", account_hint: "", created_at_iso: "2026-11-01T00:00:00Z",
  }));
  await assert.rejects(f.backend.createCapturedAlertsMany(alerts));
  assert.equal(saved.size, 100);
  assert.equal((await f.backend.createCapturedAlertsMany(alerts)).length, 20);
  assert.equal((await f.backend.createCapturedAlertsMany(alerts)).length, 0);
  assert.equal(saved.size, 120);
});

test("SMS ledger replay confirms every requested ID and preserves existing edits", async () => {
  const row = { id: "44444444-4444-8444-a444-444444444444", type: "expense" as const,
    account_id: "synthetic", to_account_id: null, category_id: null, date: "2026-01-01",
    amount: 1250, payee: "Sample cafe", notes: "" };
  let visible = true;
  const f = createFixture((url, init) => {
    if (url.pathname === "/auth/v1/token") return json(makeAuthPayload());
    if (init.method === "POST") {
      assert.match(new Headers(init.headers).get("prefer") ?? "", /resolution=ignore-duplicates/);
      assert.equal(url.searchParams.get("on_conflict"), "id");
      return json([]);
    }
    assert.ok(url.searchParams.get("user_id")?.startsWith("eq."));
    assert.ok(url.searchParams.get("id")?.includes(row.id));
    return json(visible ? [{ ...row, payee: "User edit" }] : []);
  });
  await f.backend.signIn("danish@example.test", "secret123");
  await f.backend.createMany("transactions", [row], (n, records) => {
    assert.equal(n, 1);
    assert.equal(records[0].payee, "User edit");
  }, undefined, true);
  visible = false;
  await assert.rejects(f.backend.createMany("transactions", [row],
    () => assert.fail("Missing row was acknowledged"), undefined, true), /unexpected batch result/);
});

test("SupabaseBackend.getSession surfaces web OAuth callback errors and cleans URL params", async () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  let replacedUrl: string | null = null;
  (globalThis as { window?: unknown }).window = {
    location: {
      origin: "https://qadr.silsilalabs.com",
      pathname: "/",
      href: "https://qadr.silsilalabs.com/?error=access_denied&error_description=Google+sign-in+cancelled",
    },
    history: {
      state: null,
      replaceState: (_state: unknown, _title: string, url: string) => {
        replacedUrl = url;
      },
    },
  };
  try {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };
    const backend = new SupabaseBackend(
      "https://proj.supabase.co",
      "sb_publishable_test_key",
      storage,
      (async () => json({}, 404)) as typeof fetch,
      { autoRefreshToken: false, detectSessionInUrl: true },
    );
    await assert.rejects(
      () => backend.getSession(),
      (e: unknown) =>
        e instanceof BackendError && /Google sign-in cancelled/.test(e.message),
    );
    assert.equal(replacedUrl, "/");
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

test("SupabaseBackend household roles: leave with successor, set role, remove, old-server fallback", async () => {
  const calls: string[] = [];
  let leaveRpcInstalled = true;
  let householdOwner = "someone-else";
  const f = createFixture((url, init, body) => {
    if (url.pathname === "/auth/v1/token") return json(makeAuthPayload());
    if (url.pathname === "/rest/v1/rpc/qadr_household_leave") {
      calls.push(`leave:${JSON.stringify(body)}`);
      if (!leaveRpcInstalled) {
        return json(
          {
            code: "PGRST202",
            message:
              "Could not find the function public.qadr_household_leave in the schema cache",
          },
          404,
        );
      }
      return json({ deleted: false });
    }
    if (url.pathname === "/rest/v1/rpc/qadr_household_set_role") {
      assert.deepEqual(body, { member_id: "mem2", role: "owner" });
      return json({
        id: "mem2",
        household_id: "hh1",
        user_id: "22222222-2222-4222-8222-222222222222",
        role: "owner",
        status: "active",
        joined_at: "2026-12-01T10:00:00Z",
      });
    }
    if (url.pathname === "/rest/v1/rpc/qadr_household_remove_member") {
      calls.push(`remove:${JSON.stringify(body)}`);
      return new Response(null, { status: 204 });
    }
    if (url.pathname === "/rest/v1/rpc/qadr_household_invite") {
      assert.deepEqual(body, {
        household_id: "hh1",
        role: "owner",
        invite_email: "partner@example.test",
      });
      return json({
        id: "mem3",
        household_id: "hh1",
        user_id: null,
        role: "owner",
        status: "pending",
        invite_code: "WXYZ2345",
        invite_expires_at: "2026-12-15T10:00:00Z",
        invite_email: "partner@example.test",
      });
    }
    if (url.pathname === "/rest/v1/qadr_households") {
      if ((init.method ?? "GET") === "DELETE") {
        calls.push("households:delete");
        return new Response(null, { status: 204 });
      }
      calls.push("households:get");
      return json([{ id: "hh1", name: "Home", owner_id: householdOwner }]);
    }
    if (url.pathname === "/rest/v1/qadr_household_members") {
      if ((init.method ?? "GET") === "DELETE") {
        calls.push(`members:delete:${url.search}`);
        return new Response(null, { status: 204 });
      }
      return json([
        {
          id: "mem1",
          household_id: "hh1",
          user_id: "11111111-1111-4111-8111-111111111111",
          role: "editor",
          status: "active",
        },
      ]);
    }
    throw new Error(`Unhandled ${init.method ?? "GET"} ${url.pathname}`);
  });
  await f.backend.signIn("danish@example.test", "secret123");

  await f.backend.leaveHousehold("hh1", "mem2");
  assert.deepEqual(
    calls.shift(),
    'leave:{"household_id":"hh1","successor_member_id":"mem2"}',
  );

  const promoted = await f.backend.setHouseholdMemberRole("mem2", "owner");
  assert.equal(promoted.role, "owner");
  assert.equal(promoted.joined_at, "2026-12-01T10:00:00Z");

  await f.backend.removeHouseholdMember("mem9");
  assert.deepEqual(calls.shift(), 'remove:{"member_id":"mem9"}');

  const invite = await f.backend.createHouseholdInvite(
    "hh1",
    "owner",
    "partner@example.test",
  );
  assert.equal(invite.invite_email, "partner@example.test");
  assert.equal(invite.invite_expires_at, "2026-12-15T10:00:00Z");

  // A server without the roles migration falls back to deleting the membership row.
  leaveRpcInstalled = false;
  await f.backend.leaveHousehold("hh1");
  assert.ok(
    calls.some((c) => c.startsWith("members:delete:") && c.includes("mem1")),
  );

  // ...but a creator is refused rather than deleting the household for everyone.
  householdOwner = "11111111-1111-4111-8111-111111111111";
  await assert.rejects(() => f.backend.leaveHousehold("hh1"), /latest server update/);
  assert.ok(!calls.some((c) => c.startsWith("households:delete")));
});

test("SupabaseBackend gives a shared account to the household", async () => {
  const f = createFixture((url, init, body) => {
    if (url.pathname === "/auth/v1/token") return json(makeAuthPayload());
    if (url.pathname === "/rest/v1/rpc/qadr_account_give_to_household") {
      assert.deepEqual(body, { account_id: "acc9" });
      return json({
        id: "acc9",
        name: "Joint card",
        type: "credit_card",
        opening_balance: 0,
        opening_date: "2026-01-01",
        color: "#1d5b48",
        household_id: "hh1",
        household_owned: true,
        user_id: "11111111-1111-4111-8111-111111111111",
      });
    }
    throw new Error(`Unhandled ${init.method ?? "GET"} ${url.pathname}`);
  });
  await f.backend.signIn("danish@example.test", "secret123");
  const account = await f.backend.giveAccountToHousehold("acc9");
  assert.equal(account.household_owned, true);
  assert.equal(account.household_id, "hh1");
});

test("Home core issues six reads; optional domains fetch only their tables", async () => {
  const f = createFixture((url) => {
    if (url.pathname === "/auth/v1/token") return json(makeAuthPayload());
    if (url.pathname.startsWith("/rest/v1/qadr_")) return json([]);
    throw new Error(`Unexpected test path: ${url.pathname}`);
  });
  await f.backend.signIn("danish@example.test", "secret123");
  const readTables = () =>
    f.calls.filter((c) => c.path.startsWith("/rest/v1/qadr_"))
      .map((c) => c.path.split("/qadr_")[1]).sort();
  f.calls.length = 0;
  await f.backend.load();
  assert.equal(readTables().length, 14);
  f.calls.length = 0;
  const core = await f.backend.loadWorkspaceCore();
  assert.deepEqual(readTables(), [
    "accounts", "budgets", "categories", "rules", "transactions", "user_settings",
  ]);
  assert.equal(core.net_worth_items, undefined);
  assert.equal(core.recurring, undefined);
  assert.equal(core.goals, undefined);
  f.calls.length = 0;
  await f.backend.loadWorkspaceSection("recurring");
  assert.deepEqual(readTables(), ["recurring", "recurring_occurrences", "recurring_prefs"]);
  f.calls.length = 0;
  await f.backend.loadWorkspaceSection("goals");
  assert.deepEqual(readTables(), ["goal_contributions", "goals"]);
  f.calls.length = 0;
  await f.backend.loadWorkspaceSection("netWorth");
  assert.deepEqual(readTables(), [
    "net_worth_account_inclusions", "net_worth_items", "net_worth_metal_holdings",
    "net_worth_snapshots",
  ]);
  f.calls.length = 0;
  await f.backend.loadWorkspaceSection("loanPlans");
  assert.deepEqual(readTables(), ["loan_payoff_plans"]);
});

test("a large transaction table loads in parallel id ranges, never by offset", async () => {
  const hex = (n: number) => n.toString(16).padStart(8, "0");
  // 2,000 made-up ids spread evenly over the UUID space.
  const ids = Array.from({ length: 2000 }, (_, i) =>
    `${hex(Math.floor((i + 0.5) * (2 ** 32 / 2000)))}-0000-4000-8000-${String(i).padStart(12, "0")}`,
  );
  const progress: number[] = [];
  const f = createFixture((url) => {
    if (url.pathname === "/auth/v1/token") return json(makeAuthPayload());
    if (url.pathname === "/rest/v1/qadr_transactions") {
      assert.equal(url.searchParams.get("offset"), null);
      let rows = ids;
      for (const filter of url.searchParams.getAll("id")) {
        const [op, value] = [filter.slice(0, filter.indexOf(".")), filter.slice(filter.indexOf(".") + 1)];
        rows = rows.filter((id) =>
          op === "gt" ? id > value : op === "gte" ? id >= value : op === "lt" ? id < value : true,
        );
      }
      const limit = Number(url.searchParams.get("limit"));
      return json(rows.slice(0, limit).map((id) => ({
        id, type: "expense", amount: 100, account_id: "acc1", date: "2026-01-01",
      })));
    }
    if (url.pathname.startsWith("/rest/v1/qadr_")) return json([]);
    throw new Error(`Unexpected test path: ${url.pathname}`);
  });
  await f.backend.signIn("danish@example.test", "secret123");
  f.calls.length = 0;
  const core = await f.backend.loadWorkspaceCore((p) => progress.push(p.transactions.fraction));
  assert.deepEqual(core.transactions.map((t) => t.id), ids);
  const txReads = f.calls.filter((c) => c.path === "/rest/v1/qadr_transactions");
  assert.ok(txReads.length <= 1 + 8 * 2, `transaction reads: ${txReads.length}`);
  assert.equal(progress.at(-1), 1);
});

test("full planning read preserves existing plans even if the inclusion table is absent", async () => {
  const f = createFixture((url) => {
    if (url.pathname === "/auth/v1/token") return json(makeAuthPayload());
    if (url.pathname === "/rest/v1/qadr_net_worth_account_inclusions") {
      return json({ code: "PGRST205", message: "Missing inclusion table" }, 404);
    }
    if (url.pathname === "/rest/v1/qadr_loan_payoff_plans") {
      return json([{
        id: "test-plan",
        account_id: "test-loan",
        rate_type: "interest_free",
        annual_rate_bps: 0,
        recurring_schedule_id: "test-schedule",
        notes: "",
      }]);
    }
    throw new Error(`Unexpected test path: ${url.pathname}`);
  });
  await f.backend.signIn("danish@example.test", "secret123");
  const full = await f.backend.loadNetWorthPlanning();
  assert.equal(full.supported, false);
  assert.deepEqual(full.inclusions, []);
  assert.equal(full.loanPlans[0].recurring_schedule_id, "test-schedule");
  const lazy = await f.backend.loadWorkspaceSection("loanPlans");
  assert.deepEqual(lazy.loan_payoff_plans, full.loanPlans);
});

function receiptFixture(opts: {
  existing?: string[];
  failList?: boolean | "throw";
  failUpload?: boolean;
  failPatch?: boolean;
}) {
  const txRow = (receipt: string | null) => ({
    id: "txreceipt000002",
    type: "expense",
    amount: 5000,
    account_id: "acc1",
    to_account_id: null,
    category_id: "cat1",
    date: "2026-11-20",
    payee: "Cafe",
    notes: "",
    receipt,
  });
  const events: string[] = [];
  const f = createFixture((url, init, body) => {
    const method = (init.method ?? "GET").toUpperCase();
    if (url.pathname === "/auth/v1/token") return json(makeAuthPayload());
    if (url.pathname === "/rest/v1/qadr_transactions") {
      events.push(`${method} tx`);
      if (method === "POST") return json(txRow(null));
      if (method === "PATCH") {
        if (opts.failPatch) return json({ message: "boom", code: "XX000" }, 500);
        return json(txRow((body as { receipt?: string | null }).receipt ?? null));
      }
      if (method === "DELETE") return json(null, 204);
    }
    if (url.pathname === "/storage/v1/object/list/receipts") {
      if (opts.failList === "throw") {
        throw new TypeError("Failed to fetch");
      }
      if (opts.failList) {
        return json({ statusCode: "500", error: "Internal", message: "List failed" }, 500);
      }
      return json((opts.existing ?? []).map((name) => ({ name, id: name })));
    }
    if (url.pathname === "/storage/v1/object/receipts" && method === "DELETE") {
      events.push(`remove ${(body as { prefixes: string[] }).prefixes.join(",")}`);
      return json([]);
    }
    if (url.pathname.startsWith("/storage/v1/object/receipts/") && method === "POST") {
      events.push(`upload ${url.pathname.slice("/storage/v1/object/receipts/".length)}`);
      if (opts.failUpload) return json({ statusCode: "400", error: "Bad", message: "Upload refused" }, 400);
      return json({ Key: url.pathname });
    }
    throw new Error(`Unhandled ${method} ${url.pathname}${url.search}`);
  });
  return { ...f, events };
}

const receiptTx = {
  type: "expense",
  amount: 5000,
  account_id: "acc1",
  category_id: "cat1",
  date: "2026-11-20",
  payee: "Cafe",
  notes: "",
};

test("removing a receipt clears the row before deleting the stored file", async () => {
  const failing = receiptFixture({ existing: ["old.pdf"], failPatch: true });
  await failing.backend.signIn("user@example.test", "secret123");
  await assert.rejects(
    failing.backend.saveTransactionWithReceipt(receiptTx, "txreceipt000002", null, true),
  );
  assert.deepEqual(failing.events, ["PATCH tx"], "file stays when the row update fails");

  const ok = receiptFixture({ existing: ["old.pdf"] });
  await ok.backend.signIn("user@example.test", "secret123");
  const saved = await ok.backend.saveTransactionWithReceipt(receiptTx, "txreceipt000002", null, true);
  assert.equal(saved.receipt ?? null, null);
  assert.deepEqual(ok.events, ["PATCH tx", "remove txreceipt000002/old.pdf"]);
});

test("a failed receipt upload or link rolls back the new transaction", async () => {
  const file = new File(["PDF"], "bill.pdf", { type: "application/pdf" });
  const upload = receiptFixture({ failUpload: true });
  await upload.backend.signIn("user@example.test", "secret123");
  await assert.rejects(
    upload.backend.saveTransactionWithReceipt(receiptTx, undefined, file),
    /Upload refused/,
  );
  assert.deepEqual(upload.events, ["POST tx", "upload txreceipt000002/bill.pdf", "DELETE tx"]);

  const link = receiptFixture({ failPatch: true });
  await link.backend.signIn("user@example.test", "secret123");
  await assert.rejects(link.backend.saveTransactionWithReceipt(receiptTx, undefined, file));
  assert.deepEqual(link.events, [
    "POST tx",
    "upload txreceipt000002/bill.pdf",
    "PATCH tx",
    "remove txreceipt000002/bill.pdf",
    "DELETE tx",
  ]);
});

test("replacing a receipt removes the old file only after the row points at the new one", async () => {
  const file = new File(["PDF"], "new.pdf", { type: "application/pdf" });
  const ok = receiptFixture({ existing: ["old.pdf"] });
  await ok.backend.signIn("user@example.test", "secret123");
  const saved = await ok.backend.saveTransactionWithReceipt(receiptTx, "txreceipt000002", file);
  assert.equal(saved.receipt, "new.pdf");
  assert.deepEqual(ok.events, ["upload txreceipt000002/new.pdf", "PATCH tx", "remove txreceipt000002/old.pdf"]);

  const failing = receiptFixture({ existing: ["old.pdf"], failPatch: true });
  await failing.backend.signIn("user@example.test", "secret123");
  await assert.rejects(failing.backend.saveTransactionWithReceipt(receiptTx, "txreceipt000002", file));
  assert.deepEqual(failing.events, ["upload txreceipt000002/new.pdf", "PATCH tx", "remove txreceipt000002/new.pdf"]);

  const sameName = receiptFixture({ existing: ["new.pdf"], failPatch: true });
  await sameName.backend.signIn("user@example.test", "secret123");
  await assert.rejects(sameName.backend.saveTransactionWithReceipt(receiptTx, "txreceipt000002", file));
  assert.deepEqual(sameName.events, ["upload txreceipt000002/new.pdf", "PATCH tx"], "an overwritten file is never deleted");

  const listError = receiptFixture({ failList: true, failPatch: true });
  await listError.backend.signIn("user@example.test", "secret123");
  await assert.rejects(listError.backend.saveTransactionWithReceipt(receiptTx, "txreceipt000002", file));
  assert.deepEqual(listError.events, ["upload txreceipt000002/new.pdf", "PATCH tx"], "list error skips rollback delete");

  const listThrow = receiptFixture({ failList: "throw", failPatch: true });
  await listThrow.backend.signIn("user@example.test", "secret123");
  await assert.rejects(listThrow.backend.saveTransactionWithReceipt(receiptTx, "txreceipt000002", file));
  assert.deepEqual(listThrow.events, ["upload txreceipt000002/new.pdf", "PATCH tx"], "list throw skips rollback delete");
});

test("changePassword verifies the current password without replacing the live session", async () => {
  let tokenCalls = 0;
  const f = createFixture((url, init, body) => {
    if (url.pathname === "/auth/v1/token") {
      tokenCalls++;
      if (tokenCalls === 1) return json(makeAuthPayload());
      const { password } = body as { password: string };
      if (password !== "current-pass") {
        return json({ error: "invalid_grant", error_description: "Invalid login credentials" }, 400);
      }
      return json({ ...makeAuthPayload(), access_token: "throwaway-token" });
    }
    if (url.pathname === "/auth/v1/logout") return json(null, 204);
    if (url.pathname === "/auth/v1/user" && (init.method ?? "GET").toUpperCase() === "PUT") {
      return json(makeAuthPayload().user);
    }
    throw new Error(`Unhandled ${init.method ?? "GET"} ${url.pathname}`);
  });
  const session = await f.backend.signIn("user@example.test", "current-pass");
  const updates = () => f.calls.filter((c) => c.path === "/auth/v1/user" && c.method === "PUT").length;

  await assert.rejects(
    f.backend.changePassword("", "new-password-1", "new-password-1"),
    /Current password is incorrect/,
  );
  await assert.rejects(
    f.backend.changePassword("wrong-pass", "new-password-1", "new-password-1"),
    (err: unknown) => err instanceof BackendError && /Current password is incorrect/.test(err.message),
  );
  assert.equal(updates(), 0);

  await f.backend.changePassword("current-pass", "new-password-1", "new-password-1");
  assert.equal(updates(), 1);
  const update = f.calls.find((c) => c.path === "/auth/v1/user" && c.method === "PUT")!;
  assert.equal(update.headers.get("authorization"), `Bearer ${session.token}`);
  const logout = f.calls.find((c) => c.path === "/auth/v1/logout")!;
  assert.equal(logout.headers.get("authorization"), "Bearer throwaway-token");
  assert.equal((await f.backend.getSession())?.token, session.token);
});

test("verifyMfaTotp keeps profile metadata on the verified session", async () => {
  const factor = { id: "factor-totp-1", factor_type: "totp", status: "verified" };
  const withMeta = (aal: "aal1" | "aal2") => {
    const payload = makeAuthPayload({ aal, factors: [factor] });
    payload.user.user_metadata = {
      display_name: "Demo User",
      bio: "Made-up bio",
      avatar_accent: "#2d6a4f",
    } as never;
    return payload;
  };
  const f = createFixture((url) => {
    if (url.pathname === "/auth/v1/token") return json(withMeta("aal1"));
    if (url.pathname === "/auth/v1/user") return json(withMeta("aal1").user);
    if (url.pathname === "/auth/v1/factors/factor-totp-1/challenge") {
      return json({ id: "challenge-1", type: "totp", expires_at: Math.floor(Date.now() / 1000) + 300 });
    }
    if (url.pathname === "/auth/v1/factors/factor-totp-1/verify") return json(withMeta("aal2"));
    throw new Error(`Unhandled ${url.pathname}`);
  });
  await assert.rejects(f.backend.signIn("user@example.test", "secret123"), MfaRequiredError);
  const session = await f.backend.verifyMfaTotp("factor-totp-1", "challenge-1", "123456");
  assert.equal(session.user.displayName, "Demo User");
  assert.equal(session.user.bio, "Made-up bio");
  assert.ok(session.user.avatarAccent);
});

test("createMany sends Prefer missing=default so heterogeneous batch rows keep DB defaults", async () => {
  let prefer = "";
  const f = createFixture((url, init) => {
    if (url.pathname === "/auth/v1/token") return json(makeAuthPayload());
    if (url.pathname === "/rest/v1/qadr_captured_alerts" && init.method === "POST") {
      prefer = new Headers(init.headers).get("prefer") ?? "";
      return json([
        { id: "a1", source: "email", subject: "", raw_text: "", parsed_type: "expense", parsed_amount: 100, parsed_date: "2026-11-01", parsed_payee: "", parsed_notes: "", account_hint: "", status: "pending", created_at_iso: "2026-11-01T00:00:00Z" },
        { id: "a2", source: "email", subject: "", raw_text: "", parsed_type: "expense", parsed_amount: 200, parsed_date: "2026-11-02", parsed_payee: "", parsed_notes: "", account_hint: "", status: "pending", created_at_iso: "2026-11-02T00:00:00Z" },
      ]);
    }
    throw new Error(`Unhandled ${url.pathname}`);
  });
  await f.backend.signIn("user@example.test", "secret123");
  await f.backend.createMany("captured_alerts", [
    { source: "email", subject: "", raw_text: "", parsed_type: "expense", parsed_amount: 100, parsed_date: "2026-11-01", parsed_payee: "", parsed_notes: "", account_hint: "", status: "pending", created_at_iso: "2026-11-01T00:00:00Z", top_suggestions: [] },
    { source: "email", subject: "", raw_text: "", parsed_type: "expense", parsed_amount: 200, parsed_date: "2026-11-02", parsed_payee: "", parsed_notes: "", account_hint: "", status: "pending", created_at_iso: "2026-11-02T00:00:00Z" },
  ], () => {});
  assert.match(prefer, /missing=default/);
});

test("Net Worth loads metal holdings, and still loads when their table isn't installed", async () => {
  let installed = true;
  const f = createFixture((url) => {
    if (url.pathname === "/auth/v1/token") return json(makeAuthPayload());
    if (url.pathname === "/rest/v1/qadr_net_worth_metal_holdings") {
      if (!installed) return json({ code: "PGRST205", message: "Missing table" }, 404);
      return json([
        { id: "h1", item_id: "item1", metal: "gold", fineness: 916, weight_mg: 20000, cost: 500000 },
        { id: "h2", item_id: "item2", metal: "gold", fineness: 123, weight_mg: 20000, cost: null },
      ]);
    }
    if (url.pathname.startsWith("/rest/v1/qadr_")) return json([]);
    throw new Error(`Unexpected test path: ${url.pathname}`);
  });
  await f.backend.signIn("danish@example.test", "secret123");
  const loaded = await f.backend.loadWorkspaceSection("netWorth");
  assert.deepEqual(loaded.net_worth_metal_holdings, [
    { id: "h1", item_id: "item1", metal: "gold", fineness: 916, weight_mg: 20000, cost: 500000 },
  ]);
  installed = false;
  const missing = await f.backend.loadWorkspaceSection("netWorth");
  assert.deepEqual(missing.net_worth_metal_holdings, []);
});

test("saving a metal holding upserts by item and deleting removes it by item", async () => {
  const f = createFixture((url, init, body) => {
    if (url.pathname === "/auth/v1/token") return json(makeAuthPayload());
    if (url.pathname === "/rest/v1/qadr_net_worth_metal_holdings") {
      if (init.method === "DELETE") return json([]);
      return json({ id: "h1", ...(body as Record<string, unknown>) });
    }
    throw new Error(`Unexpected test path: ${url.pathname}`);
  });
  await f.backend.signIn("danish@example.test", "secret123");
  const saved = await f.backend.saveMetalHolding({
    item_id: "item1", metal: "silver", fineness: 925, weight_mg: 31103, cost: null,
  });
  assert.equal(saved.metal, "silver");
  const upsert = f.calls.find((c) => c.path === "/rest/v1/qadr_net_worth_metal_holdings" && c.method === "POST");
  assert.ok(upsert, "an upsert was sent");
  assert.match(upsert.search, /on_conflict=item_id/);
  await f.backend.deleteMetalHolding("item1");
  const del = f.calls.find((c) => c.path === "/rest/v1/qadr_net_worth_metal_holdings" && c.method === "DELETE");
  assert.match(del?.search ?? "", /item_id=eq\.item1/);
  await assert.rejects(
    f.backend.saveMetalHolding({ item_id: "item1", metal: "gold", fineness: 925, weight_mg: 1000, cost: null }),
    /purity/,
  );
});

test("SupabaseBackend API keys: list, make once, turn off, and a server without them", async () => {
  const row = {
    id: "key1", name: "Tracker", key_preview: "sfk_0123…cdef", scopes: ["days"], access: "read", expires_at: null,
    last_used_at: null, created_at: "2026-12-24T08:00:00Z",
  };
  let rows: unknown[] = [row];
  let installed = true;
  const f = createFixture((url, init) => {
    if (url.pathname === "/auth/v1/token") return json(makeAuthPayload());
    if (url.pathname === "/rest/v1/rpc/qadr_create_api_key") return json({ ...row, key: "sfk_secret" });
    if (url.pathname === "/rest/v1/qadr_api_keys") {
      if (!installed) return json({ code: "PGRST205", message: "Could not find the table 'public.qadr_api_keys' in the schema cache" }, 404);
      if (init.method === "DELETE") {
        const gone = rows;
        rows = [];
        return json(gone);
      }
      return json(rows);
    }
    return json({});
  });
  await assert.rejects(() => f.backend.apiKeys.list(), /sign in/i);
  await f.backend.signIn("someone@example.test", "secret123");

  assert.equal(f.backend.apiKeys, f.backend.apiKeys, "the same object each time");
  assert.equal(f.backend.apiKeys.address, "https://proj.supabase.co/functions/v1/api/v1");
  assert.deepEqual(await f.backend.apiKeys.list(), [row]);
  assert.doesNotMatch(f.calls.at(-1)!.search, /hash|\*/, "only the columns people may read are asked for");

  const made = await f.backend.apiKeys.create({ name: "Tracker", scopes: ["transactions"], access: "add", expiresDays: 30 });
  assert.deepEqual(f.calls.at(-1)!.body, { p_name: "Tracker", p_scopes: ["transactions"], p_expires_days: 30, p_access: "add" });
  assert.equal(made.key, "sfk_secret");
  assert.equal("key" in made.info, false, "the list never holds the key itself");

  await f.backend.apiKeys.remove("key1");
  assert.match(f.calls.at(-1)!.search, /id=eq\.key1/);
  await assert.rejects(() => f.backend.apiKeys.remove("key1"), /already turned off/);

  installed = false;
  await assert.rejects(() => f.backend.apiKeys.list(), MissingCollectionError);
});
