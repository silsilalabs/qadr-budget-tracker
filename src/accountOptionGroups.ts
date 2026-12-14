import type { Account } from "./domain.ts";
import { isOffBudget } from "./offBudget.ts";

type PickerAccount = Pick<
  Account,
  "id" | "name" | "off_budget" | "household_id" | "household_owned"
>;

const ownershipLabels = {
  personal: "Personal accounts",
  joint: "Joint accounts",
  shared: "Shared personal accounts",
} as const;

type Ownership = keyof typeof ownershipLabels;

/** Someone else's personal account shared with your household: you can see
 * it, but only its owner adds or changes its transactions. */
export function isReadOnlyAccount(
  account: Pick<Account, "household_id" | "household_owned" | "user_id">,
  viewerId: string | null | undefined,
): boolean {
  return (
    !!viewerId &&
    !!account.household_id &&
    !account.household_owned &&
    !!account.user_id &&
    account.user_id !== viewerId
  );
}

function ownership(account: PickerAccount): Ownership {
  if (account.household_owned) return "joint";
  return account.household_id ? "shared" : "personal";
}

/** Groups existing choices without changing their IDs or eligibility. Shared-in
 * personal accounts must not be mistaken for household-owned joint accounts. */
export function accountOptionGroups<T extends PickerAccount>(
  accounts: readonly T[],
) {
  const hasHousehold = accounts.some(
    (account) => ownership(account) !== "personal",
  );
  const hasOffBudget = accounts.some(isOffBudget);
  if (!hasHousehold && !hasOffBudget)
    return accounts.length ? [{ label: null, offBudget: false, accounts }] : [];

  const owners: Ownership[] = ["personal", "joint", "shared"];
  return [false, true].flatMap((offBudget) =>
    (hasHousehold ? owners : (["personal"] as const)).flatMap((owner) => {
      const choices = accounts.filter(
        (account) =>
          ownership(account) === owner && isOffBudget(account) === offBudget,
      );
      if (choices.length === 0) return [];
      return [
        {
          label: hasHousehold
            ? ownershipLabels[owner]
            : offBudget
              ? "Off budget"
              : "On budget",
          // Only append a qualifier when the ownership name is the base label.
          offBudget: hasHousehold && offBudget,
          accounts: choices,
        },
      ];
    }),
  );
}
