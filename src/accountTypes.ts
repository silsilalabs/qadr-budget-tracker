import type { AccountType } from "./domain";

/** Labels for each account type (kept apart from EditorModal so pages don't pull in the editor). */
export const ACCOUNT_TYPES: Record<AccountType, string> = {
  current: "Current",
  savings: "Savings",
  credit_card: "Credit card",
  cash: "Cash",
  other: "Other",
};
