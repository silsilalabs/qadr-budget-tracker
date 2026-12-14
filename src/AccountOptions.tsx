import { useContext, type ReactNode } from "react";
import { accountOptionGroups, isReadOnlyAccount } from "./accountOptionGroups";
import { AccountViewerContext } from "./accountViewer";
import { accountCurrency, type Account } from "./domain";
import { translateText as uiText } from "./i18n";

export function accountOptionGroupLabel(label: string, offBudget: boolean) {
  return offBudget
    ? `${uiText(label)} (${uiText("Off budget")})`
    : uiText(label);
}

/** How every account picker names an account: emoji, name and currency. */
export function accountOptionLabel(
  account: Pick<Account, "name"> & Partial<Pick<Account, "emoji" | "currency">>,
): string {
  const emoji = account.emoji?.trim();
  return `${emoji ? `${emoji} ` : ""}${account.name} (${accountCurrency(account)})`;
}

/** Native option groups keep duplicate names distinguishable without
 * changing option values or restricting the caller's eligible accounts. */
export function AccountOptions<
  T extends Pick<
    Account,
    "id" | "name" | "off_budget" | "household_id" | "household_owned"
  > &
    Partial<Pick<Account, "user_id" | "emoji" | "currency">>,
>({
  accounts,
  includeReadOnly = false,
  keep,
  exclude,
  render = (a) => (
    <option key={a.id} value={a.id}>
      {accountOptionLabel(a)}
    </option>
  ),
}: {
  accounts: readonly T[];
  /** Also list accounts other members shared with you (filters, read-only views). */
  includeReadOnly?: boolean;
  /** An account to keep listed even if read-only (the current value). */
  keep?: string | null;
  /** An account to leave out, such as the "from" account of a transfer. */
  exclude?: string | null;
  /** Renders one `<option>` (with a key). */
  render?: (account: T) => ReactNode;
}) {
  const viewer = useContext(AccountViewerContext);
  const listed = (
    includeReadOnly
      ? accounts
      : accounts.filter((a) => a.id === keep || !isReadOnlyAccount(a, viewer))
  ).filter((a) => !exclude || a.id !== exclude);
  return accountOptionGroups(listed).map(
    ({ label, offBudget, accounts: choices }) =>
      label ? (
        <optgroup
          key={`${label}:${offBudget}`}
          label={accountOptionGroupLabel(label, offBudget)}
        >
          {choices.map(render)}
        </optgroup>
      ) : (
        choices.map(render)
      ),
  );
}
