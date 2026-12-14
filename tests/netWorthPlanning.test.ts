import assert from "node:assert/strict";
import test from "node:test";
import type { Account, Ledger, Transaction } from "../src/domain.ts";
import { budgetLedger } from "../src/offBudget.ts";
import {
  buildNetWorthSeries,
  computeNetWorthBreakdown,
  computeNetWorthSummary,
  validateNetWorthItem,
  validateNetWorthItemLink,
  type NetWorthAccountInclusion,
  type NetWorthItem,
  type NetWorthSnapshot,
} from "../src/netWorth.ts";
import {
  loanPayoffPlanPayload,
  normalizeLoanPayoffPlan,
  normalizeNetWorthAccountInclusion,
} from "../src/netWorthPlanningStore.ts";

const savings: Account = {
  id: "acc-sav",
  name: "Emergency Savings",
  type: "savings",
  opening_balance: 2_500_000, // 25,000.00 AED
  opening_date: "2026-01-01",
  color: "#1d5b48",
};

const brokerage: Account = {
  id: "acc-brok",
  name: "Tracking Brokerage",
  type: "other",
  opening_balance: 4_000_000, // 40,000.00 AED
  opening_date: "2026-01-01",
  color: "#2b6cb0",
  off_budget: true,
};

const trackingLoan: Account = {
  id: "acc-tloan",
  name: "Tracking Auto Loan",
  type: "other",
  opening_balance: -3_000_000, // -30,000.00 AED
  opening_date: "2026-01-01",
  color: "#b3543b",
  off_budget: true,
  is_loan: true,
};

const positiveLoan: Account = {
  id: "acc-ploan",
  name: "Overpaid Loan",
  type: "current",
  opening_balance: 50_000, // +500.00 AED
  opening_date: "2026-01-01",
  color: "#619a92",
  is_loan: true,
};

const card: Account = {
  id: "acc-card",
  name: "Credit Card",
  type: "credit_card",
  opening_balance: -120_000,
  opening_date: "2026-01-01",
  color: "#696198",
};

const txns: Transaction[] = [
  {
    id: "tx-sav-1",
    type: "income",
    amount: 500_000,
    account_id: "acc-sav",
    to_account_id: null,
    category_id: null,
    date: "2026-02-15",
    payee: "Profit distribution",
    notes: "",
  },
];

test("savings account counts once as an account-backed asset with clear source and last activity date", () => {
  const breakdown = computeNetWorthBreakdown(
    [savings, card],
    txns,
    [],
    "2026-02-28",
  );
  assert.equal(breakdown.summary.cashAssets, 3_000_000);
  assert.equal(breakdown.summary.totalAssets, 3_000_000);
  assert.equal(breakdown.summary.totalLiabilities, 120_000);
  assert.equal(breakdown.summary.netWorth, 2_880_000);
  assert.equal(breakdown.assets.length, 1);
  assert.equal(breakdown.assets[0].accountId, "acc-sav");
  assert.equal(breakdown.assets[0].sourceLabel, "Savings account balance");
  assert.equal(breakdown.assets[0].asOfDate, "2026-02-15");
});

test("off-budget tracking accounts stay excluded by default and opt-in keeps them off budget (not spending money)", () => {
  const ledger: Ledger = {
    accounts: [savings, brokerage, trackingLoan],
    categories: [],
    transactions: txns,
  };

  // Default: off-budget accounts excluded from both budget stats AND Net Worth
  const defaultBreakdown = computeNetWorthBreakdown(
    ledger.accounts,
    ledger.transactions,
    [],
    "2026-02-28",
  );
  assert.equal(defaultBreakdown.summary.cashAssets, 3_000_000);
  assert.equal(defaultBreakdown.summary.totalLiabilities, 0);
  assert.equal(defaultBreakdown.excludedAccounts.length, 2);
  assert.ok(
    defaultBreakdown.excludedAccounts.every(
      (e) => e.reason === "off_budget_tracking" && e.canIncludeInNetWorth,
    ),
  );

  // Explicit opt-in includes tracking investment + tracking loan in Net Worth
  const inclusions: NetWorthAccountInclusion[] = [
    { account_id: "acc-brok", include_in_net_worth: true },
    { account_id: "acc-tloan", include_in_net_worth: true },
  ];
  const optedIn = computeNetWorthBreakdown(
    ledger.accounts,
    ledger.transactions,
    [],
    "2026-02-28",
    { inclusions },
  );
  assert.equal(optedIn.summary.cashAssets, 7_000_000);
  assert.equal(optedIn.summary.loanAccountLiabilities, 3_000_000);
  assert.equal(optedIn.summary.totalLiabilities, 3_000_000);
  assert.equal(optedIn.summary.netWorth, 4_000_000);
  assert.equal(optedIn.excludedAccounts.length, 0);
  assert.deepEqual(optedIn.includedTrackingAccountIds.sort(), [
    "acc-brok",
    "acc-tloan",
  ]);

  // Crucial invariant: budgetLedger still excludes off-budget accounts (never turned into spending money)
  const budgetOnly = budgetLedger(ledger);
  assert.deepEqual(
    budgetOnly.accounts.map((a) => a.id),
    ["acc-sav"],
  );
});

