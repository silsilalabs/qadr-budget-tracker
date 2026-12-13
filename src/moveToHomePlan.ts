import type { Account, Category, Transaction } from "./domain.ts";
import type { OwnedHouseholdData } from "./householdWorkspaces.ts";
import type { ScopeHousehold } from "./scope.ts";

/** Why a selected transaction can't be moved into a household. */
export type MoveSkipReason =
  | "income"
  | "transfer"
  | "split"
  | "home-account"
  | "shared-account"
  | "not-yours"
  | "already-there"
  | "no-match";

/** "match" puts each one in the household category with its current name. */
export type MoveCategoryChoice = { mode: "match" } | { mode: "one"; categoryId: string };

export interface MoveRow {
  transaction: Transaction;
  categoryId: string;
  categoryName: string;
  fromName: string;
  /** How much of the expense counts for the household. */
  shareAmount: number;
}

export interface MovePlan {
  moves: MoveRow[];
  skipped: { transaction: Transaction; reason: MoveSkipReason }[];
}

export interface MoveRequest {
  transactionId: string;
  householdId: string;
  categoryId: string;
  shareAmount: number;
}

const key = (name: string) => name.trim().toLocaleLowerCase();

/** Households that take personal-card expenses into their own categories. */
export function homesForMove(
  households: readonly ScopeHousehold[],
  ownedByHome: Record<string, OwnedHouseholdData>,
): ScopeHousehold[] {
  return households.filter((home) => {
    const data = ownedByHome[home.id];
    return Boolean(
      data?.enabled &&
        (data.can_attribute_personal_expenses ?? data.can_assign_expenses) &&
        data.categories.some((c) => c.household_owned && c.household_id === home.id),
    );
  });
}

function skipReason(
  t: Transaction,
  account: Account | undefined,
  homeId: string,
  userId: string | undefined,
): MoveSkipReason | null {
  if (t.type === "transfer" || t.to_account_id) return "transfer";
  if (t.type !== "expense") return "income";
  if (t.splits?.length) return "split";
  if (!account) return "not-yours";
  if (account.household_owned) return "home-account";
  if (account.user_id && userId && account.user_id !== userId) return "not-yours";
  if (account.household_id === homeId) return "shared-account";
  return null;
}

/**
 * Works out which selected transactions can move into a household's own
 * categories, and which category each one gets. Only unsplit expenses on the
 * user's own personal accounts can; they stay on their account and count as
 * the household's spending.
 */
export function planMoveToHome({
  items,
  accounts,
  categories,
  homeId,
  ownedCategories,
  choice,
  userId,
}: {
  items: readonly Transaction[];
  accounts: readonly Account[];
  /** Every category the rows might have now, personal and household. */
  categories: readonly Category[];
  homeId: string;
  ownedCategories: readonly Category[];
  choice: MoveCategoryChoice;
  userId?: string;
}): MovePlan {
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const homeCategories = ownedCategories.filter(
    (c) => c.household_owned && c.household_id === homeId,
  );
  const homeById = new Map(homeCategories.map((c) => [c.id, c]));
  const homeByName = new Map<string, Category>();
  for (const c of homeCategories) if (!homeByName.has(key(c.name))) homeByName.set(key(c.name), c);
  const plan: MovePlan = { moves: [], skipped: [] };
  for (const t of items) {
    const reason = skipReason(t, accountById.get(t.account_id), homeId, userId);
    if (reason) {
      plan.skipped.push({ transaction: t, reason });
      continue;
    }
    const current = t.category_id ? categoryById.get(t.category_id) : undefined;
    const target =
      choice.mode === "one"
        ? homeById.get(choice.categoryId)
        : current
          ? homeById.get(current.id) ?? homeByName.get(key(current.name))
          : undefined;
    if (!target) {
      plan.skipped.push({ transaction: t, reason: "no-match" });
      continue;
    }
    const sameHome = t.share_household_id === homeId;
    if (sameHome && t.category_id === target.id) {
      plan.skipped.push({ transaction: t, reason: "already-there" });
      continue;
    }
    const share =
      sameHome && t.share_amount != null && t.share_amount > 0 && t.share_amount <= t.amount
        ? t.share_amount
        : t.amount;
    plan.moves.push({
      transaction: t,
      categoryId: target.id,
      categoryName: target.name,
      fromName: current?.name ?? "",
      shareAmount: share,
    });
  }
  return plan;
}

/** Totals per currency, largest first. */
export function moveTotals(
  moves: readonly MoveRow[],
  currencyOf: (t: Transaction) => string,
): { currency: string; amount: number }[] {
  const sums = new Map<string, number>();
  for (const m of moves) {
    const c = currencyOf(m.transaction);
    sums.set(c, (sums.get(c) ?? 0) + m.shareAmount);
  }
  return [...sums].map(([currency, amount]) => ({ currency, amount })).sort((a, b) => b.amount - a.amount);
}

/** Counts of skipped rows by reason, in a fixed order. */
export function skipCounts(plan: MovePlan): { reason: MoveSkipReason; count: number }[] {
  const order: MoveSkipReason[] = [
    "no-match",
    "already-there",
    "income",
    "transfer",
    "split",
    "home-account",
    "shared-account",
    "not-yours",
  ];
  return order
    .map((reason) => ({ reason, count: plan.skipped.filter((s) => s.reason === reason).length }))
    .filter((r) => r.count > 0);
}

/**
 * Moves each row in turn. Stops before the next write when the session
 * changes, and says how many were moved when one fails.
 */
export async function runMoves(
  attribute: (transactionId: string, householdId: string, categoryId: string, shareAmount: number) => Promise<Transaction>,
  requests: readonly MoveRequest[],
  onSaved: (saved: Transaction, done: number) => void,
  shouldContinue: () => boolean = () => true,
): Promise<number> {
  let done = 0;
  for (const r of requests) {
    if (!shouldContinue()) throw new Error("Session changed. Reload the ledger before retrying.");
    let saved: Transaction;
    try {
      saved = await attribute(r.transactionId, r.householdId, r.categoryId, r.shareAmount);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(
        done
          ? `Moved ${done} of ${requests.length}, then one could not be moved: ${reason}`
          : reason,
      );
    }
    done += 1;
    onSaved(saved, done);
  }
  return done;
}
