import assert from "node:assert/strict";
import test from "node:test";
import type { Account, RecurringSchedule } from "../src/domain.ts";
import {
  lowBalanceWarnings,
  type ForecastItem,
} from "../src/recurringForecast.ts";

const account: Account = {
  id: "checking",
  name: "Demo checking",
  currency: "AED",
  type: "current",
  opening_balance: 10_000,
  opening_date: "2026-01-01",
  color: "#1d5b48",
};
const balances = [{ account, currentBalance: 10_000 }];
const today = "2026-01-01";
function occurrence(
  id: string,
  date: string,
  amount: number,
  schedule: Partial<RecurringSchedule> = {},
  overrides: Partial<ForecastItem> = {},
): ForecastItem {
  return {
    schedule: {
      id,
      name: `Demo ${id}`,
      type: "expense",
      amount,
      amount_type: "fixed",
      account_id: account.id,
      category_id: null,
      frequency: "monthly",
      start_date: today,
      end_date: null,
      status: "active",
      notes: "",
      ...schedule,
    },
    scheduledDate: date,
    predictedDate: date,
    offsetDays: 0,
    status: "upcoming",
    isConfirmed: false,
    expectedAmount: amount,
    lowAmount: amount,
    highAmount: amount,
    hasRange: false,
    explanation: "Test schedule",
    ...overrides,
  };
}

test("captures a temporary negative balance even when later income restores it", () => {
  const items = [
    occurrence("salary", "2026-01-20", 20_000, { type: "income" }),
    occurrence("rent", "2026-01-10", 12_000),
  ];
  const [warning] = lowBalanceWarnings(balances, items, today, 30);
  assert.equal(warning.firstDipDate, "2026-01-10");
  assert.equal(warning.lowestProjectedExpected, -2_000);
  assert.equal(warning.lowestProjectedWorst, -2_000);
  assert.equal(warning.currentBalance, 10_000);
  assert.equal(warning.threshold, 0);
  assert.equal(warning.accountName, account.name);
  assert.equal(warning.currency, "AED");
  assert.equal(warning.hasVariableItems, false);
});

test("custom buffers warn strictly below the threshold, not at or above it", () => {
  assert.equal(
    lowBalanceWarnings(
      balances,
      [occurrence("bill", "2026-01-10", 7_000)],
      today,
      30,
      4_000,
    ).length,
    1,
  );
  assert.deepEqual(
    lowBalanceWarnings(
      balances,
      [occurrence("bill", "2026-01-10", 6_000)],
      today,
      30,
      4_000,
    ),
    [],
  );
  assert.deepEqual(
    lowBalanceWarnings(
      balances,
      [occurrence("bill", "2026-01-10", 5_000)],
      today,
      30,
      4_000,
    ),
    [],
  );
  assert.deepEqual(
    lowBalanceWarnings(
      balances,
      [occurrence("bill", "2026-01-10", 10_000)],
      today,
      30,
    ),
    [],
  );
});

test("variable bills flag uncertainty and surface a range-only possible dip", () => {
  const bill = occurrence(
    "utilities",
    "2026-01-15",
    9_000,
    { amount_type: "variable" },
    { lowAmount: 7_000, highAmount: 11_000, hasRange: true },
  );
  const [warning] = lowBalanceWarnings(balances, [bill], today, 30);
  assert.equal(warning.hasVariableItems, true);
  assert.equal(warning.lowestProjectedExpected, 1_000);
  assert.equal(warning.lowestProjectedWorst, -1_000);
  assert.equal(warning.lowestProjectedBest, 3_000);
  assert.equal(warning.firstDipDate, "2026-01-15");
});

test("variable income uses the lower income estimate for the worst balance", () => {
  const items = [
    occurrence(
      "income",
      "2026-01-05",
      5_000,
      { type: "income", amount_type: "variable" },
      { lowAmount: 1_000, highAmount: 7_000, hasRange: true },
    ),
    occurrence("bill", "2026-01-06", 12_000),
  ];
  const [warning] = lowBalanceWarnings(balances, items, today, 30);
  assert.equal(warning.lowestProjectedExpected, 3_000);
  assert.equal(warning.lowestProjectedWorst, -1_000);
});

test("30, 60 and 90-day horizons include their endpoint and exclude later payments", () => {
  for (const [days, endpoint, after] of [
    [30, "2026-01-31", "2026-02-01"],
    [60, "2026-03-02", "2026-03-03"],
    [90, "2026-04-01", "2026-04-02"],
  ] as const) {
    assert.equal(
      lowBalanceWarnings(
        balances,
        [occurrence("bill", endpoint, 11_000)],
        today,
        days,
      )[0].horizonDays,
      days,
    );
    assert.deepEqual(
      lowBalanceWarnings(
        balances,
        [occurrence("bill", after, 11_000)],
        today,
        days,
      ),
      [],
    );
  }
  const later = [occurrence("bill", "2026-03-15", 11_000)];
  assert.deepEqual(lowBalanceWarnings(balances, later, today, 30), []);
  assert.deepEqual(lowBalanceWarnings(balances, later, today, 60), []);
  assert.equal(lowBalanceWarnings(balances, later, today, 90).length, 1);
});

