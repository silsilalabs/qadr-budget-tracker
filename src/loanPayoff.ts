import {
  accountCurrency,
  isIsoCalendarDate,
  today,
  type Account,
  type RecurringFrequency,
  type RecurringSchedule,
} from "./domain.ts";
import { normalizeCurrencyCode } from "./currency.ts";
import { firstStepOnOrAfter, occurrenceAtStep } from "./recurring.ts";

export type LoanRateType = "interest_free" | "fixed_apr";
export type LoanPaymentFrequency =
  | "weekly"
  | "monthly"
  | "quarterly"
  | "yearly";

export type LoanPayoffStatus =
  | "estimated"
  | "paid_off"
  | "positive_balance"
  | "missing_terms"
  | "insufficient_payment"
  | "unestimable";

export interface LoanPayoffPlan {
  id: string;
  account_id: string;
  rate_type: LoanRateType;
  /** Annual percentage rate in basis points (e.g. 450 = 4.50% APR). 0 for interest_free. */
  annual_rate_bps: number | null;
  /** Optional link to an existing recurring schedule (transfer or expense). */
  recurring_schedule_id: string | null;
  /** Optional source account the user pays from when not using a linked schedule. */
  payment_source_account_id: string | null;
  /** Planned payment in integer minor units of the loan account's currency (used when no recurring schedule is linked). */
  planned_payment_amount: number | null;
  /** Payment frequency when no recurring schedule is linked. */
  payment_frequency: LoanPaymentFrequency | null;
  notes: string;
}

export type LoanPayoffPlanDraft = Omit<LoanPayoffPlan, "id">;

export interface LoanPayoffPeriodPoint {
  period: number;
  date: string;
  paymentFils: number;
  principalFils: number;
  interestFils: number;
  remainingBalanceFils: number;
}

export interface LoanPayoffEstimate {
  accountId: string;
  accountName: string;
  currency: string;
  /** Signed ledger balance in the loan account's currency (negative means owed). */
  currentBalanceFils: number;
  /** Positive remaining debt principal in minor units (0 when balance >= 0). */
  remainingDebtFils: number;
  status: LoanPayoffStatus;
  plan: LoanPayoffPlan | null;
  linkedSchedule: RecurringSchedule | null;
  paymentSourceAccount: Account | null;
  paymentAmountFils: number | null;
  frequency: LoanPaymentFrequency | null;
  annualRateBps: number | null;
  estimatedPayoffDate: string | null;
  /** YYYY-MM of the final payoff payment, or null if not estimable. */
  estimatedPayoffMonth: string | null;
  paymentsRemaining: number | null;
  totalPrincipalFils: number | null;
  totalInterestFils: number | null;
  totalPaidFils: number | null;
  nextPaymentPrincipalFils: number | null;
  nextPaymentInterestFils: number | null;
  minimumPaymentToReduceDebtFils: number | null;
  remainingAtScheduleEndFils: number | null;
  warnings: string[];
  missingTerms: string[];
  assumptions: string[];
  schedulePreview: LoanPayoffPeriodPoint[];
}

export const LOAN_PAYMENT_FREQUENCIES: readonly LoanPaymentFrequency[] = [
  "monthly",
  "weekly",
  "quarterly",
  "yearly",
];

const MAX_APR_BPS = 100_000; // 1000% APR ceiling
const MAX_PAYMENT_FILS = 100_000_000_000;
const MAX_YEARS = 50;

export function isLoanPaymentFrequency(
  value: unknown,
): value is LoanPaymentFrequency {
  return (
    value === "weekly" ||
    value === "monthly" ||
    value === "quarterly" ||
    value === "yearly"
  );
}

function periodsPerYear(frequency: LoanPaymentFrequency): number {
  switch (frequency) {
    case "weekly":
      return 52;
    case "monthly":
      return 12;
    case "quarterly":
      return 4;
    case "yearly":
      return 1;
  }
}

export function formatAprPercent(aprBps: number): string {
  const pct = aprBps / 100;
  return `${pct.toFixed(2).replace(/\.?0+$/, "")}%`;
}

export function parseAprPercentToBps(input: string): number {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error("Enter an annual interest rate (APR).");
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0 || num > 1000) {
    throw new Error("APR must be between 0% and 1000%.");
  }
  return Math.round(num * 100);
}

/**
 * Accounts the user can pay this loan from: non-loan accounts in the same currency.
 */
