import assert from "node:assert/strict";
import test from "node:test";
import type { Account, RecurringSchedule } from "../src/domain.ts";
import {
  computeLoanPayoffEstimate,
  eligiblePaymentSourceAccounts,
  eligibleRecurringSchedulesForLoan,
  parseAprPercentToBps,
  validateLoanPayoffPlan,
  type LoanPayoffPlan,
} from "../src/loanPayoff.ts";

const checking: Account = {
  id: "acc-chk",
  name: "Everyday account",
  type: "current",
  opening_balance: 1_500_000,
  opening_date: "2026-01-01",
  currency: "AED",
  color: "#1d5b48",
};

const usdSavings: Account = {
  id: "acc-usd",
  name: "USD Savings",
  type: "savings",
  opening_balance: 500_000,
  opening_date: "2026-01-01",
  currency: "USD",
  color: "#2b6cb0",
};

const loanAccount: Account = {
  id: "acc-loan",
  name: "Auto Finance Loan",
  type: "other",
  opening_balance: -1_200_000, // -12,000.00 AED owed
  opening_date: "2026-01-01",
  currency: "AED",
  color: "#b3543b",
  is_loan: true,
};

const transferSchedule: RecurringSchedule = {
  id: "rec-loan",
  name: "Auto Loan Transfer",
  type: "transfer",
  amount: 200_000, // 2,000.00 AED/mo
  currency: "AED",
  amount_type: "fixed",
  account_id: "acc-chk",
  to_account_id: "acc-loan",
  category_id: null,
  frequency: "monthly",
  start_date: "2026-03-01",
  end_date: null,
  status: "active",
  notes: "",
};

test("interest-free payoff plan calculates exact payments, payoff month, and 0 interest without mutating inputs", () => {
  const plan: LoanPayoffPlan = {
    id: "lp-1",
    account_id: "acc-loan",
    rate_type: "interest_free",
    annual_rate_bps: 0,
    recurring_schedule_id: "rec-loan",
    payment_source_account_id: "acc-chk",
    planned_payment_amount: null,
    payment_frequency: null,
    notes: "",
  };
  const beforeAccount = structuredClone(loanAccount);
  const est = computeLoanPayoffEstimate({
    loanAccount,
    currentBalanceFils: -1_250_000, // 12,500 AED -> 6 payments of 2,000 + 1 final payment of 500
    plan,
    accounts: [checking, loanAccount],
    schedules: [transferSchedule],
    asOfDate: "2026-02-20",
  });

  assert.equal(est.status, "estimated");
  assert.equal(est.paymentsRemaining, 7);
  assert.equal(est.estimatedPayoffMonth, "2026-09");
  assert.equal(est.totalPrincipalFils, 1_250_000);
  assert.equal(est.totalInterestFils, 0);
  assert.equal(est.totalPaidFils, 1_250_000);
  assert.equal(est.nextPaymentPrincipalFils, 200_000);
  assert.equal(est.nextPaymentInterestFils, 0);
  assert.equal(est.schedulePreview[est.schedulePreview.length - 1].paymentFils, 50_000);
  assert.equal(est.schedulePreview[est.schedulePreview.length - 1].remainingBalanceFils, 0);
  assert.deepEqual(loanAccount, beforeAccount);
});

test("fixed-rate payoff plan separates principal vs interest and never treats interest as principal", () => {
  const plan: LoanPayoffPlan = {
    id: "lp-2",
    account_id: "acc-loan",
    rate_type: "fixed_apr",
    annual_rate_bps: 600, // 6.00% APR => 0.50%/month
    recurring_schedule_id: "rec-loan",
    payment_source_account_id: "acc-chk",
    planned_payment_amount: null,
    payment_frequency: null,
    notes: "",
  };
  const est = computeLoanPayoffEstimate({
    loanAccount,
    currentBalanceFils: -1_200_000, // 12,000 AED
    plan,
    accounts: [checking, loanAccount],
    schedules: [transferSchedule],
    asOfDate: "2026-02-20",
  });

  assert.equal(est.status, "estimated");
  // Month 1 interest = round(1_200_000 * 0.005) = 6,000 fils (60 AED)
  // Month 1 principal = 200,000 - 6,000 = 194,000 fils (NOT 200,000!)
  assert.equal(est.nextPaymentInterestFils, 6_000);
  assert.equal(est.nextPaymentPrincipalFils, 194_000);
  assert.equal(est.totalPrincipalFils, 1_200_000);
  assert.ok((est.totalInterestFils ?? 0) > 0);
  assert.equal(
    est.totalPaidFils,
    (est.totalPrincipalFils ?? 0) + (est.totalInterestFils ?? 0),
  );
  // 12,000 at 6% APR with 2,000/mo takes 7 payments (6 is not enough once interest is separated)
  assert.equal(est.paymentsRemaining, 7);
  assert.equal(est.estimatedPayoffMonth, "2026-09");
});

test("insufficient payment that cannot cover periodic interest is flagged clearly with no payoff date", () => {
  const tinySchedule: RecurringSchedule = {
    ...transferSchedule,
    id: "rec-tiny",
    amount: 5_000, // 50 AED/mo, while 12% APR on 12,000 AED is 120 AED/mo interest!
  };
  const plan: LoanPayoffPlan = {
    id: "lp-3",
    account_id: "acc-loan",
    rate_type: "fixed_apr",
    annual_rate_bps: 1200, // 12% APR -> 1%/mo = 12,000 fils/mo interest
    recurring_schedule_id: "rec-tiny",
    payment_source_account_id: "acc-chk",
    planned_payment_amount: null,
    payment_frequency: null,
    notes: "",
  };
  const est = computeLoanPayoffEstimate({
    loanAccount,
    currentBalanceFils: -1_200_000,
    plan,
    accounts: [checking, loanAccount],
    schedules: [tinySchedule],
    asOfDate: "2026-02-20",
  });

  assert.equal(est.status, "insufficient_payment");
  assert.equal(est.estimatedPayoffDate, null);
  assert.equal(est.estimatedPayoffMonth, null);
  assert.equal(est.paymentsRemaining, null);
  assert.equal(est.nextPaymentInterestFils, 12_000);
  assert.equal(est.minimumPaymentToReduceDebtFils, 12_001);
  assert.ok(est.warnings.some((w) => /not cover periodic interest/i.test(w)));
});

