import {
  accountCurrency,
  balance,
  reportingCurrency,
  today,
  type Account,
  type Ledger,
  type RecurringFrequency,
  type RecurringOccurrenceRecord,
  type RecurringSchedule,
  type Transaction,
} from "./domain.ts";
import { normalizeCurrencyCode } from "./currency.ts";
import {
  convertAmountToReporting,
  defaultRateLookup,
  type RateLookupFn,
} from "./multiCurrency.ts";
import {
  addDays,
  daysBetween,
  generateOccurrences,
} from "./recurring.ts";
import { medianOf } from "./recurringSeries.ts";

export interface ScheduleHistoryProfile {
  scheduleId: string;
  sampleCount: number;
  expectedAmount: number;
  lowAmount: number;
  highAmount: number;
  hasRange: boolean;
  medianOffsetDays: number;
  basisExplanation: string;
  currency?: string;
}

export interface ForecastItem {
  schedule: RecurringSchedule;
  scheduledDate: string;
  predictedDate: string;
  offsetDays: number;
  status: "overdue" | "due_today" | "upcoming" | "paid";
  isConfirmed: boolean;
  confirmation?: RecurringOccurrenceRecord;
  linkedTransaction?: Transaction;
  expectedAmount: number;
  lowAmount: number;
  highAmount: number;
  hasRange: boolean;
  explanation: string;
  currency?: string;
  hasEstimatedFx?: boolean;
}

export interface HorizonSummary {
  days: 30 | 60 | 90;
  fromDate: string;
  toDate: string;
  unconfirmedCount: number;
  confirmedCount: number;
  expense: { expected: number; low: number; high: number };
  income: { expected: number; low: number; high: number };
  net: { expected: number; low: number; high: number };
  estimatedFxCount?: number;
}

export interface AccountBalanceProjection {
  account: Account;
  currentBalance: number;
  currency?: string;
  horizons: Record<
    30 | 60 | 90,
    {
      scheduledDelta: number;
      projectedBalance: number;
      lowBalance: number;
      highBalance: number;
      hasRange: boolean;
      upcomingCount: number;
      hasEstimatedFx?: boolean;
    }
  >;
}

export interface IntelligentForecast {
  asOfDate: string;
  reportingCurrency?: string;
  estimatedFxCount?: number;
  profiles: Record<string, ScheduleHistoryProfile>;
  upcomingItems: ForecastItem[];
  horizons: Record<30 | 60 | 90, HorizonSummary>;
  accountProjections: AccountBalanceProjection[];
  totalsProjection: {
    currentNetBalance: number;
    horizons: Record<
      30 | 60 | 90,
      {
        projectedNetBalance: number;
        lowNetBalance: number;
        highNetBalance: number;
        hasRange: boolean;
      }
    >;
  };
  monthlyCommitment: {
    fixedExpense: number;
    variableExpense: number;
    totalExpense: number;
    totalIncome: number;
    annualizedExpense: number;
  };
}

export type ForecastHorizonDays = 30 | 60 | 90;

export interface LowBalanceWarning {
  accountId: string;
  accountName: string;
  currency: string;
  currentBalance: number;
  // True for credit cards: balances are available credit (limit + balance), not the card balance.
  availableCredit: boolean;
  threshold: number;
  lowestProjectedExpected: number;
  lowestProjectedWorst: number;
  lowestProjectedBest: number;
  firstDipDate: string;
  horizonDays: ForecastHorizonDays;
  hasVariableItems: boolean;
  hasEstimatedFx: boolean;
  hasUnavailableFx: boolean;
  /** Outgoing occurrences through the first possible dip, in account minor units. */
  causingSchedules: {
    scheduleId: string;
    name: string;
    date: string;
    amount: number;
  }[];
}

/**
 * Walk daily balances, not just horizon endpoints. Same-day payments are netted
 * because schedules have no time of day. Predicted dates drive timing; overdue
 * unconfirmed occurrences are assumed payable today. Confirmed payments are
 * already in current balances and must never be applied again.
 * Thresholds and all returned amounts use each account's native minor units.
 */