export function eligiblePaymentSourceAccounts(
  loanAccount: Account,
  accounts: readonly Account[],
): Account[] {
  const loanCurr = accountCurrency(loanAccount);
  return accounts.filter(
    (acc) =>
      acc.id !== loanAccount.id &&
      !acc.is_loan &&
      accountCurrency(acc) === loanCurr,
  );
}

/**
 * Recurring schedules eligible to be linked to a loan payoff plan.
 * Transfer schedules targeting this loan account are listed first, followed by
 * other same-currency expense/transfer schedules.
 */
export function eligibleRecurringSchedulesForLoan(
  loanAccount: Account,
  schedules: readonly RecurringSchedule[],
  accounts: readonly Account[],
): RecurringSchedule[] {
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const loanCurr = accountCurrency(loanAccount);
  const score = (s: RecurringSchedule): number => {
    if (s.type === "transfer" && s.to_account_id === loanAccount.id) return 0;
    if (s.type === "expense") return 1;
    if (s.type === "transfer") return 2;
    return 9;
  };
  return schedules
    .filter((s) => {
      if (s.type === "income") return false;
      if (s.account_id === loanAccount.id) return false;
      const schedCurr = normalizeCurrencyCode(
        s.currency ?? accountCurrency(accountById.get(s.account_id)),
      );
      return schedCurr === loanCurr;
    })
    .slice()
    .sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name));
}

export function validateLoanPayoffPlan(
  plan: Omit<LoanPayoffPlan, "id"> & { id?: string },
  accounts: readonly Account[],
  schedules: readonly RecurringSchedule[] = [],
): void {
  const loanAcc = accounts.find((a) => a.id === plan.account_id);
  if (!loanAcc) {
    throw new Error("Choose a valid loan account.");
  }
  if (plan.rate_type !== "interest_free" && plan.rate_type !== "fixed_apr") {
    throw new Error("Choose an interest-free or fixed-rate payoff plan.");
  }
  if (plan.rate_type === "fixed_apr") {
    if (plan.annual_rate_bps !== null) {
      if (
        !Number.isSafeInteger(plan.annual_rate_bps) ||
        plan.annual_rate_bps < 0 ||
        plan.annual_rate_bps > MAX_APR_BPS
      ) {
        throw new Error("Annual interest rate (APR) must be between 0% and 1000%.");
      }
    }
  } else if (plan.annual_rate_bps !== null && plan.annual_rate_bps !== 0) {
    throw new Error("Interest-free plans must have a 0% annual rate.");
  }
  if (plan.recurring_schedule_id) {
    const linked = schedules.find((s) => s.id === plan.recurring_schedule_id);
    if (linked && linked.type === "income") {
      throw new Error("Income schedules cannot be linked as loan payments.");
    }
  }
  if (plan.payment_source_account_id) {
    if (plan.payment_source_account_id === plan.account_id) {
      throw new Error("Payment source account must differ from the loan account.");
    }
    const source = accounts.find((a) => a.id === plan.payment_source_account_id);
    if (!source) {
      throw new Error("Choose a valid payment source account.");
    }
  }
  if (plan.planned_payment_amount !== null) {
    if (
      !Number.isSafeInteger(plan.planned_payment_amount) ||
      plan.planned_payment_amount <= 0 ||
      plan.planned_payment_amount > MAX_PAYMENT_FILS
    ) {
      throw new Error("Planned payment must be greater than zero.");
    }
  }
  if (
    plan.payment_frequency !== null &&
    !isLoanPaymentFrequency(plan.payment_frequency)
  ) {
    throw new Error("Choose weekly, monthly, quarterly, or yearly payments.");
  }
  if (plan.notes && plan.notes.length > 500) {
    throw new Error("Notes must be 500 characters or fewer.");
  }
}

/**
 * Pure, read-only loan payoff forecast for an existing loan account.
 * Never mutates balances, never posts transactions, never treats interest as
 * principal, and never infers a positive balance as money owed.
 */
