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
