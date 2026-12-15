import { useEffect, useMemo, useState } from "react";
import { AccountOptions } from "./AccountOptions";
import { parseCurrencyMinor, formatCurrencyInput, mainCurrency } from "./currency";
import {
  errorMessage,
  money,
  type Account,
  type Category,
  type Household,
  type HouseholdExpense,
  type HouseholdMember,
  type HouseholdSettleMode,
  type HouseholdSettlement,
} from "./domain";
import type { ExpenseSharesInput, SettleHouseholdInput } from "./backendTypes";
import { confirmDialog } from "./dialogStore";
import { translateText as uiText } from "./i18n";
import { oweLine, overpaidLine } from "./householdPhrases";
import {
  hasCustomShares,
  openExpenses,
  sharesRequest,
  reimburseBalances,
  needsConvertedTotal,
  splitDebts,
  type HouseholdBalances,
  type ReimburseBalance,
} from "./sharedExpenses";

/**
 * Shared expenses for one household: who owes whom (by paying account when
 * names are shared), the latest shared expenses, and settling up.
 */
export function SharedExpensesPanel({
  household,
  members,
  userId,
  accounts,
  categories,
  expenses,
  settlements,
  canEdit,
  isOwner,
  disabled,
  memberLabel,
  onSettle,
  onDeleteSettlement,
  onSetSettleMode,
  loadBalances,
  onSetExpenseShares,
}: {
  household: Household;
  /** Active members of this household. */
  members: HouseholdMember[];
  userId: string;
  accounts: Account[];
  categories: Category[];
  expenses: HouseholdExpense[];
  settlements: HouseholdSettlement[];
  canEdit: boolean;
  isOwner: boolean;
  disabled: boolean;
  memberLabel: (userId: string | null) => string;
  onSettle?: (input: SettleHouseholdInput) => Promise<void>;
  onDeleteSettlement?: (id: string, removeTransfer?: boolean) => Promise<void>;
  onSetSettleMode?: (mode: HouseholdSettleMode) => Promise<void>;
  /** Server totals in the household's currency (null on older servers). */
  loadBalances?: (householdId: string) => Promise<HouseholdBalances | null>;
  /** Choose who shares one expense; null goes back to the usual split. */
  onSetExpenseShares?: (
    expenseId: string,
    shares: ExpenseSharesInput | null,
  ) => Promise<void>;
}) {
  const mode: HouseholdSettleMode = household.settle_mode ?? "reimburse";
  const memberIds = members
    .map((m) => m.user_id)
    .filter((id): id is string => !!id);
  const balances = useMemo(
    () => reimburseBalances(household.id, expenses, settlements),
    [household.id, expenses, settlements],
  );
  const debts = useMemo(
    () =>
      splitDebts(
        household.id,
        memberIds,
        expenses,
        settlements,
        household.split ?? {},
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [household.id, memberIds.join(","), expenses, settlements, household.split],
  );
  // Totals across currencies come from the server, which converts with the
  // stored exchange rates. Refetch whenever the expenses or settle-ups change.
  const [serverBalances, setServerBalances] =
    useState<HouseholdBalances | null>(null);
  useEffect(() => {
    if (!loadBalances) return;
    let live = true;
    loadBalances(household.id)
      .then((b) => {
        if (live) setServerBalances(b);
      })
      .catch(() => {
        if (live) setServerBalances(null);
      });
    return () => {
      live = false;
    };
  }, [loadBalances, household.id, expenses, settlements, household.settle_mode]);
  const converted =
    serverBalances && serverBalances.householdId === household.id && needsConvertedTotal(serverBalances)
      ? serverBalances
      : null;
  const missingRates = converted
    ? [...new Set(converted.people.flatMap((p) => p.missing))].sort()
    : [];
  const recent = useMemo(
    () => openExpenses(household.id, expenses).slice(0, 8),
    [household.id, expenses],
  );
  const recentSettlements = settlements
    .filter((s) => s.household_id === household.id)
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
    .slice(0, 5);
  const categoryName = (id: string | null) =>
    categories.find((c) => c.id === id)?.name ?? "";

  // Pay back from an account the household owns, or one of yours you shared:
  // another member's shared card is theirs to move money from.
  const homeAccounts = accounts.filter(
    (a) =>
      a.household_id === household.id &&
      (a.household_owned || a.user_id === userId),
  );
  const myAccounts = accounts.filter(
    (a) => !a.household_owned && (!a.user_id || a.user_id === userId),
  );

  const [settling, setSettling] = useState<{
    currency: string;
    forAccountId: string;
    amountText: string;
    fromAccountId: string;
    toAccountId: string;
    toUser: string;
  } | null>(null);
  const [sharing, setSharing] = useState<{
    expense: HouseholdExpense;
    exact: boolean;
    rows: { userId: string; included: boolean; amountText: string }[];
  } | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");

  // A settle-up transfer only moves money between accounts in its currency.
  const inCurrency = (list: typeof accounts, currency: string) =>
    list.filter((a) => (a.currency || mainCurrency()) === currency);

  function startSettle(currency: string, amount: number, forAccountId = "") {
    setError("");
    const from = inCurrency(homeAccounts, currency);
    const to = inCurrency(myAccounts, currency);
    setSettling({
      currency,
      forAccountId,
      amountText: formatCurrencyInput(Math.max(0, amount), currency),
      fromAccountId: from[0]?.id ?? "",
      toAccountId:
        forAccountId && to.some((a) => a.id === forAccountId)
          ? forAccountId
          : (to[0]?.id ?? ""),
      toUser: "",
    });
  }

  async function submitSettle() {
    if (!settling || !onSettle) return;
    setError("");
    setWorking(true);
    try {
      const amount = parseCurrencyMinor(settling.amountText, settling.currency);
      if (!(amount > 0)) throw new Error(uiText("Enter an amount to settle."));
      const transfer =
        mode === "reimburse" && settling.fromAccountId && settling.toAccountId;
      await onSettle({
        householdId: household.id,
        amount,
        currency: settling.currency,
        ...(mode === "split"
          ? { toUser: settling.toUser || null }
          : { forAccountId: settling.forAccountId || null }),
        ...(transfer
          ? {
              fromAccountId: settling.fromAccountId,
              toAccountId: settling.toAccountId,
            }
          : {}),
      });
      setSettling(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setWorking(false);
    }
  }

  // Undo keeps the transfer unless they choose to remove it: the money may
  // really have moved between the accounts.
  async function undoSettlement(s: HouseholdSettlement) {
    if (!onDeleteSettlement) return;
    // A transfer counted from Activity was there first: unlinking keeps it.
    if (s.linked_transfer) {
      const unlink = await confirmDialog({
        title: uiText("Stop counting this transfer?"),
        message: uiText(
          "The transfer stays as it is. The household balance goes back to how it was before.",
        ),
        confirmLabel: uiText("Unlink"),
      });
      if (unlink) await onDeleteSettlement(s.id, false);
      return;
    }
    const ok = await confirmDialog({
      title: uiText("Undo this settle-up?"),
      message: uiText("Balances go back to how they were before it."),
      confirmLabel: uiText("Undo"),
    });
    if (!ok) return;
    const removeTransfer = s.transaction_id
      ? await confirmDialog({
          title: uiText("Remove the transfer too?"),
          message: uiText(
            "This settle-up also recorded a transfer between accounts. Keep it if the money really moved.",
          ),
          confirmLabel: uiText("Remove transfer"),
          cancelLabel: uiText("Keep transfer"),
          tone: "danger",
        })
      : false;
    await onDeleteSettlement(s.id, removeTransfer);
  }

  function startSharing(e: HouseholdExpense) {
    setError("");
    setSettling(null);
    const people = [...memberIds];
    if (e.paid_by && !people.includes(e.paid_by)) people.push(e.paid_by);
    for (const part of e.shares ?? []) {
      if (part.user_id && !people.includes(part.user_id)) people.push(part.user_id);
    }
    const parts = new Map((e.shares ?? []).map((p) => [p.user_id, p.amount]));
    const exact = hasCustomShares(e, memberIds) && (e.shares ?? []).length > 1 &&
      new Set((e.shares ?? []).map((p) => p.amount)).size > 1;
    setSharing({
      expense: e,
      exact,
      rows: people.map((id) => ({
        userId: id,
        included: e.shares?.length ? parts.has(id) : memberIds.includes(id),
        amountText: formatCurrencyInput(parts.get(id) ?? 0, e.currency),
      })),
    });
  }

  async function submitSharing(reset = false) {
    if (!sharing || !onSetExpenseShares) return;
    setError("");
    const e = sharing.expense;
    let shares: ExpenseSharesInput | null = null;
    if (!reset) {
      const parse = (t: string) => {
        try {
          return parseCurrencyMinor(t || "0", e.currency);
        } catch {
          return null;
        }
      };
      const request = sharesRequest(
        e.amount,
        sharing.rows.map((r) => ({
          userId: r.userId,
          included: r.included,
          amount: sharing.exact ? parse(r.amountText) : null,
        })),
        sharing.exact,
      );
      if (!request.ok) {
        setError(
          request.reason === "nobody"
            ? uiText("Choose at least one person to share this expense.")
            : request.reason === "amount"
              ? uiText("Enter an amount for each person, or untick them.")
              : `${uiText("The amounts add up to")} ${money(request.sum ?? 0, e.currency)}. ${uiText("They need to add up to")} ${money(e.amount, e.currency)}.`,
        );
        return;
      }
      shares = request.shares;
    }
    setWorking(true);
    try {
      await onSetExpenseShares(e.id, shares);
      setSharing(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setWorking(false);
    }
  }

  const myBalances = balances.filter((b) => b.userId === userId);
  const busy = disabled || working;

  function balanceLine(person: string, amount: number, currency: string) {
    const who = person === userId ? uiText("you") : memberLabel(person);
    return amount > 0
      ? `${household.name} ${uiText("owes")} ${who} ${money(amount, currency)}`
      : `${overpaidLine(person, userId, memberLabel, uiText)} ${money(-amount, currency)} ${uiText("too much")}`;
  }

  return (
    <div className="shared-expenses">
      <div className="household-section-label">{uiText("Shared expenses")}</div>
      {isOwner && onSetSettleMode && (
        <div
          className="segmented"
          role="group"
          aria-label={uiText("How shared expenses are settled")}
        >
          {(["reimburse", "split"] as const).map((m) => (
            <button
              key={m}
              type="button"
              disabled={busy}
              aria-pressed={mode === m}
              className={`segmented-btn ${mode === m ? "active" : ""}`}
              onClick={() => void onSetSettleMode(m)}
            >
              {m === "reimburse"
                ? uiText("Household pays back")
                : uiText("Split between members")}
            </button>
          ))}
        </div>
      )}

      {mode === "reimburse" ? (
        balances.length ? (
          <div className="household-list">
            {balances.map((b) => (
              <div className="shared-balance" key={`${b.userId}|${b.currency}`}>
                <div className="shared-balance-head">
                  <strong>{balanceLine(b.userId, b.amount, b.currency)}</strong>
                  {b.userId === userId &&
                    b.amount > 0 &&
                    canEdit &&
                    onSettle && (
                      <button
                        type="button"
                        className="secondary"
                        disabled={busy}
                        onClick={() => startSettle(b.currency, b.amount)}
                      >
                        {uiText("Settle up")}
                      </button>
                    )}
                </div>
                {b.byAccount.length > 1 ||
                (b.byAccount.length === 1 && b.byAccount[0].accountId) ? (
                  <ul className="shared-balance-parts">
                    {b.byAccount.map((part) => (
                      <li key={part.accountId ?? "personal"}>
                        <span>{part.label ?? uiText("Personal account")}</span>
                        <span className="num">
                          {money(part.amount, b.currency)}
                        </span>
                        {b.userId === userId &&
                          part.accountId &&
                          canEdit &&
                          onSettle && (
                            <button
                              type="button"
                              className="text-button"
                              disabled={busy}
                              onClick={() =>
                                startSettle(
                                  b.currency,
                                  part.amount,
                                  part.accountId ?? "",
                                )
                              }
                            >
                              {uiText("Settle this")}
                            </button>
                          )}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ))}
          </div>
        ) : (
          <p className="muted small">{uiText("All settled up.")}</p>
        )
      ) : debts.length ? (
        <div className="household-list">
          {debts.map((d) => (
            <div
              className="shared-balance"
              key={`${d.from}|${d.to}|${d.currency}`}
            >
              <div className="shared-balance-head">
                <strong>
                  {oweLine(d.from, d.to, userId, memberLabel, uiText)}{" "}
                  {money(d.amount, d.currency)}
                </strong>
                {d.from === userId && canEdit && onSettle && (
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy}
                    onClick={() => {
                      startSettle(d.currency, d.amount);
                      setSettling((s) => (s ? { ...s, toUser: d.to } : s));
                    }}
                  >
                    {uiText("Settle up")}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="muted small">{uiText("All settled up.")}</p>
      )}


      {converted && (
        <div className="household-list">
          <div className="household-section-label">
            {uiText("In")} {converted.currency}
          </div>
          {converted.mode === "split" ? (
            converted.debts.length ? (
              converted.debts.map((d) => (
                <div className="shared-balance" key={`total|${d.from}|${d.to}`}>
                  <div className="shared-balance-head">
                    <strong>
                      {oweLine(d.from, d.to, userId, memberLabel, uiText)}{" "}
                      {money(d.amount, d.currency)}
                    </strong>
                  </div>
                </div>
              ))
            ) : (
              <p className="muted small">{uiText("All settled up.")}</p>
            )
          ) : (
            converted.people
              .filter((p) => p.total !== 0)
              .map((p) => (
                <div className="shared-balance" key={`total|${p.userId}`}>
                  <div className="shared-balance-head">
                    <strong>
                      {balanceLine(p.userId, p.total, converted.currency)}
                    </strong>
                  </div>
                </div>
              ))
          )}
          {missingRates.length > 0 && (
            <p className="muted small">
              {uiText("No exchange rate yet for")} {missingRates.join(", ")}.{" "}
              {uiText("Those amounts are left out of this total and shown in their own currency above.")}
            </p>
          )}
        </div>
      )}

      {settling && (
        <div className="household-leave-panel">
          <label>
            {uiText("Amount")} ({settling.currency})
            <input
              inputMode="decimal"
              value={settling.amountText}
              onChange={(e) =>
                setSettling({ ...settling, amountText: e.target.value })
              }
            />
          </label>
          {mode === "reimburse" ? (
            <>
              <label>
                {uiText("Paid from")}
                <select
                  value={settling.fromAccountId}
                  onChange={(e) =>
                    setSettling({ ...settling, fromAccountId: e.target.value })
                  }
                >
                  <option value="">
                    {uiText("No transfer, just record it")}
                  </option>
                  <AccountOptions accounts={inCurrency(homeAccounts, settling.currency)} />
                </select>
              </label>
              {settling.fromAccountId && (
                <label>
                  {uiText("Into")}
                  <select
                    value={settling.toAccountId}
                    onChange={(e) =>
                      setSettling({ ...settling, toAccountId: e.target.value })
                    }
                  >
                    <AccountOptions accounts={inCurrency(myAccounts, settling.currency)} />
                  </select>
                </label>
              )}
            </>
          ) : (
            <label>
              {uiText("Paid to")}
              <select
                value={settling.toUser}
                onChange={(e) =>
                  setSettling({ ...settling, toUser: e.target.value })
                }
              >
                <option value="">{uiText("Choose a member")}</option>
                {[
                  ...new Set([
                    ...memberIds,
                    // Former members you still owe can be paid too.
                    ...debts.filter((d) => d.from === userId).map((d) => d.to),
                  ]),
                ]
                  .filter((id) => id !== userId)
                  .map((id) => (
                    <option key={id} value={id}>
                      {memberLabel(id)}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <p className="muted small">
            {uiText(
              "Already moved the money? Open that transfer in Activity and count it as a settle-up there, so it isn't recorded twice.",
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
              disabled={busy}
              onClick={() => void submitSettle()}
            >
              {uiText("Record settle-up")}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={working}
              onClick={() => setSettling(null)}
            >
              {uiText("Cancel")}
            </button>
          </div>
        </div>
      )}

      {myBalances.length === 0 && recent.length === 0 && (
        <p className="muted small">
          {uiText(
            "Share an expense from one of your own accounts and it shows here. The household sees the date, payee, shared amount and category, never your account's other activity.",
          )}
        </p>
      )}

      {sharing && (
        <div className="household-leave-panel">
          <strong>
            {sharing.expense.payee || uiText("Expense")} ·{" "}
            {money(sharing.expense.amount, sharing.expense.currency)}
          </strong>
          <div
            className="segmented"
            role="group"
            aria-label={uiText("How this expense is split")}
          >
            {[false, true].map((exact) => (
              <button
                key={String(exact)}
                type="button"
                disabled={busy}
                aria-pressed={sharing.exact === exact}
                className={`segmented-btn ${sharing.exact === exact ? "active" : ""}`}
                onClick={() => setSharing({ ...sharing, exact })}
              >
                {exact ? uiText("Exact amounts") : uiText("Split evenly")}
              </button>
            ))}
          </div>
          {sharing.rows.map((r, i) => (
            <label className="household-share-row" key={r.userId}>
              <input
                type="checkbox"
                checked={r.included}
                disabled={busy}
                onChange={(ev) =>
                  setSharing({
                    ...sharing,
                    rows: sharing.rows.map((x, j) =>
                      j === i ? { ...x, included: ev.target.checked } : x,
                    ),
                  })
                }
              />
              <span>{r.userId === userId ? uiText("You") : memberLabel(r.userId)}</span>
              {sharing.exact && r.included && (
                <input
                  inputMode="decimal"
                  aria-label={`${uiText("Amount")} (${sharing.expense.currency})`}
                  value={r.amountText}
                  disabled={busy}
                  onChange={(ev) =>
                    setSharing({
                      ...sharing,
                      rows: sharing.rows.map((x, j) =>
                        j === i ? { ...x, amountText: ev.target.value } : x,
                      ),
                    })
                  }
                />
              )}
            </label>
          ))}
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          <div className="household-card-actions">
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => void submitSharing()}
            >
              {uiText("Save changes")}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => void submitSharing(true)}
            >
              {uiText("Use the usual split")}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={working}
              onClick={() => setSharing(null)}
            >
              {uiText("Cancel")}
            </button>
          </div>
        </div>
      )}

      {recent.length > 0 && (
        <div className="household-list">
          <div className="household-section-label household-subhead">
            {uiText("Latest shared expenses")}
          </div>
          {recent.map((e) => (
            <div className="household-member-row" key={e.id}>
              <div className="household-member-info">
                <span className="household-member-name">
                  {e.payee || uiText("Expense")}
                </span>
                <span className="muted small">
                  {e.date} ·{" "}
                  {e.paid_by === userId
                    ? uiText("you")
                    : memberLabel(e.paid_by)}
                  {" · "}
                  {e.paid_from_label ?? uiText("Personal account")}
                  {e.category_id ? ` · ${categoryName(e.category_id)}` : ""}
                </span>
                {mode === "split" && hasCustomShares(e, memberIds) && (
                  <span className="muted small">
                    {uiText("Shared by")}{" "}
                    {(e.shares ?? [])
                      .map(
                        (p) =>
                          `${p.user_id === userId ? uiText("you") : memberLabel(p.user_id)} ${money(p.amount, e.currency)}`,
                      )
                      .join(" · ")}
                  </span>
                )}
              </div>
              <div className="household-member-actions">
                <span className="num">{money(e.amount, e.currency)}</span>
                {mode === "split" &&
                  canEdit &&
                  onSetExpenseShares &&
                  (e.paid_by === userId || isOwner) && (
                    <button
                      type="button"
                      className="text-button"
                      disabled={busy}
                      onClick={() => startSharing(e)}
                    >
                      {uiText("Who shares this")}
                    </button>
                  )}
              </div>
            </div>
          ))}
        </div>
      )}

      {recentSettlements.length > 0 && (
        <div className="household-list">
          <div className="household-section-label household-subhead">
            {uiText("Settle-ups")}
          </div>
          {recentSettlements.map((s) => (
            <div className="household-member-row" key={s.id}>
              <div className="household-member-info">
                <span className="household-member-name">
                  {s.from_user
                    ? uiText("{payer} paid {payee}")
                        .replace("{payer}", s.from_user === userId ? uiText("You") : memberLabel(s.from_user))
                        .replace("{payee}", s.to_user === userId ? uiText("you") : memberLabel(s.to_user))
                    : uiText("{household} paid {payee} back")
                        .replace("{household}", household.name)
                        .replace("{payee}", s.to_user === userId ? uiText("you") : memberLabel(s.to_user))}
                </span>
                <span className="muted small">
                  {s.date}
                  {s.linked_transfer
                    ? ` · ${uiText("Counted from a transfer in Activity")}`
                    : ""}
                </span>
              </div>
              <div className="household-member-actions">
                <span className="num">{money(s.amount, s.currency)}</span>
                {s.created_by === userId && onDeleteSettlement && (
                  <button
                    type="button"
                    className="text-button"
                    disabled={busy}
                    onClick={() => void undoSettlement(s)}
                  >
                    {s.linked_transfer ? uiText("Unlink") : uiText("Undo")}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