test("positive loan balance is never inferred as debt and zero balance reports paid off", () => {
  const pos = computeLoanPayoffEstimate({
    loanAccount,
    currentBalanceFils: 25_000,
    plan: null,
    accounts: [checking, loanAccount],
    schedules: [transferSchedule],
    asOfDate: "2026-02-20",
  });
  assert.equal(pos.status, "positive_balance");
  assert.equal(pos.remainingDebtFils, 0);
  assert.equal(pos.estimatedPayoffMonth, null);
  assert.ok(pos.warnings.some((w) => /positive balance/i.test(w)));

  const zero = computeLoanPayoffEstimate({
    loanAccount,
    currentBalanceFils: 0,
    plan: null,
    accounts: [checking, loanAccount],
    schedules: [transferSchedule],
    asOfDate: "2026-02-20",
  });
  assert.equal(zero.status, "paid_off");
  assert.equal(zero.paymentsRemaining, 0);
});

test("editing, pausing, ending, or deleting a linked schedule updates or flags the payoff estimate", () => {
  const plan: LoanPayoffPlan = {
    id: "lp-4",
    account_id: "acc-loan",
    rate_type: "interest_free",
    annual_rate_bps: 0,
    recurring_schedule_id: "rec-loan",
    payment_source_account_id: "acc-chk",
    planned_payment_amount: null,
    payment_frequency: null,
    notes: "",
  };

  // Edited schedule: higher payment finishes sooner
  const faster = computeLoanPayoffEstimate({
    loanAccount,
    currentBalanceFils: -1_200_000,
    plan,
    accounts: [checking, loanAccount],
    schedules: [{ ...transferSchedule, amount: 400_000 }],
    asOfDate: "2026-02-20",
  });
  assert.equal(faster.status, "estimated");
  assert.equal(faster.paymentsRemaining, 3);
  assert.equal(faster.estimatedPayoffMonth, "2026-05");

  // Paused schedule -> unestimable
  const paused = computeLoanPayoffEstimate({
    loanAccount,
    currentBalanceFils: -1_200_000,
    plan,
    accounts: [checking, loanAccount],
    schedules: [{ ...transferSchedule, status: "paused" }],
    asOfDate: "2026-02-20",
  });
  assert.equal(paused.status, "unestimable");
  assert.ok(paused.warnings.some((w) => /paused/i.test(w)));

  // Schedule ending before payoff -> unestimable with remaining balance
  const endsEarly = computeLoanPayoffEstimate({
    loanAccount,
    currentBalanceFils: -1_200_000,
    plan,
    accounts: [checking, loanAccount],
    schedules: [{ ...transferSchedule, end_date: "2026-05-15" }],
    asOfDate: "2026-02-20",
  });
  assert.equal(endsEarly.status, "unestimable");
  assert.equal(endsEarly.remainingAtScheduleEndFils, 600_000);

  // Deleted schedule -> missing_terms with removed warning
  const deleted = computeLoanPayoffEstimate({
    loanAccount,
    currentBalanceFils: -1_200_000,
    plan,
    accounts: [checking, loanAccount],
    schedules: [],
    asOfDate: "2026-02-20",
  });
  assert.equal(deleted.status, "missing_terms");
  assert.ok(deleted.warnings.some((w) => /removed/i.test(w)));
});

test("missing terms, eligible accounts/schedules, and validation helpers work accurately", () => {
  const missingApr = computeLoanPayoffEstimate({
    loanAccount,
    currentBalanceFils: -1_200_000,
    plan: {
      id: "lp-5",
      account_id: "acc-loan",
      rate_type: "fixed_apr",
      annual_rate_bps: null,
      recurring_schedule_id: "rec-loan",
      payment_source_account_id: "acc-chk",
      planned_payment_amount: null,
      payment_frequency: null,
      notes: "",
    },
    accounts: [checking, loanAccount],
    schedules: [transferSchedule],
    asOfDate: "2026-02-20",
  });
  assert.equal(missingApr.status, "missing_terms");
  assert.ok(missingApr.missingTerms.some((m) => /APR/i.test(m)));

  assert.deepEqual(
    eligiblePaymentSourceAccounts(loanAccount, [checking, usdSavings, loanAccount]).map(
      (a) => a.id,
    ),
    ["acc-chk"],
  );
  assert.deepEqual(
    eligibleRecurringSchedulesForLoan(
      loanAccount,
      [transferSchedule],
      [checking, usdSavings, loanAccount],
    ).map((s) => s.id),
    ["rec-loan"],
  );
  assert.equal(parseAprPercentToBps("4.25"), 425);
  assert.throws(() => parseAprPercentToBps("-1"));

  assert.throws(() =>
    validateLoanPayoffPlan(
      {
        account_id: "acc-loan",
        rate_type: "interest_free",
        annual_rate_bps: 300,
        recurring_schedule_id: null,
        payment_source_account_id: null,
        planned_payment_amount: 100_000,
        payment_frequency: "monthly",
        notes: "",
      },
      [checking, loanAccount],
    ),
  );
});
