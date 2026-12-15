import { useState } from "react";
import { Unlink } from "lucide-react";
import { formatCurrencyInput, parseCurrencyMinor } from "./currency";
import {
  accountCurrency,
  errorMessage,
  money,
  type Account,
  type HouseholdSettlement,
  type Transaction,
} from "./domain";
import type { SettleFromTransferInput } from "./backendTypes";
import { confirmDialog } from "./dialogStore";
import { translateText as uiText } from "./i18n";
import {
  settleHomesForTransfer,
  settlementsForTransfer,
  unsettledOnTransfer,
  type SettleHome,
} from "./transferSettleUp";

/**
 * On a saved transfer: count it as a household settle-up, see which
 * households it already counts toward, and unlink it. The transfer itself
 * never changes here.
 */
export function TransferSettleUp({
  tx,
  accounts,
  userId,
  homes,
  settlements,
  busy,
  onLink,
  onUnlink,
}: {
  tx: Transaction;
  accounts: Account[];
  userId?: string;
  homes: SettleHome[];
  settlements: HouseholdSettlement[];
  busy: boolean;
  onLink: (input: SettleFromTransferInput) => Promise<void>;
  onUnlink: (settlementId: string) => Promise<void>;
}) {
  const currency = accountCurrency(accounts.find((a) => a.id === tx.account_id));
  const links = settlementsForTransfer(settlements, tx.id);
  const choices = settleHomesForTransfer(tx, accounts, homes, settlements);
  const left = unsettledOnTransfer(tx, settlements);
  const homeName = (id: string) =>
    homes.find((h) => h.id === id)?.name ?? uiText("Household");
  const [form, setForm] = useState<{
    homeId: string;
    amountText: string;
    toUser: string;
  } | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const locked = busy || working;

  if (!links.length && (!choices.length || left <= 0)) return null;
  const home = form ? choices.find((h) => h.id === form.homeId) : undefined;

  function start() {
    setError("");
    setForm({
      homeId: choices[0]?.id ?? "",
      amountText: formatCurrencyInput(left, currency),
      toUser: "",
    });
  }

  async function link() {
    if (!form || !home) return;
    setError("");
    setWorking(true);
    try {
      const amount = parseCurrencyMinor(form.amountText, currency);
      if (!(amount > 0)) throw new Error(uiText("Enter an amount to settle."));
      if (amount > left) {
        throw new Error(uiText("That's more than is left on this transfer."));
      }
      if (home.settleMode === "split" && !form.toUser) {
        throw new Error(uiText("Pick who is being paid."));
      }
      await onLink({
        householdId: home.id,
        transactionId: tx.id,
        amount,
        toUser: home.settleMode === "split" ? form.toUser : null,
      });
      setForm(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setWorking(false);
    }
  }

  async function unlink(s: HouseholdSettlement) {
    const ok = await confirmDialog({
      title: uiText("Stop counting this transfer?"),
      message: uiText(
        "The transfer stays as it is. The household balance goes back to how it was before.",
      ),
      confirmLabel: uiText("Unlink"),
    });
    if (!ok) return;
    setError("");
    setWorking(true);
    try {
      await onUnlink(s.id);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="household-leave-panel">
      <div className="household-section-label">{uiText("Household settle-up")}</div>
      {links.map((s) => (
        <div className="household-member-row" key={s.id}>
          <div className="household-member-info">
            <span className="household-member-name">
              {uiText("Counts as a settle-up for")} {homeName(s.household_id)}
            </span>
          </div>
          <div className="household-member-actions">
            <span className="num">{money(s.amount, s.currency)}</span>
            {s.created_by === userId && (
              <button
                type="button"
                className="text-button"
                disabled={locked}
                onClick={() => void unlink(s)}
              >
                <Unlink size={13} /> {uiText("Unlink")}
              </button>
            )}
          </div>
        </div>
      ))}
      {form && home ? (
        <>
          {choices.length > 1 ? (
            <label>
              {uiText("Household")}
              <select
                value={form.homeId}
                disabled={locked}
                onChange={(e) =>
                  setForm({ ...form, homeId: e.target.value, toUser: "" })
                }
              >
                {choices.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label>
            {uiText("Amount")} ({currency})
            <input
              inputMode="decimal"
              value={form.amountText}
              disabled={locked}
              onKeyDown={(e) => {
                // Enter would save the whole transaction form.
                if (e.key === "Enter") e.preventDefault();
              }}
              onChange={(e) => setForm({ ...form, amountText: e.target.value })}
            />
          </label>
          {home.settleMode === "split" && (
            <label>
              {uiText("Paid to")}
              <select
                value={form.toUser}
                disabled={locked}
                onChange={(e) => setForm({ ...form, toUser: e.target.value })}
              >
                <option value="">{uiText("Choose a member")}</option>
                {home.others.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="muted small">
            {home.settleMode === "split"
              ? uiText("This counts as your payment to them. The transfer itself doesn't change.")
              : uiText("This lowers what {who} owes you. The transfer itself doesn't change.").replace(
                  "{who}",
                  home.name,
                )}
          </p>
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          <div className="household-card-actions">
            <button
              type="button"
              className="primary"
              disabled={locked}
              onClick={() => void link()}
            >
              {uiText("Count as settle-up")}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={working}
              onClick={() => setForm(null)}
            >
              {uiText("Cancel")}
            </button>
          </div>
        </>
      ) : (
        <>
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          {choices.length > 0 && left > 0 && (
            <div className="household-card-actions">
              <button
                type="button"
                className="secondary"
                disabled={locked}
                onClick={start}
              >
                {links.length
                  ? uiText("Count the rest for another household")
                  : uiText("Count as a household settle-up")}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