export function computeLoanPayoffEstimate(input: {
  loanAccount: Account;
  currentBalanceFils: number;
  plan: LoanPayoffPlan | null;
  accounts: readonly Account[];
  schedules: readonly RecurringSchedule[];
  asOfDate?: string;
}): LoanPayoffEstimate {
  const { loanAccount, currentBalanceFils, plan, accounts, schedules } = input;
  const asOfDate =
    input.asOfDate && isIsoCalendarDate(input.asOfDate)
      ? input.asOfDate
      : today();
  const currency = accountCurrency(loanAccount);
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const scheduleById = new Map(schedules.map((s) => [s.id, s]));

  const linkedSchedule = plan?.recurring_schedule_id
    ? (scheduleById.get(plan.recurring_schedule_id) ?? null)
    : null;
  const paymentSourceAccount = linkedSchedule
    ? (accountById.get(linkedSchedule.account_id) ?? null)
    : plan?.payment_source_account_id
      ? (accountById.get(plan.payment_source_account_id) ?? null)
      : null;

  const baseResult: LoanPayoffEstimate = {
    accountId: loanAccount.id,
    accountName: loanAccount.name,
    currency,
    currentBalanceFils,
    remainingDebtFils: currentBalanceFils < 0 ? Math.abs(currentBalanceFils) : 0,
    status: "missing_terms",
    plan,
    linkedSchedule,
    paymentSourceAccount,
    paymentAmountFils: null,
    frequency: null,
    annualRateBps:
      plan?.rate_type === "interest_free" ? 0 : (plan?.annual_rate_bps ?? null),
    estimatedPayoffDate: null,
    estimatedPayoffMonth: null,
    paymentsRemaining: null,
    totalPrincipalFils: null,
    totalInterestFils: null,
    totalPaidFils: null,
    nextPaymentPrincipalFils: null,
    nextPaymentInterestFils: null,
    minimumPaymentToReduceDebtFils: null,
    remainingAtScheduleEndFils: null,
    warnings: [],
    missingTerms: [],
    assumptions: [],
    schedulePreview: [],
  };

  // Never infer a positive account balance as money owed.
  if (currentBalanceFils > 0) {
    return {
      ...baseResult,
      status: "positive_balance",
      remainingDebtFils: 0,
      warnings: [
        "This loan account has a positive balance and is not counted as debt. Payoff estimates apply only to negative balances.",
      ],
      assumptions: [
        "Forecast only — does not post transactions or alter account balances.",
      ],
    };
  }

  if (currentBalanceFils === 0) {
    return {
      ...baseResult,
      status: "paid_off",
      remainingDebtFils: 0,
      paymentsRemaining: 0,
      totalPrincipalFils: 0,
      totalInterestFils: 0,
      totalPaidFils: 0,
      assumptions: [
        "Balance is zero as of " + asOfDate + ".",
        "Forecast only — does not post transactions or alter account balances.",
      ],
    };
  }

  const remainingDebt = Math.abs(Math.trunc(currentBalanceFils));
  const warnings: string[] = [];
  const missingTerms: string[] = [];
  const assumptions: string[] = [];

  if (!plan) {
    return {
      ...baseResult,
      status: "missing_terms",
      missingTerms: [
        "Rate type (interest-free or fixed APR)",
        "Recurring payment or planned payment amount",
      ],
      assumptions: [
        "Add a payoff plan to estimate payoff month and principal vs interest.",
        "Forecast only — does not post transactions or alter account balances.",
      ],
    };
  }

  // Validate rate terms
  let aprBps: number | null = null;
  if (plan.rate_type === "interest_free") {
    aprBps = 0;
  } else {
    if (
      plan.annual_rate_bps === null ||
      !Number.isFinite(plan.annual_rate_bps) ||
      plan.annual_rate_bps < 0
    ) {
      missingTerms.push("Fixed annual interest rate (APR)");
    } else {
      aprBps = Math.trunc(plan.annual_rate_bps);
    }
  }

  // Resolve payment source, amount, frequency, and schedule constraints
  let paymentAmountFils: number | null = null;
  let frequency: LoanPaymentFrequency | null = null;
  let scheduleStartDate = asOfDate;
  let scheduleEndDate: string | null = null;
  let unestimableReason: string | null = null;

  if (plan.recurring_schedule_id) {
    if (!linkedSchedule) {
      warnings.push(
        "The linked recurring payment schedule was removed. Connect another recurring schedule or enter a planned payment.",
      );
      missingTerms.push("Active recurring payment or planned payment amount");
    } else {
      const schedCurr = normalizeCurrencyCode(
        linkedSchedule.currency ??
          accountCurrency(accountById.get(linkedSchedule.account_id)),
      );
      if (schedCurr !== currency) {
        unestimableReason = `Linked schedule currency (${schedCurr}) does not match the loan account currency (${currency}).`;
      } else if (linkedSchedule.type === "income") {
        unestimableReason =
          "Linked schedule is an income schedule rather than a payment.";
      } else if (linkedSchedule.status === "paused") {
        unestimableReason =
          "Linked recurring payment is paused. Resume it or choose another payment to estimate payoff.";
      } else if (
        linkedSchedule.end_date &&
        linkedSchedule.end_date < asOfDate
      ) {
        unestimableReason =
          "Linked recurring payment has already ended. Update its end date or connect another schedule.";
      } else if (!isLoanPaymentFrequency(linkedSchedule.frequency)) {
        unestimableReason =
          "Daily recurring schedules are not supported for loan amortization. Switch to weekly, monthly, quarterly, or yearly.";
      } else if (linkedSchedule.amount <= 0) {
        missingTerms.push("Positive payment amount on linked schedule");
      } else {
        paymentAmountFils = Math.trunc(linkedSchedule.amount);
        frequency = linkedSchedule.frequency;
        scheduleStartDate = linkedSchedule.start_date;
        scheduleEndDate = linkedSchedule.end_date;
        if (
          linkedSchedule.type === "transfer" &&
          linkedSchedule.to_account_id !== loanAccount.id
        ) {
          warnings.push(
            "Linked transfer schedule currently targets a different account.",
          );
        }
        if (linkedSchedule.amount_type === "variable") {
          warnings.push(
            "Linked schedule is variable; forecast assumes the scheduled expected amount stays constant.",
          );
        }
      }
    }
  } else {
    if (
      plan.planned_payment_amount === null ||
      !Number.isFinite(plan.planned_payment_amount) ||
      plan.planned_payment_amount <= 0
    ) {
      missingTerms.push("Recurring payment or planned payment amount");
    } else {
      paymentAmountFils = Math.trunc(plan.planned_payment_amount);
    }
    frequency = plan.payment_frequency ?? "monthly";
  }

  if (unestimableReason) {
    warnings.push(unestimableReason);
    return {
      ...baseResult,
      status: "unestimable",
      annualRateBps: aprBps,
      paymentAmountFils: linkedSchedule?.amount ?? plan.planned_payment_amount,
      frequency:
        linkedSchedule && isLoanPaymentFrequency(linkedSchedule.frequency)
          ? linkedSchedule.frequency
          : plan.payment_frequency,
      warnings,
      missingTerms,
      assumptions: [
        "Forecast only — does not post transactions or alter account balances.",
      ],
    };
  }

  if (missingTerms.length > 0 || aprBps === null || paymentAmountFils === null || !frequency) {
    return {
      ...baseResult,
      status: "missing_terms",
      annualRateBps: aprBps,
      paymentAmountFils,
      frequency,
      warnings,
      missingTerms,
      assumptions: [
        "Complete the missing terms above to calculate an estimated payoff month.",
        "Forecast only — does not post transactions or alter account balances.",
      ],
    };
  }

  // Build explicit assumptions for transparency
  const perYear = periodsPerYear(frequency);
  const periodicRate = aprBps === 0 ? 0 : aprBps / 10_000 / perYear;
  assumptions.push(
    `Based on current ledger balance as of ${asOfDate} (${currency}).`,
  );
  if (plan.rate_type === "interest_free" || aprBps === 0) {
    assumptions.push(
      `Interest-free (0% APR) — 100% of each ${frequency} payment reduces principal.`,
    );
  } else {
    assumptions.push(
      `Fixed ${formatAprPercent(aprBps)} APR compounded per ${frequency} payment period (${perYear}/year).`,
    );
    assumptions.push(
      "Interest is separated from principal in this forecast; actual lender interest must be recorded separately if charged.",
    );
  }
  if (linkedSchedule) {
    const sourceLabel = paymentSourceAccount
      ? `${paymentSourceAccount.name} → ${loanAccount.name}`
      : linkedSchedule.name;
    assumptions.push(
      `Uses linked recurring schedule "${linkedSchedule.name}" (${sourceLabel}, ${frequency}).`,
    );
  } else {
    assumptions.push(
      paymentSourceAccount
        ? `Uses planned ${frequency} payment from ${paymentSourceAccount.name} (not yet linked to a recurring schedule).`
        : `Uses planned ${frequency} payment (not linked to a recurring schedule).`,
    );
  }
  assumptions.push(
    "Forecast only — never posts transactions or rewrites account balances.",
  );

  // Determine first payment date
  const anchorStart =
    linkedSchedule && isIsoCalendarDate(scheduleStartDate)
      ? scheduleStartDate
      : asOfDate;
  const firstStep = linkedSchedule
    ? firstStepOnOrAfter(anchorStart, frequency as RecurringFrequency, asOfDate)
    : 1; // For unlinked planned payments, first payment is 1 period from asOfDate

  // Simulate amortization period-by-period
  const maxPeriods = MAX_YEARS * perYear;
  let remaining = remainingDebt;
  let totalInterest = 0;
  let totalPrincipal = 0;
  let totalPaid = 0;
  let nextPaymentPrincipal: number | null = null;
  let nextPaymentInterest: number | null = null;
  const preview: LoanPayoffPeriodPoint[] = [];
  let lastPaymentDate: string | null = null;
  let periodsRun = 0;

  for (let i = 0; i < maxPeriods && remaining > 0; i++) {
    const step = firstStep + i;
    const payDate = occurrenceAtStep(
      anchorStart,
      frequency as RecurringFrequency,
      step,
    );
    if (scheduleEndDate && payDate > scheduleEndDate) {
      warnings.push(
        `Linked schedule ends on ${scheduleEndDate} before the loan is paid off.`,
      );
      return {
        ...baseResult,
        status: "unestimable",
        annualRateBps: aprBps,
        paymentAmountFils,
        frequency,
        totalPrincipalFils: totalPrincipal,
        totalInterestFils: totalInterest,
        totalPaidFils: totalPaid,
        nextPaymentPrincipalFils: nextPaymentPrincipal,
        nextPaymentInterestFils: nextPaymentInterest,
        remainingAtScheduleEndFils: remaining,
        warnings,
        missingTerms,
        assumptions,
        schedulePreview: preview,
      };
    }

    const interest =
      periodicRate === 0 ? 0 : Math.round(remaining * periodicRate);

    // Crucial guard: payment must strictly exceed periodic interest to reduce principal!
    if (paymentAmountFils <= interest) {
      const minNeeded = interest + 1;
      warnings.push(
        "Payment does not cover periodic interest, so the loan balance will not decrease.",
      );
      return {
        ...baseResult,
        status: "insufficient_payment",
        annualRateBps: aprBps,
        paymentAmountFils,
        frequency,
        nextPaymentPrincipalFils: 0,
        nextPaymentInterestFils: interest,
        minimumPaymentToReduceDebtFils: minNeeded,
        warnings,
        missingTerms,
        assumptions,
        schedulePreview: [],
      };
    }

    const principal = Math.min(remaining, paymentAmountFils - interest);
    const actualPayment = principal + interest;
    remaining -= principal;
    totalPrincipal += principal;
    totalInterest += interest;
    totalPaid += actualPayment;
    periodsRun = i + 1;
    lastPaymentDate = payDate;

    if (i === 0) {
      nextPaymentPrincipal = principal;
      nextPaymentInterest = interest;
    }

    if (i < 12 || remaining === 0) {
      preview.push({
        period: periodsRun,
        date: payDate,
        paymentFils: actualPayment,
        principalFils: principal,
        interestFils: interest,
        remainingBalanceFils: remaining,
      });
    }
  }

  if (remaining > 0 || !lastPaymentDate) {
    warnings.push(
      `Payoff exceeds ${MAX_YEARS} years at the current payment amount, so a payoff date cannot be reliably estimated.`,
    );
    return {
      ...baseResult,
      status: "unestimable",
      annualRateBps: aprBps,
      paymentAmountFils,
      frequency,
      nextPaymentPrincipalFils: nextPaymentPrincipal,
      nextPaymentInterestFils: nextPaymentInterest,
      warnings,
      missingTerms,
      assumptions,
      schedulePreview: preview,
    };
  }

  return {
    ...baseResult,
    status: "estimated",
    annualRateBps: aprBps,
    paymentAmountFils,
    frequency,
    estimatedPayoffDate: lastPaymentDate,
    estimatedPayoffMonth: lastPaymentDate.slice(0, 7),
    paymentsRemaining: periodsRun,
    totalPrincipalFils: totalPrincipal,
    totalInterestFils: totalInterest,
    totalPaidFils: totalPaid,
    nextPaymentPrincipalFils: nextPaymentPrincipal,
    nextPaymentInterestFils: nextPaymentInterest,
    warnings,
    missingTerms,
    assumptions,
    schedulePreview: preview,
  };
}
