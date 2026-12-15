import type {
  Account,
  HouseholdSettleMode,
  HouseholdSettlement,
  Transaction,
} from "./domain.ts";

/** A household you can settle up in (owner or editor), as the transfer form needs it. */
export interface SettleHome {
  id: string;
  name: string;
  settleMode: HouseholdSettleMode;
  currency: string;
  /** Active members other than you, for "Paid to" in split mode. */
  others: { userId: string; label: string }[];
}

/** Settle-ups that count this transfer, oldest first. */
export function settlementsForTransfer(
  settlements: readonly HouseholdSettlement[],
  transactionId: string,
): HouseholdSettlement[] {
  return settlements
    .filter((s) => s.transaction_id === transactionId)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

/** What's left of a transfer once its settle-ups are taken off, never below 0. */
export function unsettledOnTransfer(
  tx: Pick<Transaction, "id" | "amount">,
  settlements: readonly HouseholdSettlement[],
): number {
  const used = settlementsForTransfer(settlements, tx.id).reduce(
    (sum, s) => sum + s.amount,
    0,
  );
  return Math.max(0, tx.amount - used);
}

/**
 * Households this transfer can count toward, best match first.
 *
 * "Household pays back" needs money out of one of that household's accounts
 * into an account that isn't the household's own. "Split" takes any transfer
 * of yours (you paid someone). A household that already counts this
 * transfer is left out. The server checks all of this again.
 */
export function settleHomesForTransfer(
  tx: Pick<Transaction, "id" | "type" | "account_id" | "to_account_id">,
  accounts: readonly Pick<Account, "id" | "household_id" | "household_owned">[],
  homes: readonly SettleHome[],
  settlements: readonly HouseholdSettlement[],
): SettleHome[] {
  if (tx.type !== "transfer" || !tx.to_account_id) return [];
  const from = accounts.find((a) => a.id === tx.account_id);
  const to = accounts.find((a) => a.id === tx.to_account_id);
  const linked = new Set(
    settlementsForTransfer(settlements, tx.id).map((s) => s.household_id),
  );
  return homes
    .filter((h) => !linked.has(h.id))
    .filter((h) =>
      h.settleMode === "split"
        ? h.others.length > 0
        : from?.household_id === h.id &&
          !(to?.household_owned && to.household_id === h.id),
    )
    .sort(
      (a, b) =>
        Number(from?.household_id === b.id) - Number(from?.household_id === a.id),
    );
}

/** The badge on a transfer in Activity, e.g. "Settle-up · Home", or null. */
export function transferSettleUpBadge(
  tx: Pick<Transaction, "id" | "amount" | "type">,
  settlements: readonly HouseholdSettlement[],
  homeName: (householdId: string) => string | undefined,
  t: (english: string) => string = (s) => s,
): string | null {
  if (tx.type !== "transfer") return null;
  const links = settlementsForTransfer(settlements, tx.id);
  if (!links.length) return null;
  const counted = links.reduce((sum, s) => sum + s.amount, 0);
  const names = [...new Set(links.map((s) => homeName(s.household_id)).filter(Boolean))];
  const label = counted < tx.amount ? t("Partly a settle-up") : t("Settle-up");
  return names.length ? `${label} · ${names.join(", ")}` : label;
}

/** Index of settle-ups by the transaction they count, for list badges. */
export function settlementsByTransaction(
  settlements: readonly HouseholdSettlement[],
): Map<string, HouseholdSettlement[]> {
  const byTx = new Map<string, HouseholdSettlement[]>();
  for (const s of settlements) {
    if (!s.transaction_id) continue;
    const list = byTx.get(s.transaction_id) ?? [];
    list.push(s);
    byTx.set(s.transaction_id, list);
  }
  return byTx;
}
