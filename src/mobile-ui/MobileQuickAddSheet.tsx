import { Alert, Button, IconButton } from "@silsilalabs/ui";
import { sortByBudget } from "../offBudget";
import { isReadOnlyAccount } from "../accountOptionGroups";
import type { AttributedPersonalExpenseSave } from "../EditorModal";
import {
  buildAttributionPreview,
  buildCategoryPickerGroups,
  findOwnedCategory,
  type OwnedHouseholdData,
} from "../householdWorkspaces";
import type { LedgerScope, ScopeHousehold } from "../scope";
import { useSheetFocus } from "./useSheetFocus";
import { useEffect, useState } from "react";
import { Delete, SlidersHorizontal, WifiOff, X } from "lucide-react";
import {
  convertMinor,
  formatCurrency,
  formatCurrencyInput,
  getCurrencyDecimals,
  normalizeCurrencyCode,
  parseCurrencyMinor,
  type FxSource,
  type FxStatus,
} from "../currency";
import { CurrencyPicker } from "../CurrencyPicker";
import {
  accountCurrency,
  errorMessage,
  today,
  validateTransaction,
  type Kind,
  type Ledger,
  type Transaction,
} from "../domain";
import { fxRateService } from "../fxRates";
import { translateText as uiText } from "../i18n";
import {
  pickDefaultAccountId,
  readRememberedAccount,
  saveRememberedAccount,
  workspaceDefaultAccount,
  type QuickAddDraft,
} from "../quickAddLogic";
import { evaluateCalculatorExpression } from "./isMobileApkMode";
import { CATEGORY_EMPTY_LABELS, sortForPicker, sortPickerGroups } from "../categoryOptions";

const NUMPAD_KEYS = [
  "7",
  "8",
  "9",
  "÷",
  "4",
  "5",
  "6",
  "×",
  "1",
  "2",
  "3",
  "−",
  ".",
  "0",
  "⌫",
  "+",
] as const;