test("separately valued investment linked to an account prevents double-counting and updates with valuations", () => {
  const linkedEtf: NetWorthItem = {
    id: "nw-etf",
    name: "Global ETFs",
    kind: "asset",
    category: "investment",
    current_value: 4_850_000, // market value higher than 40,000 cost basis in brokerage account
    as_of_date: "2026-02-25",
    notes: "Brokerage statement",
    color: "#1d5b48",
    linked_account_id: "acc-brok",
  };
  const inclusions: NetWorthAccountInclusion[] = [
    { account_id: "acc-brok", include_in_net_worth: true },
  ];

  // Even when acc-brok is opted in (or on-budget), linkedEtf supersedes acc-brok so it counts ONCE!
  const breakdown = computeNetWorthBreakdown(
    [savings, brokerage],
    txns,
    [linkedEtf],
    "2026-02-28",
    { inclusions },
  );
  assert.equal(breakdown.summary.cashAssets, 3_000_000); // only savings
  assert.equal(breakdown.summary.trackedAssets, 4_850_000); // market valuation
  assert.equal(breakdown.summary.totalAssets, 7_850_000); // NOT 7,850,000 + 4,000,000!
  assert.equal(breakdown.supersededAccountIds.length, 1);
  assert.equal(breakdown.supersededAccountIds[0], "acc-brok");
  assert.equal(breakdown.excludedAccounts[0].reason, "superseded_by_item");
  assert.equal(breakdown.excludedAccounts[0].canIncludeInNetWorth, false);

  // Valuation history reflects updates in monthly series without double-counting the linked account
  const snapshots: NetWorthSnapshot[] = [
    { id: "s1", item_id: "nw-etf", value: 4_200_000, date: "2026-01-31", notes: "Jan" },
    { id: "s2", item_id: "nw-etf", value: 4_850_000, date: "2026-02-25", notes: "Feb" },
  ];
  const series = buildNetWorthSeries(
    [savings, brokerage],
    txns,
    [linkedEtf],
    snapshots,
    2,
    "2026-02-28",
    { inclusions },
  );
  assert.equal(series[0].cashAssets, 2_500_000);
  assert.equal(series[0].trackedAssets, 4_200_000);
  assert.equal(series[0].netWorth, 6_700_000);
  assert.equal(series[1].cashAssets, 3_000_000);
  assert.equal(series[1].trackedAssets, 4_850_000);
  assert.equal(series[1].netWorth, 7_850_000);

  // Duplicate link to the same account is rejected
  assert.throws(
    () =>
      validateNetWorthItemLink(
        { linked_account_id: "acc-brok" },
        [linkedEtf],
        [savings, brokerage],
      ),
    /already linked/i,
  );
  // Editing the same item keeps its own link valid
  validateNetWorthItemLink(
    { id: "nw-etf", linked_account_id: "acc-brok" },
    [linkedEtf],
    [savings, brokerage],
  );
  validateNetWorthItem(linkedEtf);
});

test("positive loan account balance is never inferred as money owed", () => {
  const breakdown = computeNetWorthBreakdown(
    [positiveLoan],
    [],
    [],
    "2026-02-28",
  );
  assert.equal(breakdown.summary.totalLiabilities, 0);
  assert.equal(breakdown.summary.loanAccountLiabilities, 0);
  assert.equal(breakdown.summary.totalAssets, 50_000);
  assert.equal(breakdown.assets.length, 1);
  assert.equal(breakdown.assets[0].positiveLoanNote, true);
  assert.equal(breakdown.liabilities.length, 0);

  // Summary matches breakdown
  const summary = computeNetWorthSummary([positiveLoan], [], [], "2026-02-28");
  assert.deepEqual(summary, breakdown.summary);
});

test("netWorthPlanningStore normalizes inclusions and loan payoff plans safely", () => {
  const inc = normalizeNetWorthAccountInclusion({
    id: "inc-1",
    account_id: "acc-brok",
    include_in_net_worth: true,
  });
  assert.deepEqual(inc, {
    id: "inc-1",
    account_id: "acc-brok",
    include_in_net_worth: true,
  });

  const plan = normalizeLoanPayoffPlan({
    id: "lp-1",
    account_id: "acc-tloan",
    rate_type: "fixed_apr",
    annual_rate_bps: 450,
    recurring_schedule_id: "rec-1",
    payment_source_account_id: "acc-sav",
    planned_payment_amount: null,
    payment_frequency: null,
    notes: "Auto finance",
  });
  assert.equal(plan.rate_type, "fixed_apr");
  assert.equal(plan.annual_rate_bps, 450);
  assert.equal(plan.recurring_schedule_id, "rec-1");

  const payload = loanPayoffPlanPayload(
    {
      account_id: "acc-tloan",
      rate_type: "interest_free",
      annual_rate_bps: 999,
      recurring_schedule_id: null,
      payment_source_account_id: "acc-sav",
      planned_payment_amount: 150_000,
      payment_frequency: "monthly",
      notes: " 0% plan ",
    },
    "user-1",
  );
  assert.equal(payload.annual_rate_bps, 0);
  assert.equal(payload.notes, "0% plan");
});