export function lowBalanceWarnings(
  accounts: readonly Pick<
    AccountBalanceProjection,
    "account" | "currentBalance"
  >[],
  items: readonly ForecastItem[],
  asOfDate: string,
  horizonDays: ForecastHorizonDays,
  threshold = 0,
  options?: {
    thresholdsByCurrency?: Readonly<Record<string, number>>;
    rateLookup?: RateLookupFn;
  },
): LowBalanceWarning[] {
  const toDate = addDays(asOfDate, horizonDays);
  const accountById = new Map(
    accounts.map(({ account }) => [account.id, account]),
  );
  const warnings: LowBalanceWarning[] = [];
  for (const { account, currentBalance } of accounts) {
    if (account.is_loan) continue;
    // Cards carry a negative balance by design, so project their available credit; without a limit there is nothing to measure.
    const creditLimit =
      account.type === "credit_card" && typeof account.credit_limit === "number" && account.credit_limit > 0
        ? Math.trunc(account.credit_limit)
        : 0;
    if (account.type === "credit_card" && !creditLimit) continue;
    const startBalance = currentBalance + creditLimit;
    const currency = accountCurrency(account);
    const buffer = options?.thresholdsByCurrency?.[currency] ?? threshold;
    const accountThreshold =
      Number.isSafeInteger(buffer) && buffer >= 0 ? buffer : 0;
    const days = new Map<
      string,
      { expected: number; worst: number; best: number }
    >();
    const outflows: LowBalanceWarning["causingSchedules"] = [];
    let hasVariableItems = false;
    let hasEstimatedFx = false;
    let hasUnavailableFx = false;
    for (const item of items) {
      const s = item.schedule;
      if (item.isConfirmed || s.status !== "active") continue;
      const outgoing = s.account_id === account.id && s.type !== "income";
      const incoming =
        (s.account_id === account.id && s.type === "income") ||
        (s.type === "transfer" && s.to_account_id === account.id);
      if (!incoming && !outgoing) continue;
      const date =
        item.predictedDate < asOfDate ? asOfDate : item.predictedDate;
      if (date > toDate) continue;
      const fromCurrency =
        item.currency ??
        s.currency ??
        accountCurrency(accountById.get(s.account_id));
      const convert = (amount: number) => {
        const result = convertAmountToReporting(
          amount,
          fromCurrency,
          currency,
          asOfDate,
          options?.rateLookup,
        );
        hasEstimatedFx ||= result.estimated;
        hasUnavailableFx ||= result.unavailable;
        return result.amount;
      };
      const expected = convert(item.expectedAmount);
      const low = convert(item.lowAmount);
      const high = convert(item.highAmount);
      hasVariableItems ||= item.hasRange || s.amount_type === "variable";
      const delta = days.get(date) ?? { expected: 0, worst: 0, best: 0 };
      // Self-transfers have no effect on a balance.
      if (incoming && outgoing) continue;
      delta.expected += incoming ? expected : -expected;
      delta.worst += incoming ? low : -high;
      delta.best += incoming ? high : -low;
      days.set(date, delta);
      if (outgoing)
        outflows.push({
          scheduleId: s.id,
          name: s.name,
          date,
          amount: expected,
        });
    }
    let expected = startBalance;
    let worst = startBalance;
    let best = startBalance;
    let lowestProjectedExpected = expected;
    let lowestProjectedWorst = worst;
    let lowestProjectedBest = best;
    let firstDipDate = startBalance < accountThreshold ? asOfDate : null;
    for (const [date, delta] of [...days].sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      expected += delta.expected;
      worst += delta.worst;
      best += delta.best;
      lowestProjectedExpected = Math.min(lowestProjectedExpected, expected);
      lowestProjectedWorst = Math.min(lowestProjectedWorst, worst);
      lowestProjectedBest = Math.min(lowestProjectedBest, best);
      if (firstDipDate === null && worst < accountThreshold)
        firstDipDate = date;
    }
    if (firstDipDate === null) continue;
    warnings.push({
      accountId: account.id,
      accountName: account.name,
      currency,
      currentBalance: startBalance,
      availableCredit: creditLimit > 0,
      threshold: accountThreshold,
      lowestProjectedExpected,
      lowestProjectedWorst,
      lowestProjectedBest,
      firstDipDate,
      horizonDays,
      hasVariableItems,
      hasEstimatedFx,
      hasUnavailableFx,
      causingSchedules:
        startBalance < accountThreshold
          ? []
          : outflows
              .filter((item) => item.date <= firstDipDate)
              .sort(
                (a, b) =>
                  a.date.localeCompare(b.date) ||
                  a.scheduleId.localeCompare(b.scheduleId),
              ),
    });
  }
  return warnings.sort(
    (a, b) =>
      a.firstDipDate.localeCompare(b.firstDipDate) ||
      a.accountId.localeCompare(b.accountId),
  );
}

