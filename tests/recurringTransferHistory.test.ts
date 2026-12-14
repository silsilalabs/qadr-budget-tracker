import assert from "node:assert/strict";
import { test } from "node:test";
import { createBackup, parseAndValidateBackup } from "../src/backup.ts";
import {
  describeScheduleStatus,
  validateRecurringSchedule,
} from "../src/recurring.ts";
import {
  recurringTransferHistoryCandidates,
  recurringTransferHistoryLinks,
  unambiguousTransferHistoryIds,
} from "../src/recurringTransferHistory.ts";
import {
  loanHistoryAsOf,
  loanExpenseHistoryFixture,
  loanPaymentHistoryFixture,
} from "./fixtures/loanPaymentHistory.ts";

test("previews and validates all 42 past transfers, preserving cadence and not altering transactions", () => {
  const ledger = loanPaymentHistoryFixture();
  const schedule = ledger.recurring![0];
  const sourceTransactions = structuredClone(ledger.transactions);
  const candidates = recurringTransferHistoryCandidates(
    schedule,
    ledger,
    loanHistoryAsOf,
  );
  assert.equal(candidates.length, 42);
  assert.equal(candidates[0].occurrenceDate, "2026-02-28");
  assert.equal(candidates[3].occurrenceDate, "2025-11-30");
  const selected = unambiguousTransferHistoryIds(candidates);
  const links = recurringTransferHistoryLinks(
    schedule.id,
    selected,
    ledger,
    loanHistoryAsOf,
  );
  assert.equal(links.length, 42);
  assert.equal(new Set(links.map((link) => link.occurrence_date)).size, 42);
  assert.equal(new Set(links.map((link) => link.transaction_id)).size, 42);
  assert.deepEqual(ledger.transactions, sourceTransactions);

  const reconciled = {
    ...ledger,
    recurring_occurrences: links.map((link, i) => ({
      ...link,
      id: `historical-${i}`,
    })),
  };
  assert.deepEqual(
    recurringTransferHistoryCandidates(schedule, reconciled, loanHistoryAsOf),
    [],
  );
  assert.equal(
    describeScheduleStatus(schedule, reconciled, loanHistoryAsOf).nextDueDate,
    schedule.start_date,
  );
  assert.deepEqual(
    describeScheduleStatus(schedule, reconciled, loanHistoryAsOf).overdueDates,
    [],
  );
  assert.doesNotThrow(() =>
    validateRecurringSchedule(
      { ...schedule, notes: "Memo updated" },
      reconciled,
    ),
  );
  assert.equal(
    parseAndValidateBackup(JSON.stringify(createBackup(reconciled))).backup.data
      .recurring_occurrences.length,
    42,
  );
});

test("does not silently assign multiple payments to one date, or offer wrong-direction or cross-currency rows", () => {
  const ledger = loanPaymentHistoryFixture();
  const schedule = ledger.recurring![0];
  const [base, used] = ledger.transactions;
  ledger.transactions.push(
    { ...base, id: "contender", date: "2026-02-27" },
    {
      ...base,
      id: "wrong-direction",
      account_id: schedule.to_account_id!,
      to_account_id: schedule.account_id,
    },
    { ...base, id: "different-to-amount", to_amount: base.amount - 100 },
    { ...base, id: "future", date: "2026-04-30" },
  );
  ledger.recurring_occurrences = [
    {
      id: "occupied",
      recurring_id: schedule.id,
      occurrence_date: used.date,
      transaction_id: used.id,
    },
  ];
  const result = recurringTransferHistoryCandidates(
    schedule,
    ledger,
    loanHistoryAsOf,
  );
  const ids = new Set(result.map((c) => c.transaction.id));
  for (const forbidden of [
    "wrong-direction",
    "different-to-amount",
    "future",
    used.id,
  ])
    assert.equal(ids.has(forbidden), false, forbidden);
  const unambiguous = unambiguousTransferHistoryIds(result);
  assert.equal(unambiguous.includes(base.id), false);
  assert.equal(unambiguous.includes("contender"), false);
  assert.throws(
    () =>
      recurringTransferHistoryLinks(
        schedule.id,
        [base.id, "contender"],
        ledger,
        loanHistoryAsOf,
      ),
    /only one/,
  );
  assert.throws(
    () =>
      recurringTransferHistoryLinks(
        schedule.id,
        [base.id, base.id],
        ledger,
        loanHistoryAsOf,
      ),
    /distinct/,
  );
  assert.throws(
    () =>
      recurringTransferHistoryLinks(
        schedule.id,
        [used.id],
        ledger,
        loanHistoryAsOf,
      ),
    /no longer matches/,
  );
  assert.equal(
    recurringTransferHistoryLinks(
      schedule.id,
      ["contender"],
      ledger,
      loanHistoryAsOf,
    )[0].occurrence_date,
    "2026-02-28",
  );
});

