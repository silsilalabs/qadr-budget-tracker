import assert from "node:assert/strict";
import test from "node:test";
import type { Ledger, RecurringSchedule, Transaction } from "../src/domain.ts";
import { computeNetWorthBreakdown } from "../src/netWorth.ts";
import { buildIntelligentForecast } from "../src/recurringForecast.ts";
import {
  buildCashFlowCommitments,
  classifyRecurringCommitment,
} from "../src/cashFlowCommitments.ts";

function makeBaseLedger(): Ledger {
  return {
    accounts: [
      {
        id: "acc-chk",
        name: "Everyday account",
        type: "current",
        opening_balance: 3_000_000, // 30,000 AED
        opening_date: "2026-01-01",
        color: "#1d5b48",
      },
      {
        id: "acc-loan",
        name: "Car Loan",
        type: "other",
        opening_balance: -2_000_000, // -20,000 AED
        opening_date: "2026-01-01",
        color: "#b3543b",
        is_loan: true,
      },
    ],
    categories: [
      { id: "cat-bills", name: "Bills & utilities", description: "", color: "#9e8aba" },
      { id: "cat-housing", name: "Housing", description: "", color: "#619a92" },
    ],
    transactions: [],
    recurring: [
      {
        id: "rec-rent",
        name: "Apartment Rent",
        type: "expense",
        amount: 650_000, // 6,500 AED
        amount_type: "fixed",
        account_id: "acc-chk",
        category_id: "cat-housing",
        frequency: "monthly",
        start_date: "2026-02-01",
        end_date: null,
        status: "active",
        notes: "Monthly lease",
      },
      {
        id: "rec-dewa",
        name: "DEWA Utilities",
        type: "expense",
        amount: 42_000,
        amount_type: "variable",
        account_id: "acc-chk",
        category_id: "cat-bills",
        frequency: "monthly",
        start_date: "2026-02-20",
        end_date: null,
        status: "active",
        notes: "Electricity, water & housing fee",
      },
      {
        id: "rec-loan-pay",
        name: "Car Loan Payment",
        type: "transfer",
        amount: 180_000,
        amount_type: "fixed",
        account_id: "acc-chk",
        to_account_id: "acc-loan",
        category_id: null,
        frequency: "monthly",
        start_date: "2026-02-15",
        end_date: null,
        status: "active",
        notes: "",
      },
    ],
    recurring_occurrences: [],
    net_worth_items: [],
    net_worth_snapshots: [],
    loan_payoff_plans: [
      {
        id: "lp-1",
        account_id: "acc-loan",
        rate_type: "fixed_apr",
        annual_rate_bps: 450,
        recurring_schedule_id: "rec-loan-pay",
        payment_source_account_id: "acc-chk",
        planned_payment_amount: null,
        payment_frequency: null,
        notes: "",
      },
    ],
  };
}

