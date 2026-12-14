import type { Ledger, Transaction } from "./domain.ts";

/**
 * Manual ordering for accounts, categories, budgets and transactions.
 *
 * Each of those rows has an optional `sort_order` number. Rows without one
 * keep their natural order (creation order, or chronological for
 * transactions) and sit after the rows that have one, so anything new
 * lands at the end until it is moved.
 */
export interface Orderable {
  id: string;
  sort_order?: number | null;
}

/** Gap between neighbours when a list is numbered from scratch. */
export const ORDER_STEP = 1024;
/** Below this gap a midpoint loses precision, so the list is renumbered. */
const MIN_GAP = 1e-6;

export function hasOrder(item: Pick<Orderable, "sort_order">): boolean {
  return typeof item.sort_order === "number" && Number.isFinite(item.sort_order);
}

/** Ordered rows first (ascending), rows without an order after them. */
export function compareOrder(
  a: Pick<Orderable, "sort_order">,
  b: Pick<Orderable, "sort_order">,
): number {
  const ha = hasOrder(a);
  const hb = hasOrder(b);
  if (ha && hb) return (a.sort_order as number) - (b.sort_order as number);
  if (ha) return -1;
  if (hb) return 1;
  return 0;
}

/**
 * Stable sort by `sort_order`. Returns the same array when it is already in
 * order, so React state that holds it doesn't change identity.
 */
export function sortByOrder<T extends Pick<Orderable, "sort_order">>(
  items: readonly T[],
): readonly T[] {
  for (let i = 1; i < items.length; i++) {
    if (compareOrder(items[i - 1], items[i]) > 0) {
      return items
        .map((item, index) => ({ item, index }))
        .sort((a, b) => compareOrder(a.item, b.item) || a.index - b.index)
        .map((x) => x.item);
    }
  }
  return items;
}

/**
 * Chronological order of transactions: by date, then by the manual order
 * within the day, then by id (creation order).
 */
export function compareTxChrono(
  a: Pick<Transaction, "date" | "id" | "sort_order">,
  b: Pick<Transaction, "date" | "id" | "sort_order">,
): number {
  return (
    a.date.localeCompare(b.date) ||
    compareOrder(a, b) ||
    a.id.localeCompare(b.id)
  );
}

/** Newest first: the reverse of compareTxChrono. */
export const compareTxNewestFirst = (
  a: Pick<Transaction, "date" | "id" | "sort_order">,
  b: Pick<Transaction, "date" | "id" | "sort_order">,
) => compareTxChrono(b, a);

/** Every transaction on one day, earliest first. */
export function transactionsOnDay(
  transactions: readonly Transaction[],
  date: string,
): Transaction[] {
  return transactions.filter((t) => t.date === date).sort(compareTxChrono);
}

/** Accounts, categories and budgets in their manual order. */
export function orderLedger(ledger: Ledger): Ledger {
  const accounts = sortByOrder(ledger.accounts) as Ledger["accounts"];
  const categories = sortByOrder(ledger.categories) as Ledger["categories"];
  const budgets = ledger.budgets
    ? (sortByOrder(ledger.budgets) as NonNullable<Ledger["budgets"]>)
    : ledger.budgets;
  if (
    accounts === ledger.accounts &&
    categories === ledger.categories &&
    budgets === ledger.budgets
  )
    return ledger;
  return { ...ledger, accounts, categories, budgets };
}

export type DropPosition = "before" | "after";

export interface OrderUpdate {
  id: string;
  sort_order: number;
}

/**
 * Works out the `sort_order` writes that move `movedId` next to `targetId`
 * in `list` (which must be in its current display order, earliest first).
 * Usually that's one write: the midpoint between the new neighbours. When
 * the neighbours have no order yet, or the gap is too small, the whole list
 * is numbered again and only the rows whose number changes are returned.
 */
export function planMove(
  list: readonly Orderable[],
  movedId: string,
  targetId: string,
  position: DropPosition,
): OrderUpdate[] {
  if (movedId === targetId) return [];
  const moved = list.find((x) => x.id === movedId);
  if (!moved || !list.some((x) => x.id === targetId)) return [];
  const rest = list.filter((x) => x.id !== movedId);
  const targetIndex = rest.findIndex((x) => x.id === targetId);
  const insertAt = position === "before" ? targetIndex : targetIndex + 1;
  const next = [...rest.slice(0, insertAt), moved, ...rest.slice(insertAt)];
  if (next.every((x, i) => x.id === list[i].id)) return [];

  const prev = next[insertAt - 1];
  const after = next[insertAt + 1];
  // Rows without an order only ever sit at the end, so when both neighbours
  // (or the one that exists) have a number, every row before them does too.
  if (prev && after && hasOrder(prev) && hasOrder(after)) {
    const lo = prev.sort_order as number;
    const hi = after.sort_order as number;
    if (hi - lo > MIN_GAP) return [{ id: movedId, sort_order: (lo + hi) / 2 }];
  } else if (!prev && after && hasOrder(after)) {
    return [{ id: movedId, sort_order: (after.sort_order as number) - ORDER_STEP }];
  } else if (prev && !after && hasOrder(prev)) {
    return [{ id: movedId, sort_order: (prev.sort_order as number) + ORDER_STEP }];
  }
  return renumber(next);
}

/** Numbers a list 1024, 2048, … and returns the rows that change. */
export function renumber(list: readonly Orderable[]): OrderUpdate[] {
  const updates: OrderUpdate[] = [];
  list.forEach((item, i) => {
    const sort_order = (i + 1) * ORDER_STEP;
    if (item.sort_order !== sort_order) updates.push({ id: item.id, sort_order });
  });
  return updates;
}

/** Applies order updates to a list of records. */
export function applyOrder<T extends Orderable>(
  items: readonly T[],
  updates: readonly OrderUpdate[],
): T[] {
  if (!updates.length) return items as T[];
  const byId = new Map(updates.map((u) => [u.id, u.sort_order]));
  return items.map((item) =>
    byId.has(item.id) ? { ...item, sort_order: byId.get(item.id) } : item,
  );
}

/** Next number after everything in the list, for a row added at the end. */
export function nextOrder(list: readonly Orderable[]): number | undefined {
  let max: number | undefined;
  for (const item of list)
    if (hasOrder(item) && (max === undefined || (item.sort_order as number) > max))
      max = item.sort_order as number;
  return max === undefined ? undefined : max + ORDER_STEP;
}