test("does not offer another household member's visible transfers to my schedule", () => {
  const ledger = loanPaymentHistoryFixture();
  const [mine, others] = ledger.transactions;
  const schedule = Object.assign(ledger.recurring![0], {
    user_id: "fixture-owner",
  });
  ledger.transactions = [
    { ...mine, user_id: "fixture-owner" } as typeof mine,
    { ...others, user_id: "fixture-household-partner" } as typeof others,
  ];
  const ids = recurringTransferHistoryCandidates(
    schedule,
    ledger,
    loanHistoryAsOf,
  ).map((c) => c.transaction.id);
  assert.deepEqual(ids, [mine.id]);
  assert.throws(
    () =>
      recurringTransferHistoryLinks(
        schedule.id,
        [others.id],
        ledger,
        loanHistoryAsOf,
      ),
    /no longer matches/,
  );
});

test("only loan-linked expense schedules can offer exact existing expense history", () => {
  const ledger = loanExpenseHistoryFixture();
  const schedule = ledger.recurring![0];
  const [tx] = ledger.transactions;
  assert.deepEqual(
    recurringTransferHistoryCandidates(schedule, ledger, loanHistoryAsOf),
    [],
  );
  ledger.loan_payoff_plans = [
    {
      id: "test-expense-loan-plan",
      account_id: "test-loan-target",
      rate_type: "interest_free",
      annual_rate_bps: 0,
      recurring_schedule_id: schedule.id,
      payment_source_account_id: null,
      planned_payment_amount: null,
      payment_frequency: null,
      notes: "",
    },
  ];
  ledger.transactions.push(
    {
      ...tx,
      id: "ordinary-unrelated-expense",
      payee: "Fixture petrol purchase",
    },
    { ...tx, id: "other-account-expense", account_id: "test-loan-target" },
    {
      ...tx,
      id: "split-expense",
      splits: [{ category_id: null, amount: tx.amount }],
    },
  );
  const candidateIds = unambiguousTransferHistoryIds(
    recurringTransferHistoryCandidates(schedule, ledger, loanHistoryAsOf),
  );
  assert.equal(candidateIds.length, 42);
  assert.equal(candidateIds.includes("ordinary-unrelated-expense"), false);
  assert.equal(candidateIds.includes("other-account-expense"), false);
  assert.equal(candidateIds.includes("split-expense"), false);
  const links = recurringTransferHistoryLinks(
    schedule.id,
    candidateIds,
    ledger,
    loanHistoryAsOf,
  );
  assert.ok(
    links.every(
      (link) =>
        link.loan_history_link &&
        link.match_reason === "Linked from loan expense history",
    ),
  );
  const backedUp = parseAndValidateBackup(
    JSON.stringify(
      createBackup({
        ...ledger,
        recurring_occurrences: links.map((link, i) => ({
          ...link,
          id: `fixture-expense-backfill-${i}`,
        })),
      }),
    ),
  );
  assert.equal(backedUp.backup.data.recurring_occurrences.length, 42);
  assert.ok(
    backedUp.backup.data.recurring_occurrences.every(
      (occ) => occ.match_reason === "Linked from loan expense history",
    ),
  );
});
