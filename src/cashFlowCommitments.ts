import {
  accountCurrency,
  reportingCurrency,
  today,
  type Account,
  type Category,
  type Ledger,
  type RecurringFrequency,
  type RecurringSchedule,
} from "./domain.ts";
import { normalizeCurrencyCode } from "./currency.ts";
import {
  convertAmountToReporting,
  defaultRateLookup,
  type RateLookupFn,
} from "./multiCurrency.ts";
import type { LoanPayoffPlan } from "./loanPayoff.ts";
import { addDays } from "./recurring.ts";
import type { IntelligentForecast } from "./recurringForecast.ts";

export type CommitmentBucket =
  | "housing_rent"
  | "debt_payment"
  | "other_expense"
  | "income"
  | "other_transfer";

export interface CommitmentScheduleItem {
  schedule: RecurringSchedule;
  bucket: CommitmentBucket;
  monthlyReportingFils: number;
  expectedAmount: number;
  currency: string;
  accountName: string;
  targetAccountName?: string;
  nextScheduledDate: string | null;
}

export interface CashFlowCommitmentsSummary {
  reportingCurrency: string;
  housingRent: {
    monthlyFils: number;
    horizons: Record<30 | 60 | 90, number>;
    schedules: CommitmentScheduleItem[];
  };
  debtPayments: {
    monthlyFils: number;
    horizons: Record<30 | 60 | 90, number>;
    schedules: CommitmentScheduleItem[];
  };
  otherExpenses: {
    monthlyFils: number;
    horizons: Record<30 | 60 | 90, number>;
  };
  scheduleBuckets: Record<string, CommitmentBucket>;
}

const DEBT_PATTERN =
  /\b(loan|emi|mortgage|install?ment|car finance|auto finance|personal finance|debt repayment|credit card payment)\b|قرض|قسط|تمويل|سداد/i;

const RENT_NAME_PATTERN =
  /\b(rent|landlord|ejari|lease|tenancy|apartment rent|villa rent|house rent|flat rent)\b|إيجار|ايجار|مؤجر/i;

const RENT_CATEGORY_PATTERN =
  /\b(rent|housing|lease|ejari)\b|إيجار|ايجار|السكن|سكن/i;

const UTILITY_EXCLUSION_PATTERN =
  /\b(dewa|sewa|fewa|addc|aadc|electricity|water|internet|fibre|fiber|telecom|du|etisalat|chiller|cooling|gas)\b/i;

function monthlyMultiplier(frequency: RecurringFrequency): number {
  switch (frequency) {
    case "daily":
      return 30.4375;
    case "weekly":
      return 52 / 12;
    case "monthly":
      return 1;
    case "quarterly":
      return 1 / 3;
    case "yearly":
      return 1 / 12;
  }
}

/**
 * Classifies an existing recurring schedule into housing (rent), debt payment,
 * other expense, income, or other transfer — reusing existing recurring records
 * without creating duplicate rent schedules or turning future rent into a loan.
 */
export function classifyRecurringCommitment(
  schedule: RecurringSchedule,
  context: {
    accountsById: ReadonlyMap<string, Account>;
    categoriesById: ReadonlyMap<string, Category>;
    loanLinkedScheduleIds: ReadonlySet<string>;
  },
): CommitmentBucket {
  if (schedule.type === "income") return "income";

  // Any schedule explicitly connected to a loan payoff plan is a debt payment.
  if (context.loanLinkedScheduleIds.has(schedule.id)) {
    return "debt_payment";
  }

  if (schedule.type === "transfer") {
    const target = schedule.to_account_id
      ? context.accountsById.get(schedule.to_account_id)
      : undefined;
    if (target?.is_loan || target?.type === "credit_card") {
      return "debt_payment";
    }
    return "other_transfer";
  }

  // Expense schedules: distinguish debt payments, housing rent, and other bills.
  const categoryName = schedule.category_id
    ? (context.categoriesById.get(schedule.category_id)?.name ?? "")
    : "";
  const nameAndCat = `${schedule.name} ${categoryName}`.trim();

  if (DEBT_PATTERN.test(nameAndCat)) {
    return "debt_payment";
  }

  if (
    !UTILITY_EXCLUSION_PATTERN.test(schedule.name) &&
    (RENT_NAME_PATTERN.test(schedule.name) ||
      RENT_CATEGORY_PATTERN.test(categoryName) ||
      RENT_NAME_PATTERN.test(schedule.notes))
  ) {
    return "housing_rent";
  }

  return "other_expense";
}

/**
 * Builds a forward cash flow commitment breakdown separating housing (rent)
 * from debt payments and other recurring expenses. Paid rent stays an expense;
 * future scheduled rent lives here in cash flow and never alters Net Worth.
 */
