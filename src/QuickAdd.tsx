import { AccountOptions } from "./AccountOptions";
import { isReadOnlyAccount } from "./accountOptionGroups";
import { translateText as uiText } from "./i18n";
import React, { useEffect, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  Download,
  Plus,
  RefreshCw,
  WifiOff,
  X,
} from "lucide-react";
import {
  computeImpliedRate,
  convertMinor,
  formatCurrency,
  formatCurrencyInput,
  formatFxRate,
  normalizeCurrencyCode,
  parseCurrencyMinor,
  type FxSource,
  type FxStatus,
} from "./currency";
import { CurrencyPicker } from "./CurrencyPicker";
import {
  accountCurrency,
  errorMessage,
  today,
  type Ledger,
  type Transaction,
} from "./domain";
import { collectLedgerTags } from "./enrichment";
import { fxRateService } from "./fxRates";
import { TagInput } from "./TagInput";
import {
  buildQuickAddTransaction,
  pickDefaultAccountId,
  quickAddDraftForEditor,
  pickTransferDestination,
  readRememberedAccount,
  saveRememberedAccount,
  type QuickAddDraft,
  type QuickAddKind,
} from "./quickAddLogic";
import { isHouseholdScope, type LedgerScope, type ScopeHousehold } from "./scope";
import {
  buildAttributionPreview,
  buildCategoryPickerGroups,
  findOwnedCategory,
  type OwnedHouseholdData,
} from "./householdWorkspaces";
import type { AttributedPersonalExpenseSave } from "./EditorModal";
import { CategoryOptions } from "./CategoryOptions";
import { CATEGORY_EMPTY_LABELS } from "./categoryOptions";