export function monthlyMultiplier(frequency: RecurringFrequency): number {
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

export function analyzeScheduleHistory(
  schedule: RecurringSchedule,
  ledger: Ledger,
  precomputed?: {
    txById: Map<string, Transaction>;
    occsBySchedule: Map<string, RecurringOccurrenceRecord[]>;
  },
): ScheduleHistoryProfile {
  const txById =
    precomputed?.txById ??
    new Map(ledger.transactions.map((t) => [t.id, t]));
  const rawLinks = precomputed
    ? (precomputed.occsBySchedule.get(schedule.id) ?? [])
    : (ledger.recurring_occurrences ?? []).filter(
        (o) => o.recurring_id === schedule.id,
      );
  const links = rawLinks
    .slice()
    .sort((a, b) => a.occurrence_date.localeCompare(b.occurrence_date));

  const linkedSamples: { amount: number; offsetDays: number }[] = [];
  for (const occ of links) {
    const tx = txById.get(occ.transaction_id);
    if (!tx) continue;
    const rawOffset = daysBetween(occ.occurrence_date, tx.date);
    const clampedOffset = Math.max(-14, Math.min(21, rawOffset));
    linkedSamples.push({ amount: tx.amount, offsetDays: clampedOffset });
  }

  const recent = linkedSamples.slice(-12);
  const sampleCount = recent.length;
  const medianOffsetDays =
    sampleCount >= 2 ? Math.round(medianOf(recent.map((s) => s.offsetDays))) : 0;

  if (schedule.amount_type === "fixed") {
    return {
      scheduleId: schedule.id,
      sampleCount,
      expectedAmount: schedule.amount,
      lowAmount: schedule.amount,
      highAmount: schedule.amount,
      hasRange: false,
      medianOffsetDays,
      basisExplanation:
        sampleCount >= 2
          ? `Fixed ${schedule.frequency} schedule · ${sampleCount} recorded payments${medianOffsetDays !== 0 ? ` (typically ${medianOffsetDays > 0 ? `+${medianOffsetDays}d after` : `${Math.abs(medianOffsetDays)}d before`} due date)` : ""}`
          : `Fixed ${schedule.frequency} schedule`,
    };
  }

  // Variable schedule estimation using historical amounts
  if (sampleCount >= 2) {
    let weightedSum = 0;
    let weightTotal = 0;
    recent.forEach((s, idx) => {
      const w = idx + 1;
      weightedSum += s.amount * w;
      weightTotal += w;
    });
    const expectedAmount = Math.round(weightedSum / weightTotal);
    const amounts = recent.map((s) => s.amount);
    const minObs = Math.min(...amounts);
    const maxObs = Math.max(...amounts);
    const lowAmount = minObs === maxObs ? Math.round(expectedAmount * 0.95) : minObs;
    const highAmount = minObs === maxObs ? Math.round(expectedAmount * 1.05) : maxObs;
    return {
      scheduleId: schedule.id,
      sampleCount,
      expectedAmount,
      lowAmount,
      highAmount,
      hasRange: lowAmount !== highAmount,
      medianOffsetDays,
      basisExplanation: `Estimated from ${sampleCount} historical bills${medianOffsetDays !== 0 ? ` · typically clears ${medianOffsetDays > 0 ? `${medianOffsetDays}d after` : `${Math.abs(medianOffsetDays)}d before`} due date` : ""}`,
    };
  }

  const base = recent[0]?.amount ?? schedule.amount;
  const lowAmount = Math.max(0, Math.round(base * 0.85));
  const highAmount = Math.round(base * 1.15);
  return {
    scheduleId: schedule.id,
    sampleCount,
    expectedAmount: base,
    lowAmount,
    highAmount,
    hasRange: base > 0,
    medianOffsetDays: 0,
    basisExplanation:
      sampleCount === 1
        ? "Variable bill · ±15% range from 1 recorded payment"
        : "Variable bill · ±15% range around scheduled estimate until 2+ bills are recorded",
  };
}

/**
 * Generates historical-aware 30/60/90-day recurring forecasts and projected
 * account balances while keeping recorded transactions strictly separate.
 */
export function buildIntelligentForecast(
  ledger: Ledger,
  asOfDate: string = today(),
  options?: { reportingCurrency?: string; rateLookup?: RateLookupFn },
): IntelligentForecast {
  const repCurr = normalizeCurrencyCode(
    options?.reportingCurrency ?? reportingCurrency(ledger),
  );
  const rateLookup = options?.rateLookup ?? defaultRateLookup;
  const accountById = new Map(ledger.accounts.map((a) => [a.id, a]));
  const scheduleCurrency = (s: RecurringSchedule) =>
    normalizeCurrencyCode(
      s.currency ?? accountCurrency(accountById.get(s.account_id)),
    );

  const schedules = (ledger.recurring ?? []).filter(
    (s) => s.status === "active",
  );
  const occurrences = ledger.recurring_occurrences ?? [];
  const txById = new Map(ledger.transactions.map((t) => [t.id, t]));
  const linkByKey = new Map(
    occurrences.map((o) => [`${o.recurring_id}:${o.occurrence_date}`, o]),
  );
  const occsBySchedule = new Map<string, RecurringOccurrenceRecord[]>();
  for (const occ of occurrences) {
    const list = occsBySchedule.get(occ.recurring_id);
    if (list) list.push(occ);
    else occsBySchedule.set(occ.recurring_id, [occ]);
  }
  const precomputed = { txById, occsBySchedule };

  const profiles: Record<string, ScheduleHistoryProfile> = {};
  for (const s of schedules) {
    profiles[s.id] = {
      ...analyzeScheduleHistory(s, ledger, precomputed),
      currency: scheduleCurrency(s),
    };
  }

  const maxHorizonDate = addDays(asOfDate, 90);
  const items: ForecastItem[] = [];

  for (const schedule of schedules) {
    const profile = profiles[schedule.id];
    const schedCurr = scheduleCurrency(schedule);
    const start =
      schedule.start_date < asOfDate ? schedule.start_date : asOfDate;
    const dates = generateOccurrences(schedule, start, maxHorizonDate);

    for (const date of dates) {
      const confirmation = linkByKey.get(`${schedule.id}:${date}`);
      // Past confirmed occurrences before asOfDate belong to History, not upcoming forecast
      if (date < asOfDate && confirmation) continue;

      const linkedTransaction = confirmation
        ? txById.get(confirmation.transaction_id)
        : undefined;
      const isConfirmed = Boolean(confirmation);
      const predictedDate = isConfirmed
        ? linkedTransaction?.date ?? date
        : profile.medianOffsetDays !== 0
          ? addDays(date, profile.medianOffsetDays)
          : date;

      const status: ForecastItem["status"] = isConfirmed
        ? "paid"
        : date < asOfDate
          ? "overdue"
          : date === asOfDate
            ? "due_today"
            : "upcoming";

      const expectedAmount = isConfirmed
        ? linkedTransaction?.amount ?? schedule.amount
        : profile.expectedAmount;
      const lowAmount = isConfirmed ? expectedAmount : profile.lowAmount;
      const highAmount = isConfirmed ? expectedAmount : profile.highAmount;

      const explanation = isConfirmed
        ? `Matched to recorded transaction${linkedTransaction?.payee ? ` "${linkedTransaction.payee}"` : ""} (excluded from remaining forecast to prevent double-counting)`
        : profile.basisExplanation;

      items.push({
        schedule,
        scheduledDate: date,
        predictedDate,
        offsetDays: profile.medianOffsetDays,
        status,
        isConfirmed,
        confirmation,
        linkedTransaction,
        expectedAmount,
        lowAmount,
        highAmount,
        hasRange: !isConfirmed && profile.hasRange,
        explanation,
        currency: schedCurr,
        hasEstimatedFx: schedCurr !== repCurr,
      });
    }
  }

  items.sort(
    (a, b) =>
      a.scheduledDate.localeCompare(b.scheduledDate) ||
      a.schedule.name.localeCompare(b.schedule.name),
  );

  const convertTo = (amount: number, fromCurr: string, toCurr: string) =>
    convertAmountToReporting(amount, fromCurr, toCurr, asOfDate, rateLookup);

  const buildHorizon = (days: 30 | 60 | 90): HorizonSummary => {
    const toDate = addDays(asOfDate, days);
    const inWindow = items.filter(
      (it) => it.scheduledDate >= asOfDate && it.scheduledDate <= toDate,
    );
    const expense = { expected: 0, low: 0, high: 0 };
    const income = { expected: 0, low: 0, high: 0 };
    let unconfirmedCount = 0;
    let confirmedCount = 0;
    let estimatedFxCount = 0;

    for (const it of inWindow) {
      if (it.isConfirmed) {
        confirmedCount++;
        // Already recorded in ledger transactions & account balances — never count again!
        continue;
      }
      unconfirmedCount++;
      if (it.schedule.type === "transfer") continue;
      const itemCurr = it.currency ?? scheduleCurrency(it.schedule);
      const expConv = convertTo(it.expectedAmount, itemCurr, repCurr);
      const lowConv = convertTo(it.lowAmount, itemCurr, repCurr);
      const highConv = convertTo(it.highAmount, itemCurr, repCurr);
      if (expConv.estimated || itemCurr !== repCurr) estimatedFxCount++;
      if (it.schedule.type === "income") {
        income.expected += expConv.amount;
        income.low += lowConv.amount;
        income.high += highConv.amount;
      } else {
        expense.expected += expConv.amount;
        expense.low += lowConv.amount;
        expense.high += highConv.amount;
      }
    }

    return {
      days,
      fromDate: asOfDate,
      toDate,
      unconfirmedCount,
      confirmedCount,
      expense,
      income,
      net: {
        expected: income.expected - expense.expected,
        // Worst-case net = low income minus high expense; best-case net = high income minus low expense
        low: income.low - expense.high,
        high: income.high - expense.low,
      },
      estimatedFxCount,
    };
  };

  const horizons: Record<30 | 60 | 90, HorizonSummary> = {
    30: buildHorizon(30),
    60: buildHorizon(60),
    90: buildHorizon(90),
  };

  const accountProjections: AccountBalanceProjection[] = ledger.accounts.map(
    (account) => {
      const accCurr = accountCurrency(account);
      const currentBalance = balance(account, ledger.transactions);
      const calcForDays = (days: 30 | 60 | 90) => {
        const toDate = addDays(asOfDate, days);
        const acctItems = items.filter(
          (it) =>
            !it.isConfirmed &&
            (it.schedule.account_id === account.id ||
              (it.schedule.type === "transfer" && it.schedule.to_account_id === account.id)) &&
            it.scheduledDate >= asOfDate &&
            it.scheduledDate <= toDate,
        );
        let expectedDelta = 0;
        let lowDelta = 0;
        let highDelta = 0;
        let hasRange = false;
        let hasEstimatedFx = false;
        for (const it of acctItems) {
          if (it.hasRange) hasRange = true;
          const itemCurr = it.currency ?? scheduleCurrency(it.schedule);
          const expConv = convertTo(it.expectedAmount, itemCurr, accCurr);
          const lowConv = convertTo(it.lowAmount, itemCurr, accCurr);
          const highConv = convertTo(it.highAmount, itemCurr, accCurr);
          if (expConv.estimated) hasEstimatedFx = true;
          if (it.schedule.type === "income" || it.schedule.to_account_id === account.id) {
            expectedDelta += expConv.amount;
            lowDelta += lowConv.amount;
            highDelta += highConv.amount;
          } else {
            expectedDelta -= expConv.amount;
            lowDelta -= highConv.amount;
            highDelta -= lowConv.amount;
          }
        }
        return {
          scheduledDelta: expectedDelta,
          projectedBalance: currentBalance + expectedDelta,
          lowBalance: currentBalance + lowDelta,
          highBalance: currentBalance + highDelta,
          hasRange,
          upcomingCount: acctItems.length,
          hasEstimatedFx,
        };
      };
      return {
        account,
        currentBalance,
        currency: accCurr,
        horizons: {
          30: calcForDays(30),
          60: calcForDays(60),
          90: calcForDays(90),
        },
      };
    },
  );

  let estimatedFxCount = horizons[90].estimatedFxCount ?? 0;
  const currentNetBalance = accountProjections.reduce((s, p) => {
    const conv = convertTo(p.currentBalance, p.currency ?? accountCurrency(p.account), repCurr);
    if (conv.estimated) estimatedFxCount++;
    return s + conv.amount;
  }, 0);
  const sumNetHorizon = (days: 30 | 60 | 90) => {
    const projectedNetBalance = accountProjections.reduce(
      (s, p) =>
        s +
        convertTo(
          p.horizons[days].projectedBalance,
          p.currency ?? accountCurrency(p.account),
          repCurr,
        ).amount,
      0,
    );
    const lowNetBalance = accountProjections.reduce(
      (s, p) =>
        s +
        convertTo(
          p.horizons[days].lowBalance,
          p.currency ?? accountCurrency(p.account),
          repCurr,
        ).amount,
      0,
    );
    const highNetBalance = accountProjections.reduce(
      (s, p) =>
        s +
        convertTo(
          p.horizons[days].highBalance,
          p.currency ?? accountCurrency(p.account),
          repCurr,
        ).amount,
      0,
    );
    const hasRange = accountProjections.some((p) => p.horizons[days].hasRange);
    return { projectedNetBalance, lowNetBalance, highNetBalance, hasRange };
  };

  let fixedExpense = 0;
  let variableExpense = 0;
  let totalIncome = 0;
  for (const s of schedules) {
    // Ended schedules are history, not an ongoing commitment.
    if (s.type === "transfer" || (s.end_date && s.end_date < asOfDate)) continue;
    const profile = profiles[s.id];
    const mult = monthlyMultiplier(s.frequency);
    const schedCurr = scheduleCurrency(s);
    const converted = convertTo(profile.expectedAmount, schedCurr, repCurr);
    const monthlyAmt = Math.round(converted.amount * mult);
    if (s.type === "income") totalIncome += monthlyAmt;
    else if (s.amount_type === "fixed") fixedExpense += monthlyAmt;
    else variableExpense += monthlyAmt;
  }

  return {
    asOfDate,
    reportingCurrency: repCurr,
    estimatedFxCount,
    profiles,
    upcomingItems: items,
    horizons,
    accountProjections,
    totalsProjection: {
      currentNetBalance,
      horizons: {
        30: sumNetHorizon(30),
        60: sumNetHorizon(60),
        90: sumNetHorizon(90),
      },
    },
    monthlyCommitment: {
      fixedExpense,
      variableExpense,
      totalExpense: fixedExpense + variableExpense,
      totalIncome,
      annualizedExpense: (fixedExpense + variableExpense) * 12,
    },
  };
}

