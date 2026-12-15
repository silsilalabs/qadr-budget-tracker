import { test } from "node:test";
import assert from "node:assert/strict";
import { detectRecurringPatterns, reconcileTransactions } from "../src/recurringAutomation.ts";
import type { Ledger, RecurringSchedule, Transaction } from "../src/domain.ts";

function ledger(): Ledger {
  return {
    accounts: [
      { id: "acc_old", name: "Old Card", type: "credit_card", opening_balance: 0, opening_date: "2024-01-01", color: "#1d5b48" },
      { id: "acc_new", name: "New Card", type: "credit_card", opening_balance: 0, opening_date: "2024-01-01", color: "#696198" },
    ],
    categories: [{ id: "cat_sub", name: "Subscriptions", description: "Streaming", color: "#b68aa0" }],
    transactions: [],
    recurring: [],
    recurring_occurrences: [],
    recurring_prefs: { auto_detect: "on", auto_match: "auto", dismissed_keys: [] },
  };
}

function monthly(prefix: string, account: string, startYear: number, startMonth: number, count: number, payee: string, amount = 2500): Transaction[] {
  const out: Transaction[] = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(Date.UTC(startYear, startMonth - 1 + i, 7));
    out.push({
      id: `${prefix}_${i}`,
      type: "expense",
      amount,
      account_id: account,
      to_account_id: null,
      category_id: "cat_sub",
      date: d.toISOString().slice(0, 10),
      payee,
      notes: "",
    });
  }
  return out;
}

const endedSchedule: RecurringSchedule = {
  id: "rec_stream",
  name: "Streamly",
  type: "expense",
  amount: 2500,
  amount_type: "fixed",
  account_id: "acc_old",
  category_id: "cat_sub",
  frequency: "monthly",
  start_date: "2025-01-07",
  end_date: "2025-06-07",
  status: "ended",
  notes: "",
};

test("a series that moved accounts resumes its ended schedule instead of splitting into quarterly suggestions", () => {
  const l = ledger();
  l.recurring = [endedSchedule];
  l.transactions = [
    ...monthly("old", "acc_old", 2025, 1, 6, "STREAMLY.COM"),
    ...monthly("new", "acc_new", 2025, 7, 12, "Streamly subscription"),
  ];
  const patterns = detectRecurringPatterns(l, { asOfDate: "2026-07-01" });
  assert.equal(patterns.filter((p) => p.frequency === "quarterly").length, 0);
  const resume = patterns.find((p) => p.resumesScheduleId === "rec_stream");
  assert.ok(resume, "expected a resume suggestion");
  assert.equal(resume.frequency, "monthly");
  assert.equal(resume.draftSchedule.account_id, "acc_new");
  assert.equal(resume.draftSchedule.end_date, null);
  assert.equal(resume.draftSchedule.start_date, "2025-01-07");
  assert.equal(resume.historicalLinks.length, 12);
});

test("a schedule that already covers a monthly series leaves no quarterly leftovers", () => {
  const l = ledger();
  l.recurring = [{ ...endedSchedule, end_date: null, status: "active", account_id: "acc_new", start_date: "2025-07-07" }];
  l.transactions = monthly("new", "acc_new", 2025, 1, 18, "Streamly subscription");
  const patterns = detectRecurringPatterns(l, { asOfDate: "2026-07-01" });
  assert.equal(patterns.length, 0);
});

test("every third month of a monthly series is not offered as quarterly", () => {
  const l = ledger();
  const series = monthly("m", "acc_new", 2025, 1, 12, "Streamly subscription");
  // Monthly charges at a slightly different amount are what the monthly pass misses.
  const odd = series.map((t, i) => (i % 3 === 0 ? t : { ...t, amount: 2550 + (i % 2) * 400 }));
  l.transactions = odd;
  const patterns = detectRecurringPatterns(l, { asOfDate: "2026-01-20" });
  assert.equal(patterns.filter((p) => p.frequency === "quarterly").length, 0);
});

test("a charge from another account auto-links when the payee clearly matches", () => {
  const l = ledger();
  l.recurring = [{ ...endedSchedule, end_date: null, status: "active", start_date: "2026-10-07" }];
  l.transactions = [{ id: "tx_moved", type: "expense", amount: 2500, account_id: "acc_new", to_account_id: null, category_id: "cat_sub", date: "2026-10-07", payee: "Streamly", notes: "" }];
  const recon = reconcileTransactions(l, { asOfDate: "2026-10-10" });
  assert.equal(recon.autoLinks.length, 1);
  assert.equal(recon.autoLinks[0].schedule.id, "rec_stream");
});

test("a charge stays with the schedule on its own account when one exists", () => {
  const l = ledger();
  const base = { ...endedSchedule, end_date: null, status: "active" as const, start_date: "2026-10-07" };
  l.recurring = [base, { ...base, id: "rec_stream_new", account_id: "acc_new" }];
  l.transactions = [{ id: "tx_new", type: "expense", amount: 2500, account_id: "acc_new", to_account_id: null, category_id: "cat_sub", date: "2026-10-07", payee: "Streamly", notes: "" }];
  const recon = reconcileTransactions(l, { asOfDate: "2026-10-10" });
  assert.equal(recon.autoLinks.length, 1);
  assert.equal(recon.autoLinks[0].schedule.id, "rec_stream_new");
  assert.equal(recon.reviewCandidates.filter((c) => c.schedule.id === "rec_stream").length, 0);
});

test("a charge on an account in another currency is never auto-linked", () => {
  const l = ledger();
  l.accounts[1] = { ...l.accounts[1], currency: "USD" };
  l.recurring = [{ ...endedSchedule, end_date: null, status: "active", start_date: "2026-10-07" }];
  l.transactions = [{ id: "tx_usd", type: "expense", amount: 2500, account_id: "acc_new", to_account_id: null, category_id: "cat_sub", date: "2026-10-07", payee: "Streamly", notes: "" }];
  const recon = reconcileTransactions(l, { asOfDate: "2026-10-10" });
  assert.equal(recon.autoLinks.length, 0);
});

test("a clearly better match on another account beats a weak one on the payment's own account", () => {
  const l = ledger();
  const base = { ...endedSchedule, end_date: null, status: "active" as const, start_date: "2026-10-07" };
  l.recurring = [base, { ...base, id: "rec_stream_premium", account_id: "acc_new", amount: 10000 }];
  l.transactions = [{ id: "tx_new", type: "expense", amount: 2500, account_id: "acc_new", to_account_id: null, category_id: "cat_sub", date: "2026-10-07", payee: "Streamly", notes: "" }];
  const recon = reconcileTransactions(l, { asOfDate: "2026-10-10" });
  assert.equal(recon.autoLinks.length, 1);
  assert.equal(recon.autoLinks[0].schedule.id, "rec_stream");
});

test("resuming on an account in another currency names the new currency", () => {
  const l = ledger();
  l.accounts[1] = { ...l.accounts[1], currency: "USD" };
  l.recurring = [{ ...endedSchedule, currency: "AED" }];
  l.transactions = [
    ...monthly("old", "acc_old", 2025, 1, 6, "STREAMLY.COM"),
    ...monthly("new", "acc_new", 2025, 7, 12, "Streamly subscription"),
  ];
  const resume = detectRecurringPatterns(l, { asOfDate: "2026-07-01" }).find((p) => p.resumesScheduleId === "rec_stream");
  assert.ok(resume);
  assert.equal(resume.draftSchedule.currency, "USD");
});