test("attributes outgoing schedules through the first dip, excluding unrelated and later items", () => {
  const items = [
    occurrence("later", "2026-01-20", 500),
    occurrence("rent", "2026-01-10", 8_000),
    occurrence("utilities", "2026-01-05", 3_000),
    occurrence("other", "2026-01-02", 20_000, { account_id: "other" }),
    occurrence("income", "2026-01-06", 500, { type: "income" }),
  ];
  const [warning] = lowBalanceWarnings(balances, items, today, 30);
  assert.deepEqual(warning.causingSchedules, [
    {
      scheduleId: "utilities",
      name: "Demo utilities",
      date: "2026-01-05",
      amount: 3_000,
    },
    {
      scheduleId: "rent",
      name: "Demo rent",
      date: "2026-01-10",
      amount: 8_000,
    },
  ]);
});

test("ignores confirmed and paused payments and nets same-day payments independent of ordering", () => {
  const income = occurrence("salary", "2026-01-10", 20_000, { type: "income" });
  const bill = occurrence("bill", "2026-01-10", 20_000);
  const confirmed = occurrence(
    "paid",
    "2026-01-05",
    50_000,
    {},
    { isConfirmed: true },
  );
  const paused = occurrence("paused", "2026-01-05", 50_000, {
    status: "paused",
  });
  assert.deepEqual(
    lowBalanceWarnings(balances, [bill, income, confirmed, paused], today, 30),
    [],
  );
  assert.deepEqual(
    lowBalanceWarnings(balances, [income, bill, confirmed, paused], today, 30),
    [],
  );
});

test("predicted dates determine timing and overdue unpaid items are due today", () => {
  const shifted = occurrence(
    "shifted",
    "2026-02-02",
    11_000,
    {},
    { predictedDate: "2026-01-31" },
  );
  assert.equal(
    lowBalanceWarnings(balances, [shifted], today, 30)[0].firstDipDate,
    "2026-01-31",
  );
  const overdue = occurrence("overdue", "2025-12-30", 11_000);
  assert.equal(
    lowBalanceWarnings(balances, [overdue], today, 30)[0].firstDipDate,
    today,
  );
});

test("transfers debit the sending account and credit the receiving account", () => {
  const destination = { ...account, id: "savings", name: "Demo savings" };
  const items = [
    occurrence("transfer", "2026-01-10", 11_000, {
      type: "transfer",
      to_account_id: "savings",
    }),
  ];
  const warnings = lowBalanceWarnings(
    [...balances, { account: destination, currentBalance: 0 }],
    items,
    today,
    30,
  );
  assert.deepEqual(
    warnings.map((warning) => warning.accountId),
    ["checking"],
  );
  assert.equal(warnings[0].causingSchedules[0].scheduleId, "transfer");
});

test("uses per-currency minor-unit buffers and converts occurrence amounts to account currency", () => {
  const usd = { ...account, currency: "USD" };
  const bill = occurrence("bill", "2026-01-10", 10_000, { currency: "AED" });
  const [warning] = lowBalanceWarnings(
    [{ account: usd, currentBalance: 3_000 }],
    [bill],
    today,
    30,
    0,
    {
      thresholdsByCurrency: { USD: 1_000, AED: 0 },
      rateLookup: () => ({ rate: 0.25, estimated: true }),
    },
  );
  assert.equal(warning.currency, "USD");
  assert.equal(warning.lowestProjectedExpected, 500);
  assert.equal(warning.threshold, 1_000);
  assert.equal(warning.causingSchedules[0].amount, 2_500);
  assert.equal(warning.hasEstimatedFx, true);
});

test("already-low accounts warn today without blaming future schedules", () => {
  const [warning] = lowBalanceWarnings(
    [{ account, currentBalance: -100 }],
    [occurrence("bill", "2026-01-10", 1_000)],
    today,
    30,
  );
  assert.equal(warning.firstDipDate, today);
  assert.deepEqual(warning.causingSchedules, []);
});

test("credit cards are measured on available credit, and loans or cards without a limit are skipped", () => {
  const card: Account = { ...account, id: "card", type: "credit_card", credit_limit: 100_000 };
  // A normal card balance (500.00 owed) with no upcoming charges is not a dip.
  assert.deepEqual(
    lowBalanceWarnings([{ account: card, currentBalance: -50_000 }], [], today, 30),
    [],
  );
  // A charge that exceeds the remaining 500.00 of credit is.
  const [warning] = lowBalanceWarnings(
    [{ account: card, currentBalance: -50_000 }],
    [occurrence("big", "2026-01-15", 60_000, { account_id: "card" })],
    today,
    30,
  );
  assert.equal(warning.firstDipDate, "2026-01-15");
  assert.equal(warning.currentBalance, 50_000);
  assert.equal(warning.availableCredit, true);
  assert.equal(warning.causingSchedules.length, 1);
  const noLimit: Account = { ...card, credit_limit: undefined };
  const loan: Account = { ...account, id: "loan", is_loan: true };
  assert.deepEqual(
    lowBalanceWarnings(
      [
        { account: noLimit, currentBalance: -50_000 },
        { account: loan, currentBalance: -900_000 },
      ],
      [],
      today,
      30,
    ),
    [],
  );
});
