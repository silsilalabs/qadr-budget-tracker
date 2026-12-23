import {
  accountCurrency,
  accountDelta,
  addDaysIso,
  balanceAsOfDate,
  hasBalanceAnchor,
  isIsoCalendarDate,
  shiftMonth,
  today,
  type Ledger,
} from "./domain.ts";
import {
  convertAmountToReporting,
  type RateLookupFn,
} from "./multiCurrency.ts";
import { accountBalanceAsOf } from "./netWorth.ts";
import { budgetLedger } from "./offBudget.ts";

export interface HomeNetWorthPoint {
  date: string;
  amount: number;
  estimated: boolean;
  unavailable: boolean;
}

/** Daily closing worth for the supplied scope; no off-budget or tracked assets.
 * Cross-scope transfers count on the visible leg only. Dates with unavailable
 * rates are partial and must be labeled as such by the caller.
 */
export function homeNetWorthSeries(
  ledger: Ledger,
  firstMonth: string | null,
  lastMonth: string,
  currency: string,
  asOf = today(),
  rateLookup?: RateLookupFn,
): HomeNetWorthPoint[] {
  const { accounts, transactions } = budgetLedger(ledger);
  if (!accounts.length) return [];
  const monthStart = `${lastMonth}-01`;
  if (!isIsoCalendarDate(monthStart) || !isIsoCalendarDate(asOf)) return [];
  const monthEnd = addDaysIso(`${shiftMonth(lastMonth, 1)}-01`, -1);
  const end = asOf < monthEnd ? asOf : monthEnd;
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const touchesBudget = (t: Ledger["transactions"][number]) =>
    byId.has(t.account_id) || (t.to_account_id && byId.has(t.to_account_id));
  let first = firstMonth ? `${firstMonth}-01` : end;
  if (firstMonth && !isIsoCalendarDate(first)) return [];
  if (!firstMonth) {
    for (const a of accounts) {
      const anchor = balanceAsOfDate(a);
      if (hasBalanceAnchor(a) && anchor < first) first = anchor;
    }
    for (const t of transactions) {
      if (t.date < first && touchesBudget(t)) first = t.date;
    }
  }
  if (first > end) return [];

  const byDay = new Map<string, typeof transactions>();
  for (const t of transactions) {
    if (t.date <= first || t.date > end || !touchesBudget(t)) continue;
    const rows = byDay.get(t.date);
    if (rows) rows.push(t);
    else byDay.set(t.date, [t]);
  }
  const balances = new Map(
    accounts.map((a) => [a.id, accountBalanceAsOf(a, transactions, first)]),
  );
  const inputs = accounts.map((a) => ({
    id: a.id,
    currency: accountCurrency(a),
  }));
  const points: HomeNetWorthPoint[] = [];
  for (let date = first; date <= end; date = addDaysIso(date, 1)) {
    for (const t of byDay.get(date) ?? []) {
      for (const id of new Set([t.account_id, t.to_account_id])) {
        if (id && byId.has(id))
          balances.set(id, balances.get(id)! + accountDelta(t, id));
      }
    }
    let amount = 0,
      estimated = false,
      unavailable = false;
    for (const a of inputs) {
      const balance = balances.get(a.id)!;
      if (!balance) continue;
      const converted = convertAmountToReporting(
        balance,
        a.currency,
        currency,
        date,
        rateLookup,
      );
      amount += converted.amount;
      estimated ||= converted.estimated;
      unavailable ||= converted.unavailable;
    }
    points.push({ date, amount, estimated, unavailable });
  }
  return points;
}

/**
 * Home shows net worth for budget accounts only. When the full net worth
 * (with off-budget accounts and tracked assets and debts) differs, this says
 * how much it is and what it adds, so the two figures never appear unexplained.
 */
export interface NetWorthGap {
  fullAmount: number;
  trackedCount: number;
  offBudgetCount: number;
}

export function netWorthGap(
  budgetAmount: number | null | undefined,
  fullAmount: number,
  trackedCount: number,
  offBudgetCount: number,
): NetWorthGap | null {
  if (budgetAmount == null || !Number.isFinite(budgetAmount) || !Number.isFinite(fullAmount)) return null;
  if (trackedCount <= 0 && offBudgetCount <= 0) return null;
  if (Math.round(fullAmount) === Math.round(budgetAmount)) return null;
  return { fullAmount, trackedCount, offBudgetCount };
}

/** "Only budget accounts count here. Net worth with 3 tracked assets and debts:" (the amount follows). */
export function netWorthGapText(gap: NetWorthGap, text: (s: string) => string = (s) => s): string {
  const parts: string[] = [];
  if (gap.trackedCount > 0)
    parts.push(text(gap.trackedCount === 1 ? "1 tracked asset or debt" : "{count} tracked assets and debts").replace("{count}", String(gap.trackedCount)));
  if (gap.offBudgetCount > 0)
    parts.push(text(gap.offBudgetCount === 1 ? "1 off-budget account" : "{count} off-budget accounts").replace("{count}", String(gap.offBudgetCount)));
  return text("Only budget accounts count here. Net worth with {parts}:")
    .replace("{parts}", parts.join(text(" and ")));
}
