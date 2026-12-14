import assert from "node:assert/strict";
import test from "node:test";
import { emptyLedger, type Ledger } from "../src/domain.ts";
import { buildPlanHub } from "../src/planHub.ts";

const ledger: Ledger = {
  ...emptyLedger,
  accounts: [
    { id: "cash", name: "Cash", type: "bank", opening_balance: 100000, opening_date: "2026-01-01", color: "#000", currency: "AED" },
    { id: "car", name: "Car loan", type: "loan", opening_balance: -500000, opening_date: "2026-01-01", color: "#000", currency: "AED", is_loan: true },
    { id: "paid", name: "Old loan", type: "loan", opening_balance: 0, opening_date: "2026-01-01", color: "#000", currency: "AED", is_loan: true },
  ],
  goals: [
    { id: "g1", name: "Trip", target_amount: 10000, current_amount: 5000, target_date: null, account_id: null, color: "#000", kind: "savings", status: "active", notes: "" },
    { id: "g2", name: "Done", target_amount: 10000, current_amount: 10000, target_date: null, account_id: null, color: "#000", kind: "savings", status: "active", notes: "" },
    { id: "g3", name: "Paused", target_amount: 10000, current_amount: 0, target_date: null, account_id: null, color: "#000", kind: "savings", status: "paused", notes: "" },
  ],
  recurring: [
    { id: "r1", name: "Rent", type: "expense", amount: 300000, amount_type: "fixed", account_id: "cash", category_id: null, frequency: "monthly", start_date: "2026-01-15", end_date: null, status: "active", notes: "" },
  ],
} as Ledger;

test("plan hub composes goals, upcoming, loans and shared spending", () => {
  const hub = buildPlanHub({
    ledger,
    todayIso: "2026-12-10",
    userId: "me",
    sharedExpenses: [
      { id: "x1", household_id: "h", paid_by: "me", transaction_id: null, date: "2026-12-02", payee: "Shop", amount: 2500, currency: "AED", category_id: null, note: "", paid_from_account_id: null, paid_from_label: null, status: "open" },
      { id: "x2", household_id: "h", paid_by: "other", transaction_id: null, date: "2026-12-03", payee: "Shop", amount: 900, currency: "AED", category_id: null, note: "", paid_from_account_id: null, paid_from_label: null, status: "open" },
      { id: "x3", household_id: "h", paid_by: "me", transaction_id: null, date: "2026-11-03", payee: "Shop", amount: 900, currency: "AED", category_id: null, note: "", paid_from_account_id: null, paid_from_label: null, status: "open" },
    ],
  });
  assert.deepEqual(hub.topGoals.map((g) => g.goal.id), ["g1"]);
  assert.equal(hub.goals.pausedCount, 1);
  assert.ok(hub.upcoming.length >= 1);
  assert.equal(hub.upcoming[0].schedule.id, "r1");
  assert.ok(hub.upcoming.every((i) => i.predictedDate <= "2027-01-09"));
  assert.deepEqual(hub.loans.map((l) => [l.accountId, l.remainingDebtFils]), [["car", 500000]]);
  assert.deepEqual(hub.sharedPaid, [{ currency: "AED", amount: 2500, count: 1 }]);
});