export function buildCashFlowCommitments(
  ledger: Ledger,
  forecast: IntelligentForecast,
  asOfDate: string = today(),
  options?: {
    reportingCurrency?: string;
    rateLookup?: RateLookupFn;
    loanPlans?: readonly LoanPayoffPlan[];
  },
): CashFlowCommitmentsSummary {
  const repCurr = normalizeCurrencyCode(
    options?.reportingCurrency ??
      forecast.reportingCurrency ??
      reportingCurrency(ledger),
  );
  const rateLookup = options?.rateLookup ?? defaultRateLookup;
  const accountsById = new Map(ledger.accounts.map((a) => [a.id, a]));
  const categoriesById = new Map(ledger.categories.map((c) => [c.id, c]));
  const plans = options?.loanPlans ?? ledger.loan_payoff_plans ?? [];
  const loanLinkedScheduleIds = new Set(
    plans
      .map((p) => p.recurring_schedule_id)
      .filter((id): id is string => Boolean(id)),
  );

  const scheduleBuckets: Record<string, CommitmentBucket> = {};
  const activeSchedules = (ledger.recurring ?? []).filter(
    (s) => s.status === "active",
  );

  const schedCurrOf = (s: RecurringSchedule) =>
    normalizeCurrencyCode(
      s.currency ?? accountCurrency(accountsById.get(s.account_id)),
    );

  for (const s of ledger.recurring ?? []) {
    scheduleBuckets[s.id] = classifyRecurringCommitment(s, {
      accountsById,
      categoriesById,
      loanLinkedScheduleIds,
    });
  }

  const nextDateBySchedule = new Map<string, string>();
  for (const item of forecast.upcomingItems) {
    if (item.isConfirmed || item.scheduledDate < asOfDate) continue;
    if (!nextDateBySchedule.has(item.schedule.id)) {
      nextDateBySchedule.set(item.schedule.id, item.scheduledDate);
    }
  }

  let housingMonthly = 0;
  let debtMonthly = 0;
  let otherMonthly = 0;
  const housingSchedules: CommitmentScheduleItem[] = [];
  const debtSchedules: CommitmentScheduleItem[] = [];

  for (const s of activeSchedules) {
    if (s.end_date && s.end_date < asOfDate) continue;
    const bucket = scheduleBuckets[s.id];
    const profile = forecast.profiles[s.id];
    const expectedAmount = profile?.expectedAmount ?? s.amount;
    const schedCurr = schedCurrOf(s);
    const converted = convertAmountToReporting(
      expectedAmount,
      schedCurr,
      repCurr,
      asOfDate,
      rateLookup,
    );
    const monthlyFils = Math.round(converted.amount * monthlyMultiplier(s.frequency));
    const entry: CommitmentScheduleItem = {
      schedule: s,
      bucket,
      monthlyReportingFils: monthlyFils,
      expectedAmount,
      currency: schedCurr,
      accountName: accountsById.get(s.account_id)?.name ?? "Account",
      targetAccountName: s.to_account_id
        ? accountsById.get(s.to_account_id)?.name
        : undefined,
      nextScheduledDate: nextDateBySchedule.get(s.id) ?? null,
    };

    if (bucket === "housing_rent") {
      housingMonthly += monthlyFils;
      housingSchedules.push(entry);
    } else if (bucket === "debt_payment") {
      debtMonthly += monthlyFils;
      debtSchedules.push(entry);
    } else if (bucket === "other_expense") {
      otherMonthly += monthlyFils;
    }
  }

  const calcHorizon = (days: 30 | 60 | 90) => {
    const toDate = addDays(asOfDate, days);
    let housing = 0;
    let debt = 0;
    let other = 0;
    for (const item of forecast.upcomingItems) {
      if (
        item.isConfirmed ||
        item.scheduledDate < asOfDate ||
        item.scheduledDate > toDate
      ) {
        continue;
      }
      const bucket = scheduleBuckets[item.schedule.id];
      if (bucket === "income" || bucket === "other_transfer") continue;
      const itemCurr = item.currency ?? schedCurrOf(item.schedule);
      const amt = convertAmountToReporting(
        item.expectedAmount,
        itemCurr,
        repCurr,
        asOfDate,
        rateLookup,
      ).amount;
      if (bucket === "housing_rent") housing += amt;
      else if (bucket === "debt_payment") debt += amt;
      else if (bucket === "other_expense") other += amt;
    }
    return { housing, debt, other };
  };

  const h30 = calcHorizon(30);
  const h60 = calcHorizon(60);
  const h90 = calcHorizon(90);

  return {
    reportingCurrency: repCurr,
    housingRent: {
      monthlyFils: housingMonthly,
      horizons: { 30: h30.housing, 60: h60.housing, 90: h90.housing },
      schedules: housingSchedules,
    },
    debtPayments: {
      monthlyFils: debtMonthly,
      horizons: { 30: h30.debt, 60: h60.debt, 90: h90.debt },
      schedules: debtSchedules,
    },
    otherExpenses: {
      monthlyFils: otherMonthly,
      horizons: { 30: h30.other, 60: h60.other, 90: h90.other },
    },
    scheduleBuckets,
  };
}
