/* Imported rows that a rule sent to a household's own category ("Always put Noon in Home · Food").

   The database never takes a household category on a plain insert, so such a row is saved as a personal
   expense with no category and then attributed to the household, the same way "Move to a household" does.
   Rows that can't be attributed (income, splits, household or shared accounts, a household you can't add
   expenses to) are saved with no category instead of failing the whole import. */
import type { ImportTransaction } from "./csv.ts";
import type { Account, Category, Ledger } from "./domain.ts";
import type { OwnedHouseholdData } from "./householdWorkspaces.ts";
import type { MoveRequest } from "./moveToHomePlan.ts";

/** Household categories the user can send their own personal expenses to. */
export function attributableCategories(
  ownedByHome: Record<string, OwnedHouseholdData>,
): Category[] {
  return Object.entries(ownedByHome).flatMap(([homeId, data]) =>
    data.enabled && (data.can_attribute_personal_expenses ?? data.can_assign_expenses)
      ? data.categories.filter((c) => c.household_owned && c.household_id === homeId)
      : [],
  );
}

/** The ledger as review screens and rules see it: your categories plus the household ones you can use. */
export function withAttributableCategories<L extends Pick<Ledger, "categories">>(
  ledger: L,
  ownedByHome: Record<string, OwnedHouseholdData>,
): L {
  const extra = attributableCategories(ownedByHome).filter(
    (c) => !ledger.categories.some((own) => own.id === c.id),
  );
  return extra.length ? { ...ledger, categories: [...ledger.categories, ...extra] } : ledger;
}

function canAttribute(
  row: ImportTransaction,
  account: Account | undefined,
  homeId: string,
  userId: string | undefined,
): boolean {
  if (row.type !== "expense" || row.to_account_id) return false;
  if (row.splits?.length) return false;
  if (!account || account.household_owned) return false;
  if (account.user_id && userId && account.user_id !== userId) return false;
  // An account already shared with this household counts there in full.
  if (account.household_id === homeId) return false;
  return true;
}

export function splitHouseholdRows(
  rows: readonly (ImportTransaction & { id?: string })[],
  accounts: readonly Account[],
  ownedByHome: Record<string, OwnedHouseholdData>,
  userId: string | undefined,
  newId: () => string = () => crypto.randomUUID(),
): { rows: (ImportTransaction & { id?: string })[]; moves: MoveRequest[] } {
  const owned = new Map(attributableCategories(ownedByHome).map((c) => [c.id, c]));
  const anyOwned = new Set(
    Object.values(ownedByHome).flatMap((d) =>
      d.categories.filter((c) => c.household_owned).map((c) => c.id),
    ),
  );
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const moves: MoveRequest[] = [];
  const out = rows.map((row) => {
    if (!row.category_id || !anyOwned.has(row.category_id)) return row;
    const target = owned.get(row.category_id);
    const homeId = target?.household_id ?? "";
    if (!target || !canAttribute(row, accountById.get(row.account_id), homeId, userId)) {
      return { ...row, category_id: null };
    }
    const id = row.id || newId();
    moves.push({
      transactionId: id,
      householdId: homeId,
      categoryId: target.id,
      shareAmount: row.amount,
    });
    return {
      ...row,
      id,
      category_id: null,
      share_household_id: null,
      share_amount: null,
    };
  });
  return { rows: out, moves };
}
