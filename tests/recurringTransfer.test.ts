import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildConfirmTransaction,
  dashboardRecurringSummary,
  validateOccurrenceConfirmation,
  validateRecurringSchedule,
} from "../src/recurring.ts";
import { buildIntelligentForecast } from "../src/recurringForecast.ts";
import {
  createBackup,
  parseAndValidateBackup,
  serializeBackup,
} from "../src/backup.ts";
import { planAccountDeletion } from "../src/accountDeletion.ts";
import type {
  Account,
  Ledger,
  RecurringSchedule,
  Transaction,
} from "../src/domain.ts";

const initial: Account = {
  id: "personal",
  name: "Personal",
  type: "current",
  currency: "AED",
  opening_date: "2026-01-01",
  opening_balance: 100_000,
  color: "#555555",
};
const joint: Account = {
  ...initial,
  name: "Joint",
  id: "joint",
  household_owned: true,
  household_id: "home",
  opening_balance: 0,
};
const other: Account = { ...initial, name: "Other", id: "other" };
const usd: Account = { ...initial, name: "USD", id: "usd", currency: "USD" };
const schedule: RecurringSchedule = {
  id: "recurring-transfer",
  name: "Home contribution",
  type: "transfer",
  amount: 10_000,
  currency: "AED",
  amount_type: "fixed",
  account_id: initial.id,
  to_account_id: joint.id,
  category_id: null,
  frequency: "monthly",
  start_date: "2026-12-09",
  end_date: "2026-12-09",
  status: "active",
  notes: "",
};
const transfer: Transaction = {
  id: "actual",
  type: "transfer",
  amount: 10_000,
  account_id: initial.id,
  to_account_id: joint.id,
  category_id: null,
  date: schedule.start_date,
  payee: "",
  notes: "",
};
const ledger: Ledger = {
  accounts: [initial, joint, other, usd],
  categories: [],
  transactions: [],
  recurring: [schedule],
  recurring_occurrences: [],
};
const input = {
  recurring_id: schedule.id,
  occurrence_date: schedule.start_date,
  transaction_id: transfer.id,
};

test("recurring transfers require fixed same-currency different accounts and no category", () => {
  assert.doesNotThrow(() => validateRecurringSchedule(schedule, ledger));
  for (const change of [
    { to_account_id: null },
    { to_account_id: initial.id },
    { to_account_id: usd.id },
    { currency: "USD" },
    { amount_type: "variable" as const },
    { category_id: "not-allowed" },
    { type: "income" as const },
  ])
    assert.throws(() =>
      validateRecurringSchedule({ ...schedule, ...change }, ledger),
    );
});

test("recurring transfer confirmations link only matching existing transactions", () => {
  assert.doesNotThrow(() =>
    validateOccurrenceConfirmation(input, {
      ...ledger,
      transactions: [transfer],
    }),
  );
  assert.throws(
    () => buildConfirmTransaction(schedule, schedule.start_date, ledger),
    /then link it here/,
  );
  for (const change of [
    { account_id: joint.id, to_account_id: initial.id },
    { to_account_id: other.id },
    { to_amount: 4000 },
    { type: "expense" as const },
  ])
    assert.throws(() =>
      validateOccurrenceConfirmation(input, {
        ...ledger,
        transactions: [{ ...transfer, ...change }],
      }),
    );
  const confirmed = {
    ...ledger,
    transactions: [transfer],
    recurring_occurrences: [{ ...input, id: "occ" }],
  };
  assert.throws(
    () => validateOccurrenceConfirmation(input, confirmed),
    /already been confirmed/,
  );
  // Moving one end keeps the linked history; moving both ends at once would
  // leave a linked transfer that shares no account with the schedule.
  assert.doesNotThrow(() =>
    validateRecurringSchedule({ ...schedule, to_account_id: other.id }, confirmed),
  );
  assert.doesNotThrow(() =>
    validateRecurringSchedule({ ...schedule, account_id: other.id }, confirmed),
  );
  assert.throws(
    () =>
      validateRecurringSchedule(
        { ...schedule, account_id: other.id, to_account_id: initial.id },
        confirmed,
      ),
    /one account at a time/,
  );
  const plan = planAccountDeletion(confirmed, joint.id);
  assert.deepEqual(plan.recurringIds, [schedule.id]);
});

test("a scheduled transfer projects both accounts without changing net or income/spending", () => {
  const scoped = { ...ledger, accounts: [initial, joint] };
  const forecast = buildIntelligentForecast(scoped, schedule.start_date);
  const h = forecast.horizons[30];
  assert.equal(h.unconfirmedCount, 1);
  assert.equal(h.expense.expected, 0);
  assert.equal(h.income.expected, 0);
  assert.deepEqual(
    forecast.accountProjections.map((a) => a.horizons[30].scheduledDelta),
    [-10_000, 10_000],
  );
  assert.equal(
    forecast.totalsProjection.horizons[30].projectedNetBalance,
    100_000,
  );
  assert.equal(forecast.monthlyCommitment.totalExpense, 0);
  assert.equal(
    dashboardRecurringSummary(scoped, schedule.start_date).upcoming30Days
      .expense,
    0,
  );
  const confirmed = {
    ...scoped,
    transactions: [transfer],
    recurring_occurrences: [{ ...input, id: "occ" }],
  };
  const actual = buildIntelligentForecast(confirmed, schedule.start_date);
  assert.deepEqual(
    actual.accountProjections.map((a) => a.horizons[30].scheduledDelta),
    [0, 0],
  );
  assert.equal(
    actual.totalsProjection.horizons[30].projectedNetBalance,
    100_000,
  );
});

test("backup validates and round-trips transfer destination and linked occurrence", () => {
  const confirmed = {
    ...ledger,
    transactions: [transfer],
    recurring_occurrences: [{ ...input, id: "occ" }],
  };
  const backup = createBackup(confirmed);
  const restored = parseAndValidateBackup(serializeBackup(backup)).backup;
  assert.equal(restored.data.recurring[0].to_account_id, joint.id);
  assert.equal(
    restored.data.recurring_occurrences[0].transaction_id,
    transfer.id,
  );
  // A schedule that later moved its destination still restores its history.
  backup.data.recurring[0].to_account_id = other.id;
  assert.doesNotThrow(() => parseAndValidateBackup(serializeBackup(backup)));
  backup.data.recurring[0].account_id = other.id;
  backup.data.recurring[0].to_account_id = initial.id;
  assert.throws(
    () => parseAndValidateBackup(serializeBackup(backup)),
    /does not match the scheduled transfer accounts/,
  );
});
