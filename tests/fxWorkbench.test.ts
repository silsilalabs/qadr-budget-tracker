import test from "node:test";
import assert from "node:assert/strict";
import type { Account, Transaction } from "../src/domain.ts";
import type { RateLookupFn } from "../src/multiCurrency.ts";
import {
  buildFxCorrectionPatch,
  DEFAULT_FX_FILTERS,
  filterFxRows,
  fxProvenance,
  fxWorkbenchRows,
} from "../src/fxWorkbench.ts";

const accounts: Account[] = [
  { id: "aed", name: "Demo AED", type: "current", currency: "AED", opening_balance: 0, opening_date: "2026-01-01", color: "#2d6a4f" },
  { id: "usd", name: "Demo USD", type: "savings", currency: "USD", opening_balance: 0, opening_date: "2026-01-01", color: "#1b4332" },
  { id: "jpy", name: "Demo JPY", type: "savings", currency: "JPY", opening_balance: 0, opening_date: "2026-01-01", color: "#1b4332" },
];

// USD has a provider estimate; JPY has no rate at all.
const rates: RateLookupFn = (from, to) => {
  if (from === to) return { rate: 1, estimated: false };
  if (from === "USD" && to === "AED") return { rate: 3.6725, estimated: true };
  return { rate: null, estimated: true };
};

function tx(id: string, over: Partial<Transaction>): Transaction {
  return { id, type: "expense", amount: 1000, account_id: "aed", category_id: null, date: "2026-11-01", payee: "Demo shop", notes: "", ...over } as Transaction;
}

const txs: Transaction[] = [
  tx("plain", {}),
  tx("awaiting", { date: "2026-11-05", amount: 3700, original_amount: 1000, original_currency: "EUR", fx_rate: 3.7, fx_source: "api_estimate", fx_status: "estimated" }),
  tx("pending", { date: "2026-11-04", amount: 0, original_amount: 2000, original_currency: "GBP", fx_source: "bank_sms", fx_status: "estimated" }),
  tx("confirmed", { date: "2026-10-01", amount: 4000, original_amount: 1000, original_currency: "EUR", fx_rate: 4, fx_source: "user_confirmed", fx_status: "exact" }),
  tx("usdacct", { date: "2026-11-02", account_id: "usd", amount: 1000 }),
  tx("jpyacct", { date: "2026-11-03", account_id: "jpy", amount: 500 }),
];

const rows = fxWorkbenchRows({ accounts, transactions: txs }, "AED", rates);
const byId = new Map(rows.map((r) => [r.tx.id, r]));

test("fxWorkbenchRows skips plain base-currency rows and classifies quality", () => {
  assert.equal(byId.has("plain"), false);
  assert.deepEqual(rows.map((r) => r.tx.id), ["awaiting", "pending", "jpyacct", "usdacct", "confirmed"]);
  assert.equal(byId.get("awaiting")!.quality, "awaiting");
  assert.equal(byId.get("pending")!.quality, "unavailable");
  assert.equal(byId.get("pending")!.reportingAmount, null);
  assert.equal(byId.get("confirmed")!.quality, "ok");
  assert.equal(byId.get("usdacct")!.quality, "estimated");
  assert.equal(byId.get("usdacct")!.reportingAmount, 3673);
  assert.equal(byId.get("jpyacct")!.quality, "unavailable");
  assert.equal(byId.get("usdacct")!.correctable, false);
  assert.equal(byId.get("awaiting")!.correctable, true);
});

test("fxProvenance separates user-confirmed rates from provider estimates", () => {
  assert.equal(fxProvenance("user_confirmed"), "user_confirmed");
  assert.equal(fxProvenance("statement_match"), "user_confirmed");
  assert.equal(fxProvenance("api_estimate"), "provider_estimate");
  assert.equal(fxProvenance(undefined), "provider_estimate");
  assert.equal(fxProvenance("bank_sms"), "bank");
});

test("filterFxRows filters by status, currency, source and date range", () => {
  const ids = (f: Partial<typeof DEFAULT_FX_FILTERS>) =>
    filterFxRows(rows, { ...DEFAULT_FX_FILTERS, ...f }).map((r) => r.tx.id);
  assert.deepEqual(ids({}), ["awaiting", "pending"]);
  assert.deepEqual(ids({ status: "all" }).length, 5);
  assert.deepEqual(ids({ status: "all", currency: "EUR" }), ["awaiting", "confirmed"]);
  assert.deepEqual(ids({ status: "all", currency: "USD" }), ["usdacct"]);
  assert.deepEqual(ids({ source: "bank_sms" }), ["pending"]);
  assert.deepEqual(ids({ status: "all", from: "2026-11-03", to: "2026-11-04" }), ["pending", "jpyacct"]);
  assert.deepEqual(ids({ from: "2026-11-03", to: "2026-11-04" }), ["pending"]);
});

test("buildFxCorrectionPatch keeps the original amount and marks the rate user-confirmed", () => {
  const awaiting = byId.get("awaiting")!;
  assert.deepEqual(buildFxCorrectionPatch(awaiting, { kind: "rate", rate: 3.9 }), {
    amount: 3900,
    fx_rate: 3.9,
    fx_source: "user_confirmed",
    fx_status: "exact",
  });
  const byAmount = buildFxCorrectionPatch(byId.get("pending")!, { kind: "amount", minor: 9500 });
  assert.equal(byAmount.amount, 9500);
  assert.equal(byAmount.fx_rate, 4.75);
  assert.equal(byAmount.fx_source, "user_confirmed");
  assert.equal(byAmount.fx_status, "exact");
  assert.throws(() => buildFxCorrectionPatch(awaiting, { kind: "rate", rate: 0 }));
  assert.throws(() => buildFxCorrectionPatch(awaiting, { kind: "amount", minor: -1 }));
  assert.throws(() => buildFxCorrectionPatch(byId.get("usdacct")!, { kind: "rate", rate: 1 }));
});