export function QuickAddModal({
  ledger,
  initialDraft,
  busy,
  online,
  demo,
  scope = "all",
  userId,
  households = [],
  ownedByHome = {},
  onClose,
  onSave,
  onSaveAttributedExpense,
  onAddAccount,
  onMoreDetails,
}: {
  ledger: Ledger;
  initialDraft?: Partial<QuickAddDraft>;
  busy: boolean;
  online: boolean;
  demo: boolean;
  scope?: LedgerScope;
  userId?: string;
  households?: ScopeHousehold[];
  ownedByHome?: Record<string, OwnedHouseholdData>;
  onClose: () => void;
  onSave: (
    table: "transactions",
    value: Record<string, unknown>,
  ) => Promise<void>;
  onSaveAttributedExpense?: (
    input: AttributedPersonalExpenseSave,
  ) => Promise<void>;
  onAddAccount: () => void;
  /** Opens the full editor with what is typed so far (notes, splits, sharing). */
  onMoreDetails?: (draft: Transaction) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);

  const [type, setType] = useState<QuickAddKind>(
    initialDraft?.type ?? "expense",
  );
  // Someone else's shared account is read-only here, so never start on one.
  const usableAccounts = ledger.accounts.filter(
    (a) => a.id === initialDraft?.accountId || !isReadOnlyAccount(a, userId),
  );
  const workspaceDefaultAccountId = (() => {
    if (initialDraft?.accountId) return initialDraft.accountId;
    if (isHouseholdScope(scope)) {
      const owned = usableAccounts.find(
        (a) => a.household_owned === true && a.household_id === scope,
      );
      if (owned) return owned.id;
      const shared = usableAccounts.find((a) => a.household_id === scope);
      if (shared) return shared.id;
    } else if (scope === "me") {
      const personal = usableAccounts.find(
        (a) => !a.household_owned && !a.household_id,
      );
      if (personal) return personal.id;
    }
    return readRememberedAccount();
  })();
  const initialAccountId = pickDefaultAccountId(
    usableAccounts,
    workspaceDefaultAccountId,
  );
  const initialAccCurrency = accountCurrency(
    ledger.accounts.find((a) => a.id === initialAccountId),
  );
  const [accountId, setAccountId] = useState(initialAccountId);
  const selectedAccount = ledger.accounts.find((a) => a.id === accountId);
  const accCurr = accountCurrency(selectedAccount);

  const [txCurrency, setTxCurrency] = useState(
    normalizeCurrencyCode(initialDraft?.currency ?? initialAccCurrency),
  );
  const [enteredAmount, setEnteredAmount] = useState(
    initialDraft?.amount ?? "",
  );
  const [accountAmountText, setAccountAmountText] = useState(
    initialDraft?.amount ?? "",
  );
  const [fxRateText, setFxRateText] = useState("1");
  const [fxRateDate, setFxRateDate] = useState(initialDraft?.date ?? today());
  const [fxSource, setFxSource] = useState<FxSource>("same_currency");
  const [fxStatus, setFxStatus] = useState<FxStatus>("exact");
  const [userEditedAccountAmount, setUserEditedAccountAmount] = useState(false);
  const [rateLoading, setRateLoading] = useState(false);

  const [categoryId, setCategoryId] = useState(initialDraft?.categoryId ?? "");
  const [payee, setPayee] = useState(initialDraft?.payee ?? "");
  const [date, setDate] = useState(initialDraft?.date ?? today());
  const [tags, setTags] = useState<string[]>([]);
  const [error, setError] = useState("");
  const tagSuggestions = collectLedgerTags(ledger);

  const isTransfer = type === "transfer";
  const isForeign = !isTransfer && txCurrency !== accCurr;
  const shownCurrency = isTransfer ? accCurr : txCurrency;
  const categoryGroups = buildCategoryPickerGroups({
    account: selectedAccount,
    kind: type,
    hasSplits: false,
    userId,
    legacyCategories: ledger.categories,
    households,
    ownedByHome,
    currentCategoryId: categoryId || null,
    translate: uiText,
  });
  const selectedOwnedCategory =
    type === "expense"
      ? findOwnedCategory(categoryId, ownedByHome, ledger.categories)
      : undefined;
  const quickPreview =
    type === "expense"
      ? buildAttributionPreview(
          selectedOwnedCategory,
          selectedAccount,
          households,
        )
      : null;

  const [toAccountId, setToAccountId] = useState(() =>
    pickTransferDestination(
      ledger.accounts,
      initialAccountId,
      initialDraft?.toAccountId,
    ),
  );
  const toAccount = ledger.accounts.find((a) => a.id === toAccountId);
  const toCurr = accountCurrency(toAccount);
  const crossCurrencyTransfer =
    isTransfer && Boolean(toAccount) && toCurr !== accCurr;
  const [toAmountText, setToAmountText] = useState(
    initialDraft?.toAmount ?? "",
  );
  const [userEditedToAmount, setUserEditedToAmount] = useState(false);
  // The rate is kept with the currency pair and date it was looked up for, so a
  // rate for one pair is never applied to another.
  const ratePair = `${accCurr}>${toCurr}@${date}`;
  const [toRate, setToRate] = useState<{ pair: string; rate: number } | null>(
    null,
  );
  // A received amount typed in one currency means nothing in another.
  const currencyPair = crossCurrencyTransfer ? `${accCurr}>${toCurr}` : "";
  const lastCurrencyPair = useRef(currencyPair);
  useEffect(() => {
    if (lastCurrencyPair.current === currencyPair) return;
    lastCurrencyPair.current = currencyPair;
    setToAmountText("");
    setUserEditedToAmount(false);
  }, [currencyPair]);

  // Suggest the received amount for a transfer between currencies.
  useEffect(() => {
    setToRate(null);
    if (!crossCurrencyTransfer) return;
    let active = true;
    fxRateService
      .getRate(accCurr, toCurr, date)
      .then((res) => {
        if (active && res.rate !== null && res.rate > 0)
          setToRate({ pair: ratePair, rate: res.rate });
      })
      .catch(() => {
        // No suggestion: the user types the received amount.
      });
    return () => {
      active = false;
    };
  }, [crossCurrencyTransfer, accCurr, toCurr, date, ratePair]);
  useEffect(() => {
    if (!crossCurrencyTransfer || userEditedToAmount) return;
    if (!toRate || toRate.pair !== ratePair) return;
    try {
      const fromMinor = parseCurrencyMinor(enteredAmount, accCurr);
      setToAmountText(
        fromMinor > 0
          ? formatCurrencyInput(
              convertMinor(fromMinor, accCurr, toCurr, toRate.rate),
              toCurr,
            )
          : "",
      );
    } catch {
      // Ignore partial typing.
    }
  }, [
    crossCurrencyTransfer,
    userEditedToAmount,
    toRate,
    ratePair,
    enteredAmount,
    accCurr,
    toCurr,
  ]);

  useEffect(() => {
    dialog.current?.showModal();
    amountRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!accountId && ledger.accounts.length > 0) {
      const nextId = pickDefaultAccountId(
        ledger.accounts,
        readRememberedAccount(),
      );
      setAccountId(nextId);
      const nextCurr = accountCurrency(
        ledger.accounts.find((a) => a.id === nextId),
      );
      if (!initialDraft?.currency) setTxCurrency(nextCurr);
    }
  }, [accountId, ledger.accounts, initialDraft?.currency]);

  // Fetch historical FX rate when transaction currency differs from account currency.
  useEffect(() => {
    if (!isForeign) {
      setFxRateText("1");
      setFxRateDate(date);
      setFxSource("same_currency");
      setFxStatus("exact");
      setUserEditedAccountAmount(false);
      setRateLoading(false);
      return;
    }
    let active = true;
    setRateLoading(true);
    fxRateService
      .getRate(txCurrency, accCurr, date)
      .then((res) => {
        if (!active) return;
        if (res.rate !== null && res.rate > 0) {
          setFxRateText(formatFxRate(res.rate));
          setFxRateDate(res.rateDate);
          setFxSource(res.source ?? "manual_rate");
          setFxStatus(res.status);
          if (!userEditedAccountAmount && enteredAmount.trim()) {
            try {
              const origMinor = parseCurrencyMinor(enteredAmount, txCurrency);
              const conv = convertMinor(
                origMinor,
                txCurrency,
                accCurr,
                res.rate,
              );
              setAccountAmountText(formatCurrencyInput(conv, accCurr));
            } catch {
              // Ignore partial input.
            }
          }
        } else {
          setFxRateText("");
          setFxSource("manual_rate");
          setFxStatus("estimated");
        }
      })
      .catch(() => {
        // Keep offline fallback state.
      })
      .finally(() => {
        if (active) setRateLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isForeign, txCurrency, accCurr, date]);

  // Keep estimated account amount synced when user types the original amount.
  useEffect(() => {
    if (!isForeign || userEditedAccountAmount) return;
    const rate = Number(fxRateText);
    if (!enteredAmount.trim() || !Number.isFinite(rate) || rate <= 0) {
      if (!enteredAmount.trim()) setAccountAmountText("");
      return;
    }
    try {
      const origMinor = parseCurrencyMinor(enteredAmount, txCurrency);
      const conv = convertMinor(origMinor, txCurrency, accCurr, rate);
      setAccountAmountText(formatCurrencyInput(conv, accCurr));
    } catch {
      // Ignore incomplete typing.
    }
  }, [
    enteredAmount,
    fxRateText,
    txCurrency,
    accCurr,
    isForeign,
    userEditedAccountAmount,
  ]);

  const offlineLocked = !online && !demo;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    if (offlineLocked) {
      setError("You're offline. Reconnect to save this transaction.");
      return;
    }
    try {
      if (!isForeign) {
        if (
          type === "expense" &&
          selectedOwnedCategory?.household_id &&
          onSaveAttributedExpense
        ) {
          const amountMinor = parseCurrencyMinor(enteredAmount, accCurr);
          if (!(amountMinor > 0)) {
            throw new Error("Enter an amount greater than zero.");
          }
          saveRememberedAccount(accountId);
          await onSaveAttributedExpense({
            accountId,
            amount: amountMinor,
            date,
            payee: payee.trim().slice(0, 120),
            notes: "",
            tags,
            categoryId: selectedOwnedCategory.id,
            householdId: selectedOwnedCategory.household_id,
            shareAmount: selectedAccount?.household_owned ? null : amountMinor,
            originalAmount: amountMinor,
            originalCurrency: accCurr,
            fxRate: 1,
            fxRateDate: date,
            fxSource: "same_currency",
            fxStatus: "exact",
          });
          onClose();
          return;
        }
        const record = buildQuickAddTransaction(
          {
            type,
            amount: enteredAmount,
            currency: accCurr,
            accountId,
            toAccountId: isTransfer ? toAccountId : undefined,
            toAmount: crossCurrencyTransfer ? toAmountText : undefined,
            categoryId,
            payee,
            date,
          },
          ledger,
        );
        saveRememberedAccount(accountId);
        await onSave("transactions", {
          ...record,
          ...(tags.length > 0 ? { tags } : {}),
        });
        onClose();
        return;
      }

      if (!enteredAmount.trim()) {
        throw new Error(`Enter the ${txCurrency} amount.`);
      }
      const origMinor = parseCurrencyMinor(enteredAmount, txCurrency);
      if (origMinor <= 0) {
        throw new Error("Enter an amount greater than zero.");
      }

      let accMinor = 0;
      let finalRate = Number(fxRateText);
      let finalSource: FxSource = fxSource;
      let finalStatus: FxStatus = fxStatus;

      if (accountAmountText.trim()) {
        accMinor = parseCurrencyMinor(accountAmountText, accCurr);
        if (userEditedAccountAmount && accMinor > 0) {
          finalRate = computeImpliedRate(
            origMinor,
            txCurrency,
            accMinor,
            accCurr,
          );
          finalSource = "user_confirmed";
          finalStatus = "exact";
        }
      } else if (Number.isFinite(finalRate) && finalRate > 0) {
        accMinor = convertMinor(origMinor, txCurrency, accCurr, finalRate);
      }

      if (!Number.isFinite(finalRate) || finalRate <= 0) {
        finalRate = 1;
        finalSource = "manual_rate";
        finalStatus = "estimated";
      }

      saveRememberedAccount(accountId);
      if (
        type === "expense" &&
        selectedOwnedCategory?.household_id &&
        onSaveAttributedExpense
      ) {
        if (!(accMinor > 0)) {
          throw new Error(`Enter a valid ${accCurr} amount.`);
        }
        await onSaveAttributedExpense({
          accountId,
          amount: accMinor,
          date,
          payee: payee.trim().slice(0, 120),
          notes: "",
          tags,
          categoryId: selectedOwnedCategory.id,
          householdId: selectedOwnedCategory.household_id,
          shareAmount: selectedAccount?.household_owned ? null : accMinor,
          originalAmount: origMinor,
          originalCurrency: txCurrency,
          fxRate: finalRate,
          fxRateDate: fxRateDate || date,
          fxSource: finalSource,
          fxStatus: finalStatus,
        });
        onClose();
        return;
      }
      await onSave("transactions", {
        type,
        amount: accMinor,
        original_amount: origMinor,
        original_currency: txCurrency,
        fx_rate: finalRate,
        fx_rate_date: fxRateDate || date,
        fx_source: finalSource,
        fx_status: finalStatus,
        account_id: accountId,
        to_account_id: null,
        category_id: categoryId || null,
        date,
        payee: payee.trim().slice(0, 120),
        notes: "",
        ...(tags.length > 0 ? { tags } : {}),
      });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  let estPreviewLabel = "";
  if (isForeign && accountAmountText.trim()) {
    try {
      const m = parseCurrencyMinor(accountAmountText, accCurr);
      estPreviewLabel = `${fxStatus === "estimated" ? "≈ " : ""}${formatCurrency(m, accCurr)}`;
    } catch {
      estPreviewLabel = "";
    }
  }

  return (
    <dialog
      ref={dialog}
      className="modal quick-add-modal"
      aria-labelledby="quick-add-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-head">
        <div>
          <span className="eyebrow">
            {uiText("QUICK ADD")} · {shownCurrency}
          </span>
          <h2 id="quick-add-title">{uiText("Add transaction")}</h2>
        </div>
        <button
          type="button"
          className="icon-button"
          aria-label={uiText("Close")}
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </div>

      {offlineLocked && (
        <div className="pwa-inline-notice" role="status">
          <WifiOff size={15} />
          <span>{uiText("You're offline — reconnect to save changes.")}</span>
        </div>
      )}

      {ledger.accounts.length === 0 ? (
        <div className="quick-add-empty">
          <p className="muted">
            {uiText(
              "Create an account first so {app} knows where this transaction belongs.",
            )}
          </p>
          <div className="modal-actions">
            <button type="button" className="secondary" onClick={onClose}>
              {uiText("Cancel")}
            </button>
            <button
              type="button"
              className="primary"
              disabled={offlineLocked}
              onClick={() => {
                onClose();
                onAddAccount();
              }}
            >
              {uiText("Add account")}
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="quick-add-form">
          <div
            className="quick-add-kinds"
            role="group"
            aria-label={uiText("Type")}
          >
            <button
              type="button"
              className={type === "expense" ? "active" : ""}
              onClick={() => setType("expense")}
            >
              <ArrowUpRight size={15} /> {uiText("Expense")}
            </button>
            <button
              type="button"
              className={type === "income" ? "active" : ""}
              onClick={() => setType("income")}
            >
              <ArrowDownLeft size={15} /> {uiText("Income")}
            </button>
            <button
              type="button"
              className={type === "transfer" ? "active" : ""}
              disabled={ledger.accounts.length < 2}
              title={
                ledger.accounts.length < 2
                  ? uiText("Add a second account to record a transfer.")
                  : undefined
              }
              onClick={() => {
                setType("transfer");
                setToAccountId((cur) =>
                  pickTransferDestination(ledger.accounts, accountId, cur),
                );
              }}
            >
              <ArrowLeftRight size={15} /> {uiText("Transfer")}
            </button>
          </div>

          <div className="form-row">
            <label style={{ flex: 2 }}>
              {uiText("Amount")} ({shownCurrency})
              <input
                ref={amountRef}
                required
                inputMode="decimal"
                name="amount"
                placeholder={formatCurrencyInput(0, shownCurrency)}
                value={enteredAmount}
                onChange={(e) => {
                  setEnteredAmount(e.target.value);
                  setUserEditedAccountAmount(false);
                }}
              />
            </label>
            {!isTransfer && (
              <div
                style={{
                  flex: 1,
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                }}
              >
                <span className="field-label">{uiText("Currency")}</span>
                <CurrencyPicker
                  value={txCurrency}
                  compact
                  disabled={busy}
                  onChange={(nextCurr) => {
                    setTxCurrency(nextCurr);
                    setUserEditedAccountAmount(false);
                  }}
                />
              </div>
            )}
          </div>

          {isForeign && (
            <div className="enrichment-section">
              <div className="enrichment-section-head">
                <span className="field-label">
                  {uiText("Charged to account")} ({accCurr})
                </span>
                <span className="muted small">
                  {rateLoading
                    ? uiText("Fetching rate…")
                    : estPreviewLabel ||
                      (fxRateText
                        ? `1 ${txCurrency} = ${fxRateText} ${accCurr}`
                        : uiText("Rate unavailable"))}
                </span>
              </div>
              <div className="form-row">
                <label>
                  {accCurr} {uiText("Amount")}
                  <input
                    inputMode="decimal"
                    placeholder={formatCurrencyInput(0, accCurr)}
                    value={accountAmountText}
                    disabled={busy}
                    onChange={(e) => {
                      const next = e.target.value;
                      setAccountAmountText(next);
                      setUserEditedAccountAmount(true);
                      try {
                        const origM = parseCurrencyMinor(
                          enteredAmount,
                          txCurrency,
                        );
                        const accM = parseCurrencyMinor(next, accCurr);
                        if (origM > 0 && accM > 0) {
                          setFxRateText(
                            formatFxRate(
                              computeImpliedRate(
                                origM,
                                txCurrency,
                                accM,
                                accCurr,
                              ),
                            ),
                          );
                          setFxSource("user_confirmed");
                          setFxStatus("exact");
                        }
                      } catch {
                        // Ignore partial typing.
                      }
                    }}
                  />
                </label>
                <label>
                  1 {txCurrency} = {accCurr}
                  <input
                    inputMode="decimal"
                    value={fxRateText}
                    disabled={busy}
                    onChange={(e) => {
                      setFxRateText(e.target.value);
                      setUserEditedAccountAmount(false);
                      setFxSource("manual_rate");
                    }}
                  />
                </label>
              </div>
              <p className="form-hint">
                {fxStatus === "estimated"
                  ? `Estimated from ${fxRateDate || date} rate. Edit the ${accCurr} amount above if you already know what your bank charged, or confirm it later.`
                  : `Confirmed amount in ${accCurr}.`}
              </p>
            </div>
          )}

          <div className="form-row">
            <label>
              {isTransfer ? uiText("From account") : uiText("Account")}
              <select
                name="account_id"
                value={accountId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  if (nextId === toAccountId) {
                    setToAccountId(
                      pickTransferDestination(ledger.accounts, nextId),
                    );
                  }
                  const prevAccCurr = accCurr;
                  setAccountId(nextId);
                  const nextAccCurr = accountCurrency(
                    ledger.accounts.find((a) => a.id === nextId),
                  );
                  if (txCurrency === prevAccCurr) {
                    setTxCurrency(nextAccCurr);
                  }
                  setUserEditedAccountAmount(false);
                }}
              >
                <AccountOptions
                  accounts={ledger.accounts}
                />
              </select>
            </label>
            {isTransfer ? (
              <label>
                {uiText("To account")}
                <select
                  name="to_account_id"
                  value={toAccountId}
                  onChange={(e) => {
                    setToAccountId(e.target.value);
                    setUserEditedToAmount(false);
                  }}
                >
                  <AccountOptions accounts={ledger.accounts} exclude={accountId} />
                </select>
              </label>
            ) : (
              <label>
                {uiText("Category")}
                <select
                  name="category_id"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                >
                  <option value="">{uiText(CATEGORY_EMPTY_LABELS.none)}</option>
                  {categoryGroups.length ? (
                    <CategoryOptions groups={categoryGroups} />
                  ) : (
                    <CategoryOptions categories={ledger.categories} />
                  )}
                </select>
              </label>
            )}
          </div>

          {quickPreview && (
            <div className="attribution-preview" role="status">
              <strong>
                {uiText("Will be shared with")} {quickPreview.householdName}
              </strong>
              <p className="muted small">
                {uiText(
                  "Stays on your personal card and counts once toward this household's budget under",
                )}{" "}
                <strong>{quickPreview.categoryName}</strong>.{" "}
                {quickPreview.showsCardName
                  ? `${uiText("Members see the amount, date, payee, category, and card name")} (${quickPreview.accountName}).`
                  : uiText(
                      "Members see only the amount, date, payee, and category — never your card balance, private notes, or other transactions.",
                    )}
              </p>
            </div>
          )}

          {crossCurrencyTransfer && (
            <div className="form-row">
              <label>
                {uiText("Amount received")} ({toCurr})
                <input
                  required
                  inputMode="decimal"
                  name="to_amount"
                  placeholder={formatCurrencyInput(0, toCurr)}
                  value={toAmountText}
                  disabled={busy}
                  onChange={(e) => {
                    setToAmountText(e.target.value);
                    setUserEditedToAmount(true);
                  }}
                />
              </label>
            </div>
          )}
          {isTransfer && (
            <p className="form-hint">
              {crossCurrencyTransfer
                ? uiText(
                    "Enter what the receiving account actually got. Both accounts update together, and transfers are left out of income and expenses.",
                  )
                : uiText(
                    "Both accounts update together. Transfers are left out of income and expenses.",
                  )}
            </p>
          )}

          <div className="form-row">
            <label>
              {uiText("Payee")}{" "}
              <span className="muted">{uiText("Optional")}</span>
              <input
                name="payee"
                maxLength={120}
                placeholder={uiText("e.g. Sample Store, Cafe")}
                value={payee}
                onChange={(e) => setPayee(e.target.value)}
              />
            </label>
            <label>
              {uiText("Date")}
              <input
                required
                type="date"
                name="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
          </div>

          <div className="field-block">
            <span className="field-label">
              {uiText("Tags")}{" "}
              <span className="muted">{uiText("Optional")}</span>
            </span>
            <TagInput
              tags={tags}
              onChange={setTags}
              suggestions={tagSuggestions}
              disabled={busy}
            />
          </div>

          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}

          <div className="modal-actions">
            {onMoreDetails && (
              <button
                type="button"
                className="secondary modal-actions-lead"
                disabled={busy}
                onClick={() =>
                  onMoreDetails(
                    quickAddDraftForEditor(
                      {
                        type,
                        amount: enteredAmount,
                        currency: isTransfer ? accCurr : txCurrency,
                        accountId,
                        toAccountId: isTransfer ? toAccountId : undefined,
                        toAmount: crossCurrencyTransfer ? toAmountText : undefined,
                        foreign: isForeign
                          ? {
                              accountAmount: accountAmountText,
                              rate: Number(fxRateText),
                              rateDate: fxRateDate || date,
                              source: fxSource,
                              status: fxStatus,
                              accountAmountEdited: userEditedAccountAmount,
                            }
                          : undefined,
                        categoryId,
                        payee,
                        date,
                        tags,
                      },
                      ledger,
                    ),
                  )
                }
              >
                {uiText("More details")}
              </button>
            )}
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={onClose}
            >
              {uiText("Cancel")}
            </button>
            <button
              type="submit"
              className="primary"
              disabled={busy || offlineLocked}
            >
              {busy
                ? uiText("Saving…")
                : offlineLocked
                  ? uiText("Offline")
                  : type === "income"
                    ? uiText("Add income")
                    : type === "transfer"
                      ? uiText("Add transfer")
                      : uiText("Add expense")}
              <Check size={16} />
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}

export function QuickAddFab({
  disabled,
  onClick,
}: {
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="quick-add-fab"
      data-tour="quick-add"
      aria-label={uiText("Quick add transaction")}
      title={uiText("Quick add transaction (N)")}
      disabled={disabled}
      onClick={onClick}
    >
      <Plus size={22} />
    </button>
  );
}

export function PwaBanners({
  online,
  demo,
  updateAvailable,
  onApplyUpdate,
  canInstall,
  onInstall,
}: {
  online: boolean;
  demo: boolean;
  updateAvailable: boolean;
  onApplyUpdate: () => void;
  canInstall: boolean;
  onInstall: () => void;
}) {
  if (online && !updateAvailable && !canInstall) return null;

  return (
    <div className="pwa-banners">
      {!online && (
        <div className="pwa-banner pwa-banner-offline" role="status">
          <span>
            <WifiOff size={15} />
            {demo
              ? uiText("You're offline. Demo workspace changes stay in memory.")
              : uiText(
                  "You're offline. Viewing cached app shell — saving changes is paused until you reconnect.",
                )}
          </span>
        </div>
      )}
      {updateAvailable && (
        <div className="pwa-banner pwa-banner-update" role="status">
          <span>
            <RefreshCw size={15} />{" "}
            {uiText("A new version of {app} is ready.")}{" "}
          </span>
          <button type="button" onClick={onApplyUpdate}>
            {uiText("Update now")}
          </button>
        </div>
      )}
      {canInstall && online && !updateAvailable && (
        <div className="pwa-banner pwa-banner-install">
          <span>
            <Download size={15} />{" "}
            {uiText(
              "Install {app} for faster access and quick-add shortcuts.",
            )}{" "}
          </span>
          <button type="button" onClick={onInstall}>
            {uiText("Install app")}
          </button>
        </div>
      )}
    </div>
  );
}