test("future scheduled rent appears as a housing commitment separate from debt payments and does not lower today's Net Worth", () => {
  const asOf = "2026-02-10";
  const withoutRent = makeBaseLedger();
  withoutRent.recurring = (withoutRent.recurring ?? []).filter(
    (s) => s.id !== "rec-rent",
  );
  const withRent = makeBaseLedger();

  const nwBefore = computeNetWorthBreakdown(
    withoutRent.accounts,
    withoutRent.transactions,
    withoutRent.net_worth_items ?? [],
    asOf,
  );
  const nwWithScheduledRent = computeNetWorthBreakdown(
    withRent.accounts,
    withRent.transactions,
    withRent.net_worth_items ?? [],
    asOf,
  );

  // Future scheduled rent must NOT become a loan or lower today's Net Worth
  assert.equal(nwWithScheduledRent.summary.netWorth, nwBefore.summary.netWorth);
  assert.equal(
    nwWithScheduledRent.summary.totalLiabilities,
    nwBefore.summary.totalLiabilities,
  );
  assert.equal(
    nwWithScheduledRent.summary.loanAccountLiabilities,
    nwBefore.summary.loanAccountLiabilities,
  );

  // Forward cash flow clearly separates housing rent vs debt payments vs other expenses (DEWA)
  const forecast = buildIntelligentForecast(withRent, asOf);
  const commitments = buildCashFlowCommitments(withRent, forecast, asOf);

  assert.equal(commitments.scheduleBuckets["rec-rent"], "housing_rent");
  assert.equal(commitments.scheduleBuckets["rec-loan-pay"], "debt_payment");
  assert.equal(commitments.scheduleBuckets["rec-dewa"], "other_expense");

  assert.equal(commitments.housingRent.monthlyFils, 650_000);
  assert.equal(commitments.housingRent.horizons[30], 650_000); // Mar 1 falls within 30d of Feb 10
  assert.equal(commitments.debtPayments.monthlyFils, 180_000);
  assert.equal(commitments.debtPayments.horizons[30], 180_000); // Feb 15 falls within 30d
  assert.equal(commitments.otherExpenses.monthlyFils, 42_000);
});

test("paid rent is recorded as an expense, lowers cash balance, and is excluded from remaining forecast", () => {
  const asOf = "2026-02-01";
  const ledger = makeBaseLedger();
  const paidRentTx: Transaction = {
    id: "tx-rent-feb",
    type: "expense",
    amount: 650_000,
    account_id: "acc-chk",
    to_account_id: null,
    category_id: "cat-housing",
    date: "2026-02-01",
    payee: "Apartment Rent",
    notes: "Feb rent paid",
  };
  ledger.transactions = [paidRentTx];
  ledger.recurring_occurrences = [
    {
      id: "occ-rent-feb",
      recurring_id: "rec-rent",
      occurrence_date: "2026-02-01",
      transaction_id: "tx-rent-feb",
      match_source: "manual",
    },
  ];

  // Paid rent reduces cash by 650,000 (not treated as a loan liability!)
  const nw = computeNetWorthBreakdown(
    ledger.accounts,
    ledger.transactions,
    [],
    asOf,
  );
  assert.equal(nw.summary.cashAssets, 2_350_000);
  assert.equal(nw.summary.loanAccountLiabilities, 2_000_000);
  assert.equal(nw.summary.netWorth, 350_000);

  // Confirmed Feb 1 rent is NOT double-counted in remaining 30-day forecast (only Mar 1 counts)
  const forecast = buildIntelligentForecast(ledger, asOf);
  const commitments = buildCashFlowCommitments(ledger, forecast, asOf);
  assert.equal(commitments.housingRent.horizons[30], 650_000); // Mar 1 only, not 1,300,000
});

test("Arabic rent schedule classifies as housing_rent and loan-linked expense classifies as debt_payment", () => {
  const arabicRent: RecurringSchedule = {
    id: "rec-ar-rent",
    name: "إيجار الشقة",
    type: "expense",
    amount: 500_000,
    amount_type: "fixed",
    account_id: "acc-chk",
    category_id: null,
    frequency: "monthly",
    start_date: "2026-02-01",
    end_date: null,
    status: "active",
    notes: "",
  };
  const linkedExpense: RecurringSchedule = {
    id: "rec-linked-exp",
    name: "Monthly bank draft",
    type: "expense",
    amount: 100_000,
    amount_type: "fixed",
    account_id: "acc-chk",
    category_id: null,
    frequency: "monthly",
    start_date: "2026-02-01",
    end_date: null,
    status: "active",
    notes: "",
  };
  const ctx = {
    accountsById: new Map(),
    categoriesById: new Map(),
    loanLinkedScheduleIds: new Set(["rec-linked-exp"]),
  };
  assert.equal(classifyRecurringCommitment(arabicRent, ctx), "housing_rent");
  assert.equal(classifyRecurringCommitment(linkedExpense, ctx), "debt_payment");
});
