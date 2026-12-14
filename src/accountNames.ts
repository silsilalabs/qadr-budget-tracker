import type { Account } from "./domain.ts";

type NamedAccount = Pick<Account, "id" | "name" | "user_id" | "household_id" | "household_owned">;

type AccountNameScope =
  | { kind: "personal"; ownerId: string | undefined }
  | { kind: "household"; householdId: string };

export function accountNameKey(name: string): string {
  return name.trim().normalize("NFC").toLowerCase().normalize("NFC");
}

function scopeForAccount(account: NamedAccount, viewerId?: string): AccountNameScope | null {
  if (account.household_owned)
    return account.household_id
      ? { kind: "household", householdId: account.household_id }
      : null;
  // Demo and legacy ledgers implicitly contain the viewer's personal items.
  return { kind: "personal", ownerId: account.user_id || viewerId };
}

function sameScope(a: AccountNameScope | null, b: AccountNameScope | null) {
  if (!a || !b) return false;
  return a.kind === "household"
    ? b.kind === "household" && a.householdId === b.householdId
    : b.kind === "personal" && a.ownerId === b.ownerId;
}

/** Local editor guard, not a substitute for a server uniqueness constraint. */
export function hasAccountNameConflict(
  accounts: readonly NamedAccount[],
  name: string,
  options: { viewerId?: string; accountId?: string; newHouseholdId?: string } = {},
): boolean {
  const { viewerId, accountId, newHouseholdId } = options;
  const current = accountId ? accounts.find((a) => a.id === accountId) : undefined;
  const key = accountNameKey(name);
  // Do not lock users out of editing existing duplicate-named accounts.
  // New accounts and actual renames must not create new collisions.
  if (!key || (current && accountNameKey(current.name) === key)) return false;
  const scope = current
    ? scopeForAccount(current, viewerId)
    : accountId
      ? null
      : newHouseholdId
        ? { kind: "household", householdId: newHouseholdId } as const
        : { kind: "personal", ownerId: viewerId } as const;

  return accounts.some((a) =>
    a.id !== accountId &&
    accountNameKey(a.name) === key &&
    sameScope(scope, scopeForAccount(a, viewerId)),
  );
}
