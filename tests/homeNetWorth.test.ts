import { test } from "node:test";
import assert from "node:assert/strict";
import { type Account, type Ledger, type Transaction } from "../src/domain.ts";
import { homeNetWorthSeries, netWorthGap, netWorthGapText } from "../src/homeNetWorth.ts";

const cash: Account = {
  id: "cash",
  name: "Cash",
  currency: "AED",
  type: "current",
  opening_balance: 10_000,
  opening_date: "2026-04-03",
  color: "#202020",
};
const joint: Account = {
  ...cash,
  id: "joint",
  name: "Joint",
  opening_balance: 500,
  household_owned: true,
};
const card: Account = {
  ...cash,
  id: "card",
  name: "Card",
  type: "credit_card",
  opening_balance: -1_000,
};
const outside: Account = {
  ...cash,
  id: "tracking",
  name: "Tracked",
  opening_balance: 1_000_000,
  off_budget: true,
};
const transaction = (
  id: string,
  date: string,
  amount: number,
  props: Partial<Transaction>,
): Transaction => ({
  id,
  date,
  amount,
  type: "expense",
  account_id: cash.id,
  to_account_id: null,
  category_id: null,
  payee: "",
  notes: "",
  ...props,
});

test("daily on-budget closing worth respects opening anchors, debts and both transfer directions", () => {
  const ledger: Ledger = {
    accounts: [cash, joint, card, outside],
    categories: [],
    transactions: [
      transaction("anchored", "2026-04-02", 300, {}),
      transaction("joint", "2026-04-03", 200, {
        type: "transfer",
        to_account_id: joint.id,
      }),
      transaction("tracking", "2026-04-04", 50, {
        type: "transfer",
        to_account_id: outside.id,
      }),
      transaction("incoming", "2026-04-05", 100, {
        type: "transfer",
        account_id: outside.id,
        to_account_id: cash.id,
      }),
      transaction("expense", "2026-04-06", 500, {}),
      transaction("future", "2026-04-07", 20_000, { type: "income" }),
    ],
  };
  const points = homeNetWorthSeries(
    ledger,
    "2026-04",
    "2026-04",
    "AED",
    "2026-04-06",
  );
  assert.deepEqual(
    points.map((p) => [p.date, p.amount]),
    [
      ["2026-04-01", 9_800],
      ["2026-04-02", 9_500],
      ["2026-04-03", 9_500],
      ["2026-04-04", 9_450],
      ["2026-04-05", 9_550],
      ["2026-04-06", 9_050],
    ],
  );
  const jointOnly = homeNetWorthSeries(
    { ...ledger, accounts: [joint] },
    "2026-04",
    "2026-04",
    "AED",
    "2026-04-06",
  );
  assert.deepEqual(
    jointOnly.map((p) => p.amount),
    [500, 500, 700, 700, 700, 700],
  );
});

test("market rates apply per date, and missing FX portions stay visibly partial", () => {
  const ledger: Ledger = {
    accounts: [cash, { ...joint, currency: "EUR" }],
    categories: [],
    transactions: [],
  };
  const points = homeNetWorthSeries(
    ledger,
    null,
    "2026-04",
    "AED",
    "2026-04-04",
    (_f, _t, day) => ({
      rate: day.endsWith("02") ? 4 : day.endsWith("03") ? 5 : null,
      estimated: day.endsWith("03"),
    }),
  );
  assert.deepEqual(points, [
    {
      date: "2026-04-02",
      amount: 12_000,
      estimated: false,
      unavailable: false,
    },
    { date: "2026-04-03", amount: 12_500, estimated: true, unavailable: false },
    { date: "2026-04-04", amount: 10_000, estimated: true, unavailable: true },
  ]);
  assert.deepEqual(
    homeNetWorthSeries(ledger, "2026-05", "2026-05", "AED", "2026-04-04"),
    [],
  );
  assert.deepEqual(
    homeNetWorthSeries(
      { ...ledger, accounts: [outside] },
      null,
      "2026-04",
      "AED",
      "2026-04-04",
    ),
    [],
  );
});

test("a cross-currency transfer uses the amount actually received", () => {
  const ledger: Ledger = {
    accounts: [cash, { ...joint, currency: "USD" }],
    categories: [],
    transactions: [
      transaction("fx", "2026-04-03", 1_000, {
        type: "transfer",
        to_account_id: joint.id,
        to_amount: 250,
      }),
    ],
  };
  const points = homeNetWorthSeries(
    ledger,
    "2026-04",
    "2026-04",
    "AED",
    "2026-04-03",
    () => ({ rate: 4, estimated: false }),
  );
  assert.deepEqual(
    points.map((p) => p.amount),
    [12_000, 12_000, 12_000],
  );
});

test("the budget-only figure is explained only when the full net worth differs", () => {
  assert.equal(netWorthGap(1000, 1000, 2, 0), null);
  assert.equal(netWorthGap(1000, 5000, 0, 0), null);
  assert.equal(netWorthGap(null, 5000, 1, 0), null);
  const gap = netWorthGap(1000, 5000, 3, 1)!;
  assert.equal(
    netWorthGapText(gap),
    "Only budget accounts count here. Net worth with 3 tracked assets and debts and 1 off-budget account:",
  );
  assert.equal(
    netWorthGapText(netWorthGap(1000, 2000, 1, 0)!),
    "Only budget accounts count here. Net worth with 1 tracked asset or debt:",
  );
});
