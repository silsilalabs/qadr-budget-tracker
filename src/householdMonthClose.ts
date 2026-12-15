import { budgetCovers, budgetStatus, type BudgetStatus } from "./budgets.ts";
import type {
  Budget,
  Household,
  HouseholdExpense,
  HouseholdSettlement,
} from "./domain.ts";
import { formatCurrencyInput, mainCurrency as appMainCurrency } from "./currency.ts";
import { toCsvRow } from "./export.ts";
import { reimburseBalances, splitDebts } from "./sharedExpenses.ts";

/** Money moving between two parties; `from: null` is the household itself. */
export interface CloseBalance {
  from: string | null;
  to: string;
  currency: string;
  amount: number;
}

export interface CloseBudgetRow {
  categoryId: string;
  currency: string;
  budget: number;
  actual: number;
  status: BudgetStatus;
}

export interface HouseholdMonthClose {
  month: string;
  mode: "reimburse" | "split";
  /** Open shared expenses dated in the month, oldest first. */
  expenses: HouseholdExpense[];
  spent: { currency: string; amount: number }[];
  byPayer: { userId: string | null; currency: string; amount: number; count: number }[];
  /** Settle-ups dated in the month, oldest first. */
  settlements: HouseholdSettlement[];
  /** Who still owes whom at the end of the month. */
  outstanding: CloseBalance[];
  budgets: CloseBudgetRow[];
  settled: boolean;
}

/** First day of the month after `month` (YYYY-MM), as YYYY-MM-DD. */
function nextMonthStart(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
}

const add = <K extends string>(map: Map<K, number>, key: K, v: number) =>
  map.set(key, (map.get(key) ?? 0) + v);

/**
 * One household's month: what was spent and by whom, settle-ups recorded in
 * the month, balances still open at month end, and shared-budget progress.
 * Budget amounts carry no currency of their own, so they are compared only
 * with expenses in the household's main currency.
 */
export function householdMonthClose(input: {
  household: Household;
  month: string;
  memberIds: readonly string[];
  expenses: readonly HouseholdExpense[];
  settlements: readonly HouseholdSettlement[];
  budgets: readonly Budget[];
}): HouseholdMonthClose {
  const { household, month, memberIds } = input;
  const end = nextMonthStart(month);
  const start = `${month}-01`;
  const mode = household.settle_mode ?? "reimburse";
  const mainCurrency = household.currency || appMainCurrency();
  const mine = <T extends { household_id: string; date: string }>(list: readonly T[]) =>
    list.filter((x) => x.household_id === household.id && x.date < end);
  const byDate = <T extends { date: string; id: string }>(a: T, b: T) =>
    a.date.localeCompare(b.date) || a.id.localeCompare(b.id);

  const toDate = mine(input.expenses);
  const settlementsToDate = mine(input.settlements);
  const expenses = toDate
    .filter((e) => e.status === "open" && e.date >= start)
    .sort(byDate);
  const settlements = settlementsToDate.filter((s) => s.date >= start).sort(byDate);

  const spent = new Map<string, number>();
  const payers = new Map<string, { userId: string | null; currency: string; amount: number; count: number }>();
  const byCategory = new Map<string, number>();
  for (const e of expenses) {
    add(spent, e.currency, e.amount);
    const key = `${e.paid_by ?? ""}|${e.currency}`;
    const p = payers.get(key) ?? { userId: e.paid_by, currency: e.currency, amount: 0, count: 0 };
    p.amount += e.amount;
    p.count++;
    payers.set(key, p);
    if (e.category_id && e.currency === mainCurrency) add(byCategory, e.category_id, e.amount);
  }

  const outstanding: CloseBalance[] =
    mode === "split"
      ? splitDebts(household.id, memberIds, toDate, settlementsToDate, household.split ?? {})
      : reimburseBalances(household.id, toDate, settlementsToDate)
          .filter((b) => b.amount > 0)
          .map((b) => ({ from: null, to: b.userId, currency: b.currency, amount: b.amount }));

  const budgets = input.budgets
    .filter((b) => b.household_id === household.id && budgetCovers(b, month))
    .map((b) => {
      const actual = byCategory.get(b.category_id) ?? 0;
      return {
        categoryId: b.category_id,
        currency: mainCurrency,
        budget: b.amount,
        actual,
        status: budgetStatus(b.amount, actual),
      };
    });

  return {
    month,
    mode,
    expenses,
    spent: [...spent].map(([currency, amount]) => ({ currency, amount })),
    byPayer: [...payers.values()].sort((a, b) => b.amount - a.amount),
    settlements,
    outstanding,
    budgets,
    settled: outstanding.length === 0,
  };
}

