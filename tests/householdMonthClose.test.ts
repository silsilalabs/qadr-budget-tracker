import assert from "node:assert/strict";
import test from "node:test";
import type { Budget, Household, HouseholdExpense, HouseholdSettlement } from "../src/domain.ts";
import { householdMonthClose, monthCloseCsv, monthCloseText } from "../src/householdMonthClose.ts";

const HOME = "hh-home";
const A = "user-a";
const B = "user-b";
let n = 0;
const expense = (amount: number, date: string, extra: Partial<HouseholdExpense> = {}): HouseholdExpense => ({
  id: `e${++n}`,
  household_id: HOME,
  paid_by: A,
  transaction_id: null,
  date,
  payee: "Grocer",
  amount,
  currency: "AED",
  category_id: "cat-food",
  note: "",
  paid_from_account_id: null,
  paid_from_label: null,
  status: "open",
  ...extra,
});
const settlement = (amount: number, date: string, extra: Partial<HouseholdSettlement> = {}): HouseholdSettlement => ({
  id: `s${++n}`,
  household_id: HOME,
  created_by: A,
  from_user: null,
  to_user: A,
  for_account_id: null,
  amount,
  currency: "AED",
  date,
  transaction_id: null,
  note: "",
  ...extra,
});
const home: Household = { id: HOME, name: "Home", owner_id: A, currency: "AED" };
const budget: Budget = { id: "b1", category_id: "cat-food", amount: 50000, start_month: "2026-01", end_month: null, household_id: HOME };
const labels = {
  household: "Home",
  member: (id: string | null) => (id === A ? "Sam" : id === B ? "Ali" : "A former member"),
  category: (id: string | null) => (id === "cat-food" ? "Food" : ""),
};

test("month close counts only the month and carries earlier balances", () => {
  const close = householdMonthClose({
    household: home,
    month: "2026-11",
    memberIds: [A, B],
    expenses: [
      expense(10000, "2026-10-20"),
      expense(20000, "2026-11-03"),
      expense(3000, "2026-11-05", { paid_by: B, currency: "USD" }),
      expense(99999, "2026-11-06", { status: "void" }),
      expense(7000, "2026-12-01"),
    ],
    settlements: [settlement(5000, "2026-11-10"), settlement(1000, "2026-12-02")],
    budgets: [budget, { ...budget, id: "b2", household_id: null }],
  });
  assert.deepEqual(close.expenses.map((e) => e.amount), [20000, 3000]);
  assert.deepEqual(close.spent, [
    { currency: "AED", amount: 20000 },
    { currency: "USD", amount: 3000 },
  ]);
  assert.equal(close.settlements.length, 1);
  // October 100 + November 200 - settled 50, December activity ignored.
  assert.deepEqual(close.outstanding, [
    { from: null, to: A, currency: "AED", amount: 25000 },
    { from: null, to: B, currency: "USD", amount: 3000 },
  ]);
  assert.equal(close.settled, false);
  assert.deepEqual(close.budgets, [
    { categoryId: "cat-food", currency: "AED", budget: 50000, actual: 20000, status: "under" },
  ]);
});

test("split mode uses member debts and reports settled when cleared", () => {
  const split = { ...home, settle_mode: "split" as const };
  const open = householdMonthClose({
    household: split,
    month: "2026-11",
    memberIds: [A, B],
    expenses: [expense(10000, "2026-11-03")],
    settlements: [],
    budgets: [],
  });
  assert.deepEqual(open.outstanding, [{ from: B, to: A, currency: "AED", amount: 5000 }]);
  const cleared = householdMonthClose({
    household: split,
    month: "2026-11",
    memberIds: [A, B],
    expenses: [expense(10000, "2026-11-03")],
    settlements: [settlement(5000, "2026-11-04", { from_user: B, to_user: A })],
    budgets: [],
  });
  assert.equal(cleared.settled, true);
  assert.match(monthCloseText(cleared, labels), /Status: Settled/);
});

test("exports state status, currency and privacy note", () => {
  const close = householdMonthClose({
    household: home,
    month: "2026-11",
    memberIds: [A],
    expenses: [expense(12345, "2026-11-03", { payee: "=cmd" })],
    settlements: [],
    budgets: [budget],
  });
  const text = monthCloseText(close, labels);
  assert.match(text, /Status: Open/);
  assert.match(text, /Home owes Sam AED 123\.45/);
  assert.match(text, /Food: AED 123\.45 \/ AED 500\.00/);
  assert.match(text, /Only shared amounts are included/);
  const csv = monthCloseCsv(close, labels);
  assert.match(csv, /^Type,Date/);
  assert.match(csv, /expense,2026-11-03,'=cmd,Sam,,Personal account,Food,AED,123\.45/);
  assert.match(csv, /open balance,2026-11,,Home,Sam,,,AED,123\.45/);
});
