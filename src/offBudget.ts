import type { Account, Ledger, Transaction } from "./domain.ts";

/**
 * Off-budget accounts (like Actual Budget's tracking accounts) keep their
 * own balance and transaction history, but are left out of net worth,
 * income/expense totals, spending, budgets and reports.
 */
export const isOffBudget = (account?: Pick<Account, "off_budget"> | null) =>
  account?.off_budget === true;

/**
 * Whether a transaction still counts in stats: anything on an on-budget
 * account, plus transfers that move money in or out of one (they change that
 * account's balance, and transfers never count as income or expense).
 */
export function countsInStats(
  t: Pick<Transaction, "type" | "account_id" | "to_account_id">,
  offBudget: ReadonlySet<string>,
): boolean {
  if (!offBudget.has(t.account_id)) return true;
  return (
    t.type === "transfer" &&
    !!t.to_account_id &&
    !offBudget.has(t.to_account_id)
  );
}

/**
 * The ledger that stats are computed from: off-budget accounts and the
 * transactions that only touch them are removed. Returns the same object when
 * every account is on budget.
 */
export function budgetLedger(ledger: Ledger): Ledger {
  const off = new Set(
    ledger.accounts.filter((a) => isOffBudget(a)).map((a) => a.id),
  );
  if (!off.size) return ledger;
  return {
    ...ledger,
    accounts: ledger.accounts.filter((a) => !off.has(a.id)),
    transactions: ledger.transactions.filter((t) => countsInStats(t, off)),
  };
}

/** On-budget accounts first, then off-budget ones, each keeping their order. */
export function sortByBudget<T extends Pick<Account, "off_budget">>(
  accounts: readonly T[],
): T[] {
  return [
    ...accounts.filter((a) => !isOffBudget(a)),
    ...accounts.filter((a) => isOffBudget(a)),
  ];
}
