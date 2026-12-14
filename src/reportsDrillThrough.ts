import type { Transaction } from "./domain.ts";

export interface ReportTransactionDrillThrough {
  categoryId?: string | null;
  payee?: string;
  kind?: "expense" | "income";
  fromMonth?: string;
  toMonth?: string;
  label: string;
}

const normalizedPayee = (value: string) => value.trim().replace(/\s+/g, " ").toLocaleLowerCase();

export function matchesDrillThrough(
  tx: Transaction,
  filter: ReportTransactionDrillThrough,
): boolean {
  if (filter.kind && tx.type !== filter.kind) return false;
  const month = tx.date.slice(0, 7);
  if (filter.fromMonth && month < filter.fromMonth) return false;
  if (filter.toMonth && month > filter.toMonth) return false;
  if (filter.payee !== undefined) {
    const payee = filter.payee === "(No payee)" ? "" : filter.payee;
    if (normalizedPayee(tx.payee) !== normalizedPayee(payee)) return false;
  }
  if (filter.categoryId !== undefined) {
    if (tx.type === "transfer") return false;
    const categoryId = filter.categoryId === "uncategorized" ? null : filter.categoryId;
    const parts = tx.splits?.length ? tx.splits.map((split) => split.category_id) : [tx.category_id];
    if (!parts.includes(categoryId ?? null)) return false;
  }
  return true;
}

export function filterDrillThroughTransactions(
  transactions: ReadonlyArray<Transaction>,
  filter: ReportTransactionDrillThrough | null,
): Transaction[] {
  return filter ? transactions.filter((tx) => matchesDrillThrough(tx, filter)) : [...transactions];
}

function formatMonth(month: string): string {
  return new Date(`${month}-15T12:00:00Z`).toLocaleDateString("en-GB", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function drillThroughLabel(filter: ReportTransactionDrillThrough): string {
  const { fromMonth, toMonth } = filter;
  if (fromMonth && toMonth) {
    return `${filter.label} · ${fromMonth === toMonth ? formatMonth(fromMonth) : `${formatMonth(fromMonth)} – ${formatMonth(toMonth)}`}`;
  }
  if (fromMonth) return `${filter.label} · ${formatMonth(fromMonth)} onward`;
  if (toMonth) return `${filter.label} · Through ${formatMonth(toMonth)}`;
  return filter.label;
}