/** Names the export needs; members who left show as `former`. */
export interface CloseLabels {
  household: string;
  member: (userId: string | null) => string;
  category: (id: string | null) => string;
  t?: (english: string) => string;
}

const amount = (v: number, currency: string) => `${currency} ${formatCurrencyInput(v, currency)}`;

function partyLine(b: CloseBalance, l: CloseLabels, t: (s: string) => string) {
  return `${b.from ? l.member(b.from) : l.household} ${t("owes")} ${l.member(b.to)} ${amount(b.amount, b.currency)}`;
}

/** Plain-text summary for copying into a chat or note. */
export function monthCloseText(close: HouseholdMonthClose, labels: CloseLabels): string {
  const t = labels.t ?? ((s: string) => s);
  const lines = [
    `${labels.household} · ${close.month}`,
    `${t("Status")}: ${close.settled ? t("Settled") : t("Open")}`,
    "",
    `${t("Spent")}:`,
    ...(close.spent.length
      ? close.spent.map((s) => `  ${amount(s.amount, s.currency)}`)
      : [`  ${t("No shared expenses this month.")}`]),
    `${t("Who paid")}:`,
    ...close.byPayer.map(
      (p) => `  ${labels.member(p.userId)}: ${amount(p.amount, p.currency)} (${p.count})`,
    ),
    `${t("Still owed at month end")}:`,
    ...(close.outstanding.length
      ? close.outstanding.map((b) => `  ${partyLine(b, labels, t)}`)
      : [`  ${t("All settled up.")}`]),
    `${t("Settle-ups this month")}:`,
    ...(close.settlements.length
      ? close.settlements.map(
          (s) =>
            `  ${s.date} ${s.from_user ? labels.member(s.from_user) : labels.household} → ${labels.member(s.to_user)} ${amount(s.amount, s.currency)}`,
        )
      : [`  —`]),
  ];
  if (close.budgets.length) {
    lines.push(`${t("Shared budgets")}:`);
    for (const b of close.budgets) {
      lines.push(
        `  ${labels.category(b.categoryId)}: ${amount(b.actual, b.currency)} / ${amount(b.budget, b.currency)}`,
      );
    }
  }
  lines.push(
    "",
    t(
      "Only shared amounts are included. Members' other account activity is never shown, and a paying account is named only when its owner shares that name.",
    ),
  );
  return lines.join("\n");
}

/** One row per shared expense and settle-up, for a spreadsheet. */
export function monthCloseCsv(close: HouseholdMonthClose, labels: CloseLabels): string {
  const t = labels.t ?? ((s: string) => s);
  const rows = [
    toCsvRow(["Type", "Date", "Description", "Paid by", "Paid to", "Paid from", "Category", "Currency", "Amount"]),
    ...close.expenses.map((e) =>
      toCsvRow([
        "expense",
        e.date,
        e.payee,
        labels.member(e.paid_by),
        "",
        e.paid_from_label ?? t("Personal account"),
        labels.category(e.category_id),
        e.currency,
        { value: formatCurrencyInput(e.amount, e.currency), numeric: true },
      ]),
    ),
    ...close.settlements.map((s) =>
      toCsvRow([
        "settle-up",
        s.date,
        s.note,
        s.from_user ? labels.member(s.from_user) : labels.household,
        labels.member(s.to_user),
        "",
        "",
        s.currency,
        { value: formatCurrencyInput(s.amount, s.currency), numeric: true },
      ]),
    ),
    ...close.outstanding.map((b) =>
      toCsvRow([
        "open balance",
        close.month,
        "",
        b.from ? labels.member(b.from) : labels.household,
        labels.member(b.to),
        "",
        "",
        b.currency,
        { value: formatCurrencyInput(b.amount, b.currency), numeric: true },
      ]),
    ),
  ];
  return rows.join("\r\n") + "\r\n";
}
