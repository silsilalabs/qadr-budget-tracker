import { accountCurrency, type Account } from "./domain.ts";

type CurrencyAccount = Pick<Account, "id" | "currency">;

/**
 * The currency an amount field should name: the chosen account's own
 * currency, or the fallback when no account is chosen yet.
 */
export function currencyForAccount(
  accounts: readonly CurrencyAccount[],
  accountId: string | null | undefined,
  fallback: string,
): string {
  const account = accountId
    ? accounts.find((a) => a.id === accountId)
    : undefined;
  return account ? accountCurrency(account) : fallback;
}

/**
 * The one currency that every listed account uses, or null when they use
 * more than one (or an account is unknown), so a field covering several
 * rows never names the wrong currency.
 */
export function sharedAccountCurrency(
  accounts: readonly CurrencyAccount[],
  accountIds: Iterable<string | null | undefined>,
): string | null {
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const found = new Set<string>();
  for (const id of accountIds) {
    const account = id ? byId.get(id) : undefined;
    if (!account) return null;
    found.add(accountCurrency(account));
  }
  return found.size === 1 ? [...found][0] : null;
}