export function MobileQuickAddSheet({
  ledger,
  initialDraft,
  editingTx,
  busy,
  online,
  demo,
  onClose,
  onSave,
  onAddAccount,
  onOpenFullEditor,
  scope = "all",
  userId,
  households = [],
  ownedByHome = {},
  onSaveAttributedExpense,
}: {
  ledger: Ledger;
  initialDraft?: Partial<QuickAddDraft>;
  editingTx?: Transaction | null;
  busy: boolean;
  online: boolean;
  demo: boolean;
  onClose: () => void;
  onSave: (
    table: "transactions",
    value: Record<string, unknown>,
    id?: string,
  ) => Promise<void>;
  onAddAccount: () => void;
  onOpenFullEditor: (tx?: Transaction) => void;
  /** The Me / household switch, so a new entry starts on that workspace's account. */
  scope?: LedgerScope;
  userId?: string;
  households?: ScopeHousehold[];
  ownedByHome?: Record<string, OwnedHouseholdData>;
  /** Saves an expense filed under a household-owned category (same path as web quick add). */
  onSaveAttributedExpense?: (input: AttributedPersonalExpenseSave) => Promise<void>;
}) {
  const sheetRef = useSheetFocus(onClose);
  const [type, setType] = useState<Kind>(
    editingTx?.type ?? initialDraft?.type ?? "expense",
  );
  // Someone else's account shared with your household is read-only: only its
  // owner adds to it, so it is never offered here (unless it's the one being edited).
  const usableAccounts = ledger.accounts.filter(
    (a) =>
      a.id === editingTx?.account_id ||
      a.id === initialDraft?.accountId ||
      !isReadOnlyAccount(a, userId),
  );
  const [accountId, setAccountId] = useState<string>(
    () =>
      editingTx?.account_id ??
      pickDefaultAccountId(
        usableAccounts,
        initialDraft?.accountId ??
          workspaceDefaultAccount(usableAccounts, scope, userId, readRememberedAccount()),
      ),
  );
  const selectedAccount = ledger.accounts.find((a) => a.id === accountId);
  const accCurr = accountCurrency(selectedAccount);

  const [txCurrency, setTxCurrency] = useState<string>(() => {
    if (editingTx?.original_currency) {
      return normalizeCurrencyCode(editingTx.original_currency);
    }
    if (initialDraft?.currency) {
      return normalizeCurrencyCode(initialDraft.currency);
    }
    return accCurr;
  });

  const [expr, setExpr] = useState<string>(() => {
    if (editingTx) {
      const curr = normalizeCurrencyCode(editingTx.original_currency ?? accCurr);
      const rawMinor = editingTx.original_amount ?? editingTx.amount;
      return formatCurrencyInput(rawMinor, curr).replace(/\.0+$/, "");
    }
    if (initialDraft?.amount) return initialDraft.amount;
    return "0";
  });
  const [toAccountId, setToAccountId] = useState<string>(() => {
    if (editingTx?.to_account_id) return editingTx.to_account_id;
    const other = usableAccounts.find((a) => a.id !== accountId);
    return other?.id ?? "";
  });
  const [categoryId, setCategoryId] = useState<string>(
    editingTx?.category_id ?? initialDraft?.categoryId ?? "",
  );
  const [payee, setPayee] = useState<string>(
    editingTx?.payee ?? initialDraft?.payee ?? "",
  );
  const [date, setDate] = useState<string>(
    editingTx?.date ?? initialDraft?.date ?? today(),
  );
  const [fxRate, setFxRate] = useState<number | null>(null);
  const [fxRateDate, setFxRateDate] = useState<string>(date);
  const [fxSource, setFxSource] = useState<FxSource>("same_currency");
  const [fxStatus, setFxStatus] = useState<FxStatus>("exact");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const categoryGroups = sortPickerGroups(buildCategoryPickerGroups({
    account: selectedAccount,
    kind: type,
    hasSplits: Boolean(editingTx?.splits?.length),
    userId,
    legacyCategories: ledger.categories,
    households,
    ownedByHome,
    currentCategoryId: categoryId || null,
    translate: uiText,
  }));
  const selectedOwnedCategory =
    type === "expense"
      ? findOwnedCategory(categoryId, ownedByHome, ledger.categories)
      : undefined;
  const previousOwnedCategory = editingTx?.category_id
    ? findOwnedCategory(editingTx.category_id, ownedByHome, ledger.categories)
    : undefined;
  const attributionPreview =
    type === "expense"
      ? buildAttributionPreview(selectedOwnedCategory, selectedAccount, households)
      : null;
  // A household share can be part of the amount and the quick sheet has no
  // share control, so edits that touch one go to the full form.
  const needsFullFormForShare =
    Boolean(editingTx) && Boolean(selectedOwnedCategory || previousOwnedCategory);
  const ownedCategoryUnavailable =
    Boolean(selectedOwnedCategory) && !onSaveAttributedExpense;

  const activeCurrency = type === "transfer" ? accCurr : txCurrency;
  const decimals = getCurrencyDecimals(activeCurrency);
  const isForeign = type !== "transfer" && txCurrency !== accCurr;

  useEffect(() => {
    if (!isForeign) {
      setFxRate(1);
      setFxRateDate(date);
      setFxSource("same_currency");
      setFxStatus("exact");
      return;
    }
    let active = true;
    fxRateService
      .getRate(txCurrency, accCurr, date)
      .then((res) => {
        if (!active) return;
        setFxRate(res.rate);
        setFxRateDate(res.rateDate);
        setFxSource(res.source ?? "manual_rate");
        setFxStatus(res.status);
      })
      .catch(() => {
        if (!active) return;
        setFxRate(null);
        setFxSource("manual_rate");
        setFxStatus("estimated");
      });
    return () => {
      active = false;
    };
  }, [isForeign, txCurrency, accCurr, date]);

  const offlineLocked = !online && !demo;
  const evaluated = evaluateCalculatorExpression(expr);
  const hasOperator = /[+−×÷\-*/]/.test(expr.slice(1));
  const displayEvaluated =
    evaluated !== null && evaluated > 0
      ? evaluated.toLocaleString("en-US", {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        })
      : formatCurrencyInput(0, activeCurrency);

  let estAccountMinor: number | null = null;
  if (isForeign && evaluated !== null && evaluated > 0 && fxRate && fxRate > 0) {
    try {
      const origM = parseCurrencyMinor(evaluated.toFixed(decimals), txCurrency);
      estAccountMinor = convertMinor(origM, txCurrency, accCurr, fxRate);
    } catch {
      estAccountMinor = null;
    }
  }

  function handleSelectAccount(nextId: string) {
    const prevCurr = accCurr;
    setAccountId(nextId);
    const nextAcc = ledger.accounts.find((a) => a.id === nextId);
    const nextCurr = accountCurrency(nextAcc);
    if (txCurrency === prevCurr) {
      setTxCurrency(nextCurr);
    }
    if (toAccountId === nextId) {
      const other = usableAccounts.find((a) => a.id !== nextId);
      setToAccountId(other?.id ?? "");
    }
    // A household-owned category belongs to one workspace; drop it when the
    // new account can't use it.
    if (categoryId) {
      const nextGroups = buildCategoryPickerGroups({
        account: nextAcc,
        kind: type,
        hasSplits: Boolean(editingTx?.splits?.length),
        userId,
        legacyCategories: ledger.categories,
        households,
        ownedByHome,
        currentCategoryId: editingTx?.category_id ?? null,
        translate: uiText,
      });
      const stillOffered = nextGroups.some((g) =>
        g.categories.some((c) => c.id === categoryId),
      );
      if (!stillOffered && findOwnedCategory(categoryId, ownedByHome, ledger.categories)) {
        setCategoryId("");
      }
    }
  }

  function pressKey(key: string) {
    setError("");
    if (key === "⌫") {
      setExpr((prev) => (prev.length > 1 ? prev.slice(0, -1) : "0"));
      return;
    }
    const isOp = ["+", "−", "×", "÷"].includes(key);
    setExpr((prev) => {
      if (prev.length >= 18) return prev;
      if (isOp) {
        if (prev === "0") return prev;
        if (["+", "−", "×", "÷"].includes(prev[prev.length - 1])) {
          return prev.slice(0, -1) + key;
        }
        return prev + key;
      }
      if (key === ".") {
        if (decimals === 0) return prev;
        const lastPart = prev.split(/[+−×÷]/).pop() ?? "";
        if (lastPart.includes(".")) return prev;
        return prev + ".";
      }
      if (prev === "0") return key;
      return prev + key;
    });
  }

  async function handleSave() {
    setError("");
    if (offlineLocked) {
      setError(uiText("You're offline. Reconnect to save this transaction."));
      return;
    }
    if (evaluated === null || evaluated <= 0) {
      setError(uiText("Enter an amount greater than zero."));
      return;
    }
    if (!accountId) {
      setError(uiText("Choose an account."));
      return;
    }
    if (type === "transfer" && (!toAccountId || toAccountId === accountId)) {
      setError(uiText("Choose a different destination account."));
      return;
    }
    if (needsFullFormForShare) {
      setError(uiText("Open the full form to change an expense shared with your household."));
      return;
    }
    if (ownedCategoryUnavailable) {
      setError(uiText("Household categories need you to be signed in and online."));
      return;
    }
    try {
      const origMinor = parseCurrencyMinor(
        evaluated.toFixed(decimals),
        activeCurrency,
      );
      let accMinor = origMinor;
      let finalRate = 1;
      let finalSource: FxSource = "same_currency";
      let finalStatus: FxStatus = "exact";
      let toAmount: number | undefined;

      if (isForeign) {
        if (fxRate && fxRate > 0) {
          accMinor = convertMinor(origMinor, txCurrency, accCurr, fxRate);
          finalRate = fxRate;
          finalSource = fxSource;
          finalStatus = fxStatus;
        } else {
          accMinor = 0;
          finalRate = 1;
          finalSource = "manual_rate";
          finalStatus = "estimated";
        }
      } else if (type === "transfer" && toAccountId) {
        const destAcc = ledger.accounts.find((a) => a.id === toAccountId);
        const destCurr = accountCurrency(destAcc);
        if (destCurr !== accCurr) {
          const res = await fxRateService.getRate(accCurr, destCurr, date);
          if (res.rate && res.rate > 0) {
            toAmount = convertMinor(origMinor, accCurr, destCurr, res.rate);
            finalRate = res.rate;
            finalSource = res.source ?? "manual_rate";
            finalStatus = res.status;
          }
        }
      }

      const record: Omit<Transaction, "id"> = {
        type,
        amount: accMinor,
        ...(toAmount !== undefined ? { to_amount: toAmount } : {}),
        original_amount: origMinor,
        original_currency: activeCurrency,
        fx_rate: finalRate,
        fx_rate_date: fxRateDate || date,
        fx_source: finalSource,
        fx_status: finalStatus,
        account_id: accountId,
        to_account_id: type === "transfer" ? toAccountId : null,
        category_id: type === "transfer" ? null : categoryId || null,
        date,
        payee: payee.trim().slice(0, 120),
        notes: editingTx?.notes ?? "",
        ...(editingTx?.tags ? { tags: editingTx.tags } : {}),
      };
      if (
        !editingTx &&
        type === "expense" &&
        selectedOwnedCategory?.household_id &&
        onSaveAttributedExpense
      ) {
        if (!(accMinor > 0)) {
          throw new Error(`${uiText("Enter a valid amount in")} ${accCurr}.`);
        }
        saveRememberedAccount(accountId);
        setSaving(true);
        await onSaveAttributedExpense({
          accountId,
          amount: accMinor,
          date,
          payee: payee.trim().slice(0, 120),
          notes: "",
          tags: [],
          categoryId: selectedOwnedCategory.id,
          householdId: selectedOwnedCategory.household_id,
          // Like web quick add: the whole expense is shared. Partial shares are in the full form.
          shareAmount: selectedAccount?.household_owned ? null : accMinor,
          originalAmount: origMinor,
          originalCurrency: activeCurrency,
          fxRate: finalRate,
          fxRateDate: fxRateDate || date,
          fxSource: finalSource,
          fxStatus: finalStatus,
        });
        onClose();
        return;
      }
      validateTransaction(record, ledger);
      saveRememberedAccount(accountId);
      setSaving(true);
      await onSave("transactions", record, editingTx?.id);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  const renderCategoryChip = (cat: Ledger["categories"][number]) => {
    const selected = categoryId === cat.id;
    return (
      <button
        key={cat.id}
        type="button"
        className="m-qa-chip"
        style={
          selected
            ? {
                background: cat.color || "var(--m-accent)",
                color: "#ffffff",
                borderColor: "transparent",
              }
            : undefined
        }
        aria-pressed={selected}
        onClick={() => setCategoryId(cat.id)}
      >
        {cat.emoji ? (
          <span>{cat.emoji}</span>
        ) : (
          <span
            className="m-qa-dot"
            style={{ background: selected ? "#ffffff" : cat.color }}
          />
        )}
        <span>{cat.name}</span>
      </button>
    );
  };

  const kindClass =
    type === "income"
      ? "is-income"
      : type === "transfer"
        ? "is-transfer"
        : "is-expense";

  if (ledger.accounts.length === 0) {
    return (
      <div className="m-sheet-backdrop" role="presentation" onClick={onClose}>
        <div
          className="m-sheet"
          aria-label={uiText("Create an account first")}
          ref={sheetRef}
          role="dialog"
          aria-modal="true"
          onClick={(e) => e.stopPropagation()}
        >
          <IconButton
            icon={X}
            label={uiText("Close")}
            variant="ghost"
            size="sm"
            className="m-icon-circle"
            onClick={onClose}
          />
          <div style={{ fontSize: 17, fontWeight: 800 }}>
            {uiText("Create an account first")}
          </div>
          <p style={{ fontSize: 13, color: "var(--m-muted)" }}>
            {uiText(
              "Add at least one bank, card, or cash account before recording transactions.",
            )}
          </p>
          <Button
            variant="primary"
            fullWidth
            className="m-primary-btn"
            onClick={() => {
              onClose();
              onAddAccount();
            }}
          >
            {uiText("Add account")}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="m-qa-sheet"
      ref={sheetRef}
      role="dialog"
      aria-modal="true"
      aria-label={editingTx ? uiText("Edit transaction") : uiText("Add transaction")}
    >
      <h2 className="m-qa-title">{editingTx ? uiText("Edit transaction") : uiText("Add transaction")}</h2>
      <div className="m-qa-top">
        <IconButton
          icon={X}
          label={uiText("Close")}
          variant="ghost"
          size="sm"
          className="m-icon-circle"
          onClick={onClose}
        />

        <div className="m-qa-kinds" role="tablist">
          {(["expense", "income", "transfer"] as const).map((k) => {
            const active = type === k;
            const disabledTransfer = k === "transfer" && usableAccounts.length < 2;
            return (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={active}
                disabled={disabledTransfer}
                className={active ? `is-${k}` : ""}
                onClick={() => {
                  setType(k);
                  setError("");
                  if (k === "transfer" && (!toAccountId || toAccountId === accountId)) {
                    const other = usableAccounts.find((a) => a.id !== accountId);
                    setToAccountId(other?.id ?? "");
                  }
                }}
              >
                {k === "expense"
                  ? uiText("Expense")
                  : k === "income"
                    ? uiText("Income")
                    : uiText("Transfer")}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="m-icon-circle"
          aria-label={uiText("Full transaction form (splits, FX, receipt)")}
          title={uiText("Full form")}
          onClick={() => {
            onClose();
            onOpenFullEditor(editingTx ?? undefined);
          }}
        >
          <SlidersHorizontal size={16} />
        </button>
      </div>

      {/* Offline warning */}
      {offlineLocked && (
        <div className="m-alert-box is-error" style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8 }}>
          <WifiOff size={14} />
          <span>{uiText("Offline — reconnect to save")}</span>
        </div>
      )}

      {/* Big Amount Display + Payee + Date */}
      <div className="m-qa-display">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
          }}
        >
          <div className={`m-qa-amount-pill ${kindClass}`}>
            <span className="m-qa-amount-cur">{activeCurrency}</span>
            <span className="m-qa-amount-num m-num">{expr}</span>
          </div>
          {type !== "transfer" && (
            <div style={{ width: 92 }}>
              <CurrencyPicker
                value={txCurrency}
                compact
                disabled={busy}
                onChange={(nextCurr) => setTxCurrency(nextCurr)}
              />
            </div>
          )}
        </div>
        {hasOperator && evaluated !== null && (
          <div className="m-qa-expr-preview m-num">
            = {activeCurrency} {displayEvaluated}
          </div>
        )}
        {isForeign && (
          <div className="m-qa-expr-preview m-num">
            {estAccountMinor !== null
              ? `≈ ${formatCurrency(estAccountMinor, accCurr)}`
              : uiText("Rate unavailable — will ask to confirm")}
          </div>
        )}
        <div className="m-qa-meta-row">
          <label>{type === "transfer" ? uiText("Note") : uiText("Payee")}
          <input
            type="text"
            className="m-qa-payee-input"
            placeholder={
              type === "transfer"
                ? uiText("Transfer note (optional)")
                : uiText("Payee or merchant…")
            }
            value={payee}
            onChange={(e) => setPayee(e.target.value)}
          />
          </label>
          <label>{uiText("Date")}
          <input
            type="date"
            className="m-qa-date-input m-num"
            aria-label={uiText("Date")}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          </label>
        </div>
      </div>

      {/* Account + Category / To-Account horizontal chips */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div>
          <div className="m-qa-pick-label">
            {type === "transfer" ? uiText("From Account") : uiText("Account")}
          </div>
          <div className="m-hscroll">
            {sortByBudget(usableAccounts).map((acc) => {
              const selected = accountId === acc.id;
              return (
                <button
                  key={acc.id}
                  type="button"
                  className="m-qa-chip"
                  style={
                    selected
                      ? {
                          background: acc.color || "var(--m-accent)",
                          color: "#ffffff",
                          borderColor: "transparent",
                        }
                      : undefined
                  }
                  aria-pressed={selected}
                  onClick={() => handleSelectAccount(acc.id)}
                >
                  <span
                    className="m-qa-dot"
                    style={{ background: selected ? "#ffffff" : acc.color }}
                  />
                  <span>{acc.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {type === "transfer" ? (
          <div>
            <div className="m-qa-pick-label">{uiText("To Account")}</div>
            <div className="m-hscroll">
              {usableAccounts
                .filter((a) => a.id !== accountId)
                .map((acc) => {
                  const selected = toAccountId === acc.id;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      className="m-qa-chip"
                      style={
                        selected
                          ? {
                              background: acc.color || "var(--m-trf)",
                              color: "#ffffff",
                              borderColor: "transparent",
                            }
                          : undefined
                      }
                      aria-pressed={selected}
                      onClick={() => setToAccountId(acc.id)}
                    >
                      <span
                        className="m-qa-dot"
                        style={{ background: selected ? "#ffffff" : acc.color }}
                      />
                      <span>{acc.name}</span>
                    </button>
                  );
                })}
            </div>
          </div>
        ) : (
          <div>
            <div className="m-qa-pick-label">{uiText("Category")}</div>
            <div className="m-hscroll">
              <button
                type="button"
                className="m-qa-chip"
                style={
                  !categoryId
                    ? {
                        background: "var(--m-accent)",
                        color: "var(--m-accent-on)",
                        borderColor: "transparent",
                      }
                    : undefined
                }
                aria-pressed={!categoryId}
                onClick={() => setCategoryId("")}
              >
                {uiText(CATEGORY_EMPTY_LABELS.none)}
              </button>
              {(categoryGroups.length > 1 ? [] : categoryGroups[0]?.categories ?? sortForPicker(ledger.categories)).map(renderCategoryChip)}
            </div>
            {categoryGroups.length > 1 &&
              categoryGroups.map((group) => (
                <div key={group.id} className="m-qa-cat-group">
                  <div className="m-qa-pick-label">{group.label}</div>
                  <div className="m-hscroll">
                    {group.categories.map(renderCategoryChip)}
                  </div>
                </div>
              ))}
            {attributionPreview && (
              <Alert tone="info">
                <strong>
                  {uiText("Will be shared with")} {attributionPreview.householdName}
                </strong>{" "}
                {attributionPreview.showsCardName
                  ? `${uiText("Members see the amount, date, payee, category, and card name")} (${attributionPreview.accountName}).`
                  : uiText(
                      "Members see only the amount, date, payee, and category — never your card balance, private notes, or other transactions.",
                    )}
              </Alert>
            )}
            {needsFullFormForShare && (
              <Alert
                tone="info"
                action={
                  <Button
                    variant="text"
                    size="sm"
                    onClick={() => {
                      onClose();
                      onOpenFullEditor(editingTx ?? undefined);
                    }}
                  >
                    {uiText("Open full form")}
                  </Button>
                }
              >
                {uiText("This expense is shared with your household. Use the full form to change it.")}
              </Alert>
            )}
          </div>
        )}
      </div>

      {error && (
        <Alert tone="danger" style={{ marginTop: 8 }}>
          {error}
        </Alert>
      )}

      {/* Calculator Numpad + Save CTA */}
      <div>
        <div className="m-numpad" role="group" aria-label={uiText("Calculator keypad")}>
          {NUMPAD_KEYS.map((key) => {
            const isOp = ["+", "−", "×", "÷"].includes(key);
            return (
              <button
                key={key}
                type="button"
                className={`m-key ${isOp ? "is-op" : ""}`}
                aria-label={key === "⌫" ? uiText("Backspace") : key}
                onClick={() => pressKey(key)}
              >
                {key === "⌫" ? <Delete size={20} /> : key}
              </button>
            );
          })}
        </div>

        <Button
          variant={type === "expense" ? "danger" : "primary"}
          fullWidth
          loading={saving}
          className={`m-qa-save-btn ${kindClass}`}
          disabled={busy || saving || offlineLocked}
          onClick={() => void handleSave()}
        >
          {saving
            ? uiText("Saving…")
            : editingTx
              ? `${uiText("Save Changes")} · ${activeCurrency} ${displayEvaluated}`
              : `${uiText("Add")} ${
                  type === "expense"
                    ? uiText("Expense")
                    : type === "income"
                      ? uiText("Income")
                      : uiText("Transfer")
                } · ${activeCurrency} ${displayEvaluated}`}
        </Button>
      </div>
    </div>
  );
}

