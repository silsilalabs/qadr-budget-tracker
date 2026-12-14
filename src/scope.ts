import type { Account, Category, Ledger, Transaction } from "./domain.ts";
import { countsInStats } from "./offBudget.ts";

/**
 * Which money the stats pages look at: "me" (your own accounts, including
 * ones you shared into a household), a household id (that household's
 * accounts, joint or shared in by any member), or "all" (everything you can
 * see).
 */
export type LedgerScope = "me" | "all" | (string & {});

export const SCOPE_STORAGE_KEY = "qadr.scope";

export interface ScopeHousehold {
  id: string;
  name: string;
}

export function isHouseholdScope(scope: LedgerScope): boolean {
  return scope !== "me" && scope !== "all";
}

/** Whether an account belongs to the scope. Accounts without an owner (demo, PocketBase) are yours. */
export function accountInScope(
  account: Pick<Account, "household_id" | "household_owned" | "user_id">,
  scope: LedgerScope,
  userId: string | null | undefined,
): boolean {
  if (scope === "all") return true;
  if (scope === "me") {
    if (account.household_owned) return false;
    return !account.user_id || !userId || account.user_id === userId;
  }
  return account.household_id === scope;
}

/**
 * Category lists follow their explicit household link, like the budgets page.
 * A category's automatic expense-sharing rule is not a category share.
 */
export function categoriesInScope(
  categories: Category[],
  scope: LedgerScope,
  userId: string | null | undefined,
): Category[] {
  if (scope === "all") return categories;
  if (isHouseholdScope(scope))
    return categories.filter((category) => category.household_id === scope);
  return categories.filter(
    (category) =>
      !category.household_id &&
      (!category.user_id || !userId || category.user_id === userId),
  );
}

/**
 * Falls back to "all" when the saved scope names a household you are no
 * longer in (or when you have none).
 */
export function resolveScope(
  saved: string | null | undefined,
  households: readonly ScopeHousehold[],
): LedgerScope {
  if (!households.length) return "all";
  if (saved === "me" || saved === "all") return saved;
  if (saved && households.some((h) => h.id === saved)) return saved;
  return "all";
}

/** Transactions that touch at least one account in scope (for lists). */
export function transactionsInScope(
  ledger: Pick<Ledger, "accounts" | "transactions">,
  scope: LedgerScope,
  userId: string | null | undefined,
): Transaction[] {
  if (scope === "all") return ledger.transactions;
  const inScope = new Set(
    ledger.accounts
      .filter((a) => accountInScope(a, scope, userId))
      .map((a) => a.id),
  );
  return ledger.transactions.filter(
    (t) =>
      inScope.has(t.account_id) ||
      (!!t.to_account_id && inScope.has(t.to_account_id)),
  );
}

/**
 * The ledger the stats pages use for a scope. Accounts outside the scope are
 * dropped, like off-budget ones: a transfer between an in-scope and an
 * out-of-scope account still moves the in-scope balance, and never counts as
 * income or spending. Budgets follow their household (none for "me").
 * Returns the same object for "all".
 */
export function scopeLedger(
  ledger: Ledger,
  scope: LedgerScope,
  userId: string | null | undefined,
): Ledger {
  if (scope === "all") return ledger;
  const out = new Set(
    ledger.accounts
      .filter((a) => !accountInScope(a, scope, userId))
      .map((a) => a.id),
  );
  const home = isHouseholdScope(scope) ? scope : null;
  return {
    ...ledger,
    accounts: ledger.accounts.filter((a) => !out.has(a.id)),
    transactions: ledger.transactions.filter((t) => countsInStats(t, out)),
    budgets: (ledger.budgets ?? []).filter(
      (b) => (b.household_id ?? null) === home,
    ),
  };
}
