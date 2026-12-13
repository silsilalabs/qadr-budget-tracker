import type { QadrBackend } from "./backendTypes";
import type { Transaction } from "./domain";

export type BulkOwnedBackend = Pick<QadrBackend, "updateTransactions" | "assignOwnedExpenseCategory">;
/** The household that owns a category, or undefined for any other category. */
export type OwnedHomeOf = (categoryId: string | null | undefined) => string | undefined;

/**
 * A row needs the household-category steps when it gets a household's own
 * category, or leaves one, or changes account or type while it has one.
 * Editing other fields of such a row needs no extra step.
 */
export function needsOwnedCategoryFlow(current: Transaction, next: Transaction, homeOf: OwnedHomeOf) {
  const categoryChanged = (current.category_id ?? null) !== (next.category_id ?? null);
  if (homeOf(next.category_id) && categoryChanged) return true;
  return Boolean(
    homeOf(current.category_id) &&
      (categoryChanged || current.account_id !== next.account_id || current.type !== next.type),
  );
}

/**
 * Saves one edited row whose household category changes, in the order the
 * server allows: take the old household category off first, save the other
 * fields, then set the new household category.
 */
export async function saveBulkRow(
  api: BulkOwnedBackend,
  current: Transaction,
  next: Transaction,
  homeOf: OwnedHomeOf,
): Promise<Transaction> {
  if (!api.assignOwnedExpenseCategory)
    throw new Error("Household categories need the latest version of the server.");
  const oldHome = homeOf(current.category_id);
  const newHome = homeOf(next.category_id);
  const target = next.category_id ?? null;
  const moving = current.account_id !== next.account_id || current.type !== next.type;
  let cleared = false;
  if (oldHome && ((current.category_id ?? null) !== target || moving)) {
    await api.assignOwnedExpenseCategory(oldHome, current.id, null);
    cleared = true;
  }
  const keepOwned = Boolean(newHome) && !cleared && current.category_id === target;
  let saved: Transaction | undefined;
  await api.updateTransactions(
    [{ ...next, category_id: newHome && !keepOwned ? null : target }],
    (_count, records) => {
      saved = records[0];
    },
  );
  if (!saved) throw new Error("The server returned no transaction. Reload the ledger before retrying.");
  if (newHome && saved.category_id !== target)
    saved = await api.assignOwnedExpenseCategory(newHome, saved.id, target);
  return saved;
}
