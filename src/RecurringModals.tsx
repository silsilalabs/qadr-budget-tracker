import { AccountOptions } from "./AccountOptions";
import { backend } from "./client";
import { translateText as uiText } from "./i18n";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  Link2,
  Plus,
  Search,
  Unlink,
  X,
} from "lucide-react";
import {
  formatCurrencyInput,
  normalizeCurrencyCode,
  parseCurrencyMinor,
} from "./currency.ts";
import { CurrencyPicker } from "./CurrencyPicker";
import {
  accountCurrency,
  errorMessage,
  minor,
  money,
  today,
  type Ledger,
  type RecurringAmountType,
  type RecurringFrequency,
  type RecurringKind,
  type RecurringOccurrenceRecord,
  type RecurringSchedule,
  type RecurringStatus,
  type Transaction,
} from "./domain.ts";
import {
  MAX_RECURRING_DATE,
  MIN_RECURRING_DATE,
  buildConfirmTransaction,
  LOAN_EXPENSE_HISTORY_REASON,
  matchesLoanExpenseHistory,
  matchesRecurringTransfer,
  recurringPaymentHistoryDate,
  validateOccurrenceConfirmation,
  validateRecurringSchedule,
} from "./recurring.ts";
import {
  isLoanExpenseHistorySchedule,
  recurringTransferHistoryCandidates,
  unambiguousTransferHistoryIds,
  type RecurringTransferHistoryCandidate,
} from "./recurringTransferHistory";
import { formatFullDate } from "./RecurringView";
import { CategoryOptions } from "./CategoryOptions";
import { CATEGORY_EMPTY_LABELS } from "./categoryOptions";
import { currencyForAccount } from "./amountCurrency.ts";

export function RecurringEditorModal({
  item,
  initialDraft,
  allowTransfer = false,
  ledger,
  concealed,
  busy,
  onClose,
  onSave,
  onUnlinkOccurrence,
}: {
  item?: RecurringSchedule;
  initialDraft?: Partial<Omit<RecurringSchedule, "id">>;
  allowTransfer?: boolean;
  ledger: Ledger;
  concealed: (v: number, currency?: string) => string;
  busy: boolean;
  onClose: () => void;
  onSave: (value: Omit<RecurringSchedule, "id">, id?: string) => Promise<void>;
  onUnlinkOccurrence: (occurrenceId: string) => void;
}) {
  const [kind, setKind] = useState<RecurringKind>(
    item?.type ?? initialDraft?.type ?? "expense",
  );
  const [amountType, setAmountType] = useState<RecurringAmountType>(
    item?.amount_type ?? initialDraft?.amount_type ?? "fixed",
  );
  const defaultAccountId =
    item?.account_id ?? initialDraft?.account_id ?? ledger.accounts[0]?.id ?? "";
  const [accountId, setAccountId] = useState(defaultAccountId);
  const sourceCurrency = accountCurrency(ledger.accounts.find((a) => a.id === accountId));
  const [scheduleCurrency, setScheduleCurrency] = useState<string>(() =>
    normalizeCurrencyCode(
      item?.currency ??
        initialDraft?.currency ??
        accountCurrency(ledger.accounts.find((a) => a.id === defaultAccountId)),
    ),
  );
  const entryCurrency = kind === "transfer" ? sourceCurrency : scheduleCurrency;
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);

  const confirmedLinks = useMemo(
    () =>
      item
        ? (ledger.recurring_occurrences ?? [])
            .filter((o) => o.recurring_id === item.id)
            .slice()
            .sort((a, b) => b.occurrence_date.localeCompare(a.occurrence_date))
        : [],
    [item, ledger.recurring_occurrences],
  );
  const hasConfirmed = confirmedLinks.length > 0;

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const f = new FormData(e.currentTarget);
    const s = (k: string) => String(f.get(k) ?? "").trim();
    try {
      const value: Omit<RecurringSchedule, "id"> = {
        name: s("name"),
        type: kind,
        amount: parseCurrencyMinor(s("amount"), entryCurrency),
        currency: entryCurrency,
        amount_type: kind === "transfer" ? "fixed" : amountType,
        account_id: s("account_id"),
        ...(kind === "transfer" || item?.type === "transfer"
          ? { to_account_id: kind === "transfer" ? s("to_account_id") || null : null }
          : {}),
        category_id: kind === "transfer" ? null : s("category_id") || null,
        frequency: s("frequency") as RecurringFrequency,
        start_date: s("start_date"),
        end_date: s("end_date") || null,
        status: (s("status") ||
          item?.status ||
          initialDraft?.status ||
          "active") as RecurringStatus,
        notes: s("notes"),
      };
      validateRecurringSchedule({ ...value, id: item?.id }, ledger);
      await onSave(value, item?.id);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <dialog
      ref={dialog}
      className="modal"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      aria-labelledby="recurring-modal-title"
    >
      <div className="modal-head">
        <div>
          <span className="eyebrow">{uiText("RECURRING SCHEDULE")}</span>
          <h2 id="recurring-modal-title">
            {item ? uiText("Edit") : uiText("Add")} {uiText("recurring")}{" "}
          </h2>
        </div>
        <button
          type="button"
          disabled={busy}
          className="icon-button"
          aria-label={uiText("Close dialog")}
          onClick={onClose}
        >
          <X size={21} />
        </button>
      </div>
      <form onSubmit={submit}>
        {ledger.accounts.length === 0 && (
          <div className="notice">
            {" "}
            {uiText(
              "Create an account first before adding a recurring schedule.",
            )}{" "}
          </div>
        )}
        <div className="type-switch">
          {(["expense", "income", ...(allowTransfer || item?.type === "transfer" ? ["transfer"] : [])] as RecurringKind[]).map((k) => (
            <button
              type="button"
              key={k}
              disabled={hasConfirmed && k !== item?.type}
              className={kind === k ? "selected" : ""}
              onClick={() => setKind(k)}
            >
              {k === "expense" ? (
                <ArrowUpRight size={16} />
              ) : k === "income" ? (
                <ArrowDownLeft size={16} />
              ) : (
                <ArrowLeftRight size={16} />
              )}{" "}
              {k === "transfer" ? uiText("Transfer") : k}
            </button>
          ))}
        </div>

        <label>
          {" "}
          {uiText("Name")}{" "}
          <input
            name="name"
            required
            autoFocus
            maxLength={160}
            defaultValue={item?.name ?? initialDraft?.name ?? ""}
            placeholder={
              kind === "income"
                ? "e.g. Monthly salary, Rental income"
                : "e.g. DEWA, du Fibre, Netflix, Rent"
            }
          />
        </label>

        <div className="form-row">
          <label>
            {kind !== "transfer" && amountType === "variable"
              ? uiText("Expected amount")
              : uiText("Amount")}{" "}
            <span className="muted">{entryCurrency}</span>
            <input
              name="amount"
              required
              inputMode="decimal"
              placeholder={formatCurrencyInput(0, entryCurrency)}
              defaultValue={
                item
                  ? formatCurrencyInput(item.amount, entryCurrency)
                  : initialDraft?.amount !== undefined
                    ? formatCurrencyInput(initialDraft.amount, entryCurrency)
                    : ""
              }
            />
          </label>
          {kind !== "transfer" && <><div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <span className="field-label">{uiText("Currency")}</span>
            <CurrencyPicker
              value={scheduleCurrency}
              compact
              disabled={busy}
              onChange={setScheduleCurrency}
            />
          </div>
          <label>
            {" "}
            {uiText("Amount behaviour")}{" "}
            <select
              name="amount_type"
              value={amountType}
              onChange={(e) =>
                setAmountType(e.target.value as RecurringAmountType)
              }
            >
              <option value="fixed">{uiText("Fixed amount")}</option>
              <option value="variable">
                {uiText("Variable (prompt when paid)")}
              </option>
            </select>
          </label></>}
        </div>

        <div className="form-row">
          <label>
            {" "}
            {uiText(kind === "transfer" ? "From account" : "Usual account")}{" "}
            <select
              name="account_id"
              required
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
            >
              <AccountOptions accounts={ledger.accounts} />
            </select>
          </label>
          {kind === "transfer" ? (
            <label>
              {uiText("To account")}
              <select name="to_account_id" required key={accountId}
                defaultValue={item?.to_account_id ?? initialDraft?.to_account_id ?? ""}>
                <option value="">{uiText("Choose account")}</option>
                <AccountOptions accounts={ledger.accounts.filter((a) =>
                  a.id !== accountId && accountCurrency(a) === sourceCurrency)} />
              </select>
            </label>
          ) : <label>
            {" "}
            {uiText("Category")}{" "}
            <select
              name="category_id"
              defaultValue={
                item?.category_id ?? initialDraft?.category_id ?? ""
              }
            >
              <option value="">{uiText(CATEGORY_EMPTY_LABELS.none)}</option>
              <CategoryOptions categories={ledger.categories} />
            </select>
          </label>}
        </div>

        <div className="form-row">
          <label>
            {" "}
            {uiText("Frequency")}{" "}
            <select
              name="frequency"
              defaultValue={
                item?.frequency ?? initialDraft?.frequency ?? "monthly"
              }
            >
              <option value="daily">{uiText("Daily")}</option>
              <option value="weekly">{uiText("Weekly")}</option>
              <option value="monthly">{uiText("Monthly")}</option>
              <option value="quarterly">{uiText("Quarterly")}</option>
              <option value="yearly">{uiText("Yearly")}</option>
            </select>
          </label>
          <label>
            {" "}
            {uiText("Status")}{" "}
            <select
              name="status"
              defaultValue={item?.status ?? initialDraft?.status ?? "active"}
            >
              <option value="active">{uiText("Active")}</option>
              <option value="paused">{uiText("Paused")}</option>
            </select>
          </label>
        </div>

        <div className="form-row">
          <label>
            {" "}
            {uiText("Start date")}{" "}
            <input
              name="start_date"
              type="date"
              required
              min={MIN_RECURRING_DATE}
              max={MAX_RECURRING_DATE}
              defaultValue={
                item?.start_date ?? initialDraft?.start_date ?? today()
              }
            />
          </label>
          <label>
            {" "}
            {uiText("End date")}{" "}
            <span className="muted">{uiText("Optional")}</span>
            <input
              name="end_date"
              type="date"
              min={MIN_RECURRING_DATE}
              max={MAX_RECURRING_DATE}
              defaultValue={item?.end_date ?? initialDraft?.end_date ?? ""}
            />
          </label>
        </div>

        <label>
          {" "}
          {uiText("Notes")} <span className="muted">{uiText("Optional")}</span>
          <textarea
            name="notes"
            maxLength={1000}
            defaultValue={item?.notes ?? initialDraft?.notes ?? ""}
            placeholder={uiText("Contract details, billing day or reminders")}
          />
        </label>

        {hasConfirmed && (
          <div className="link-existing-box">
            <span className="eyebrow">
              {" "}
              {uiText("CONFIRMED OCCURRENCES (")}
              {confirmedLinks.length})
            </span>
            <div className="candidate-list">
              {confirmedLinks.map((occ) => {
                const tx = ledger.transactions.find(
                  (t) => t.id === occ.transaction_id,
                );
                return (
                  <div className="candidate-item as-row" key={occ.id}>
                    <span className="candidate-meta">
                      <b>{formatFullDate(occ.occurrence_date)}</b>
                      <small>
                        {tx
                          ? `${tx.payee || "Transaction"} · ${concealed(tx.amount)}`
                          : uiText("Linked transaction")}
                      </small>
                    </span>
                    <button
                      type="button"
                      className="secondary compact-btn"
                      disabled={busy}
                      onClick={() => onUnlinkOccurrence(occ.id)}
                    >
                      <Unlink size={13} /> {uiText("Unlink")}{" "}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <p className="form-hint">
          {" "}
          {uiText(
            "Month-end, quarterly and leap-day schedules adjust automatically. Account balances only change when you mark an occurrence paid.",
          )}{" "}
        </p>

        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}

        <div className="modal-actions">
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={onClose}
          >
            {" "}
            {uiText("Cancel")}{" "}
          </button>
          <button
            className="primary"
            disabled={busy || !ledger.accounts.length}
          >
            {busy
              ? uiText("Saving…")
              : item
                ? uiText("Save changes")
                : uiText("Add recurring")}
            <Check size={16} />
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function ConfirmOccurrenceModal({
  schedule,
  occurrenceDate,
  ledger,
  busy,
  existingConfirmation,
  demo,
  onClose,
  onConfirmCreate,
  onConfirmLink,
  onConfirmTransferHistory,
}: {
  schedule: RecurringSchedule;
  occurrenceDate: string;
  ledger: Ledger;
  busy: boolean;
  existingConfirmation?: RecurringOccurrenceRecord;
  demo: boolean;
  onClose: () => void;
  onConfirmCreate: (
    schedule: RecurringSchedule,
    occurrenceDate: string,
    tx: Omit<Transaction, "id">,
  ) => Promise<void>;
  onConfirmLink: (
    schedule: RecurringSchedule,
    occurrenceDate: string,
    transactionId: string,
    existingConfirmationId?: string,
  ) => Promise<void>;
  onConfirmTransferHistory: (
    schedule: RecurringSchedule,
    transactionIds: readonly string[],
  ) => Promise<void>;
}) {
  const loanHistorySchedule = isLoanExpenseHistorySchedule(schedule, ledger);
  const editingLoanHistory = existingConfirmation?.match_reason === LOAN_EXPENSE_HISTORY_REASON;
  const [expenseSupport, setExpenseSupport] = useState<boolean | null>(demo ? true : null);
  useEffect(() => {
    if (demo || !loanHistorySchedule) return;
    let live = true;
    void (backend?.supportsLoanExpenseHistory?.() ?? Promise.resolve(false))
      .then((supported) => { if (live) setExpenseSupport(supported); })
      .catch(() => { if (live) setExpenseSupport(false); });
    return () => { live = false; };
  }, [demo, loanHistorySchedule, schedule.id]);
  const [mode, setMode] = useState<"create" | "link" | "history">(
    existingConfirmation || schedule.type === "transfer" || loanHistorySchedule ? "link" : "create",
  );
  const [selectedTxId, setSelectedTxId] = useState(
    existingConfirmation?.transaction_id ?? "",
  );
  const [selectedHistoryIds, setSelectedHistoryIds] = useState<string[]>([]);
  const [linkSearch, setLinkSearch] = useState("");
  const [confirmAccountId, setConfirmAccountId] = useState(schedule.account_id);
  const confirmCurrency = currencyForAccount(
    ledger.accounts,
    confirmAccountId,
    schedule.currency || accountCurrency(null),
  );
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const accountById = useMemo(
    () => new Map(ledger.accounts.map((a) => [a.id, a])),
    [ledger.accounts],
  );

  const linkedIds = useMemo(
    () =>
      new Set(
        (ledger.recurring_occurrences ?? [])
          .filter((o) => o.id !== existingConfirmation?.id)
          .map((o) => o.transaction_id),
      ),
    [ledger.recurring_occurrences, existingConfirmation],
  );

  const candidates = useMemo(() => {
    const q = linkSearch.trim().toLowerCase();
    const targetMs = Date.parse(occurrenceDate + "T00:00:00Z");
    return ledger.transactions
      .filter((t) => {
        if (t.type !== schedule.type) return false;
        if (schedule.type === "transfer" && !matchesRecurringTransfer(schedule, t)) return false;
        if ((loanHistorySchedule || editingLoanHistory) && !matchesLoanExpenseHistory(schedule, t)) return false;
        if (editingLoanHistory && recurringPaymentHistoryDate(schedule, t.date) !== occurrenceDate) return false;
        if (linkedIds.has(t.id)) return false;
        if (q) {
          const acc = accountById.get(t.account_id)?.name ?? "";
          if (
            !`${t.payee} ${t.notes} ${t.date} ${acc}`.toLowerCase().includes(q)
          )
            return false;
        }
        return true;
      })
      .sort((a, b) => {
        const da = Math.abs(Date.parse(a.date + "T00:00:00Z") - targetMs);
        const db = Math.abs(Date.parse(b.date + "T00:00:00Z") - targetMs);
        return da - db || b.date.localeCompare(a.date);
      });
  }, [
    ledger.transactions,
    accountById,
    schedule,
    linkedIds,
    linkSearch,
    occurrenceDate,
    editingLoanHistory,
    loanHistorySchedule,
  ]);

  const canLinkHistory = !existingConfirmation &&
    (schedule.type === "transfer" || (loanHistorySchedule && expenseSupport === true));
  const historyCandidates = useMemo(
    () => canLinkHistory ? recurringTransferHistoryCandidates(schedule, ledger) : [],
    [canLinkHistory, schedule, ledger],
  );
  const historyCandidateById = useMemo(
    () => new Map(historyCandidates.map((c) => [c.transaction.id, c])),
    [historyCandidates],
  );
  const safeHistoryIds = useMemo(
    () => new Set(unambiguousTransferHistoryIds(historyCandidates)),
    [historyCandidates],
  );
  const visibleHistory = useMemo(() => {
    const q = linkSearch.trim().toLowerCase();
    return q
      ? historyCandidates.filter(({ transaction, occurrenceDate }) =>
          [transaction.payee, transaction.notes, transaction.date, occurrenceDate]
            .join(" ").toLowerCase().includes(q),
        )
      : historyCandidates;
  }, [historyCandidates, linkSearch]);
  const selectedHistory = selectedHistoryIds.filter((id) => historyCandidateById.has(id));
  const selectedHistorySet = new Set(selectedHistory);
  const visibleSafeIds = visibleHistory
    .map((c) => c.transaction.id)
    .filter((id) => safeHistoryIds.has(id));

  function toggleHistoryCandidate(candidate: RecurringTransferHistoryCandidate) {
    const id = candidate.transaction.id;
    setSelectedHistoryIds((ids) => ids.includes(id)
      ? ids.filter((existing) => existing !== id)
      : [
          ...ids.filter((existing) => historyCandidateById.get(existing)?.occurrenceDate !== candidate.occurrenceDate),
          id,
        ]);
  }

  function selectUnambiguousPayments() {
    setSelectedHistoryIds((ids) => [...new Set([...ids, ...visibleSafeIds])]);
  }

  const defaultTxDate = occurrenceDate;

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    try {
      if (mode === "history") {
        await onConfirmTransferHistory(schedule, selectedHistory);
      } else if (mode === "link") {
        validateOccurrenceConfirmation(
          {
            id: existingConfirmation?.id,
            recurring_id: schedule.id,
            occurrence_date: occurrenceDate,
            transaction_id: selectedTxId,
          },
          ledger,
        );
        await onConfirmLink(
          schedule,
          occurrenceDate,
          selectedTxId,
          existingConfirmation?.id,
        );
      } else {
        const f = new FormData(e.currentTarget);
        const s = (k: string) => String(f.get(k) ?? "").trim();
        const rawAmount = s("amount");
        if (!rawAmount)
          throw new Error(
            schedule.amount_type === "variable"
              ? "Enter the actual amount paid for this variable payment."
              : "Enter the amount paid.",
          );
        const tx = buildConfirmTransaction(schedule, occurrenceDate, ledger, {
          amount: minor(rawAmount),
          account_id: s("account_id"),
          category_id: s("category_id") || null,
          date: s("date"),
          payee: s("payee") || schedule.name,
          notes: s("notes"),
        });
        await onConfirmCreate(schedule, occurrenceDate, tx);
      }
    } catch (err) {
      const msg = errorMessage(err);
      if (msg.includes("Link existing")) {
        setMode("link");
      }
      setError(msg);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="modal"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      aria-labelledby="confirm-recurring-title"
    >
      <div className="modal-head">
        <div>
          <span className="eyebrow">
            {existingConfirmation
              ? uiText("CHANGE LINKED TRANSACTION")
              : `CONFIRM PAYMENT · ${formatFullDate(occurrenceDate).toUpperCase()}`}
          </span>
          <h2 id="confirm-recurring-title">{schedule.name}</h2>
        </div>
        <button
          type="button"
          disabled={busy}
          className="icon-button"
          aria-label={uiText("Close dialog")}
          onClick={onClose}
        >
          <X size={21} />
        </button>
      </div>

      <form onSubmit={submit}>
        <div className="type-switch">
          {!existingConfirmation && schedule.type !== "transfer" && (
            <button
              type="button"
              className={mode === "create" ? "selected" : ""}
              onClick={() => {
                setMode("create");
                setError("");
              }}
            >
              <Plus size={16} /> {uiText("Record new transaction")}{" "}
            </button>
          )}
          <button
            type="button"
            className={mode === "link" ? "selected" : ""}
            onClick={() => {
              setMode("link");
              setLinkSearch("");
              setError("");
            }}
          >
            <Link2 size={16} /> {uiText("Link existing (")}
            {candidates.length})
          </button>
          {canLinkHistory && (
            <button
              type="button"
              className={mode === "history" ? "selected" : ""}
              aria-pressed={mode === "history"}
              onClick={() => {
                setMode("history");
                setLinkSearch("");
                setError("");
              }}
            >
              <Link2 size={16} /> {uiText("Link payment history")} ({historyCandidates.length})
            </button>
          )}
        </div>

        {loanHistorySchedule && !existingConfirmation && expenseSupport === false && (
          <p className="form-hint">{uiText("Linking past loan expenses requires the latest database update.")}</p>
        )}

        {mode === "create" ? (
          <>
            {schedule.amount_type === "variable" && (
              <div className="notice">
                {" "}
                {uiText("Variable payment (expected")}{" "}
                {money(
                  schedule.amount,
                  schedule.currency ??
                    accountCurrency(accountById.get(schedule.account_id)),
                )}
                {uiText("). Enter the actual")}{" "}
                {schedule.type === "income" ? "received" : "paid"}{" "}
                {uiText("amount below.")}{" "}
              </div>
            )}
            <label>
              {" "}
              {uiText("Actual amount")}{" "}
              <span className="muted">{confirmCurrency}</span>
              <input
                name="amount"
                required
                autoFocus
                inputMode="decimal"
                placeholder={
                  schedule.amount_type === "variable"
                    ? `Expected ${(schedule.amount / 100).toFixed(2)}`
                    : "0.00"
                }
                defaultValue={
                  schedule.amount_type === "fixed"
                    ? (schedule.amount / 100).toFixed(2)
                    : ""
                }
              />
            </label>
            <div className="form-row">
              <label>
                {" "}
                {uiText("Account")}{" "}
                <select
                  name="account_id"
                  required
                  defaultValue={schedule.account_id}
                  onChange={(e) => setConfirmAccountId(e.target.value)}
                >
                  <AccountOptions accounts={ledger.accounts} />
                </select>
              </label>
              <label>
                {" "}
                {uiText("Category")}{" "}
                <select
                  name="category_id"
                  defaultValue={schedule.category_id ?? ""}
                >
                  <option value="">{uiText(CATEGORY_EMPTY_LABELS.none)}</option>
                  <CategoryOptions categories={ledger.categories} />
                </select>
              </label>
            </div>
            <div className="form-row">
              <label>
                {" "}
                {uiText("Transaction date")}{" "}
                <input
                  name="date"
                  type="date"
                  required
                  defaultValue={defaultTxDate}
                />
              </label>
              <label>
                {" "}
                {uiText("Payee / description")}{" "}
                <input
                  name="payee"
                  maxLength={160}
                  defaultValue={schedule.name}
                />
              </label>
            </div>
            <label>
              {" "}
              {uiText("Notes")}{" "}
              <span className="muted">{uiText("Optional")}</span>
              <textarea
                name="notes"
                maxLength={1000}
                defaultValue={schedule.notes}
              />
            </label>
          </>
        ) : mode === "history" ? (
          <div className="link-existing-box">
            <p className="form-hint">
              {uiText("Review matching dates on this schedule. Earlier payments can be linked without changing the start date or account balances.")}
            </p>
            <label className="search">
              <Search size={16} />
              <input
                aria-label={uiText("Search payment history")}
                placeholder={uiText("Filter unlinked transactions…")}
                value={linkSearch}
                onChange={(e) => setLinkSearch(e.target.value)}
              />
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="secondary compact-btn"
                disabled={busy || !visibleSafeIds.length || visibleSafeIds.every((id) => selectedHistorySet.has(id))}
                onClick={selectUnambiguousPayments}
              >
                {uiText("Select all unambiguous payments")} ({visibleSafeIds.length})
              </button>
              <button
                type="button"
                className="text-button"
                disabled={busy || !selectedHistory.length}
                onClick={() => setSelectedHistoryIds([])}
              >
                {uiText("Clear selection")}
              </button>
            </div>
            {visibleHistory.length ? (
              <div className="candidate-list" aria-label={uiText("Payments to link")}>
                {visibleHistory.map((candidate) => {
                  const { transaction, occurrenceDate: historicalDate } = candidate;
                  return (
                    <label className="candidate-item" key={transaction.id}>
                      <input
                        type="checkbox"
                        checked={selectedHistorySet.has(transaction.id)}
                        onChange={() => toggleHistoryCandidate(candidate)}
                        disabled={busy}
                      />
                      <span className="candidate-meta">
                        <b>{transaction.payee || uiText("Transaction")}</b>
                        <small>{uiText("Paid")} {formatFullDate(transaction.date)}</small>
                        <small>{uiText("Scheduled for")} {formatFullDate(historicalDate)}</small>
                        {!safeHistoryIds.has(transaction.id) && (
                          <small>{uiText("More than one payment matches this date. Choose one.")}</small>
                        )}
                      </span>
                      <strong>{money(transaction.amount, accountCurrency(accountById.get(transaction.account_id)))}</strong>
                    </label>
                  );
                })}
              </div>
            ) : (
              <p className="form-hint">{uiText("No eligible unlinked payments found.")}</p>
            )}
          </div>
        ) : (
          <div className="link-existing-box">
            <label className="search">
              <Search size={16} />
              <input
                aria-label={uiText("Search existing transactions to link")}
                placeholder={uiText("Filter unlinked transactions…")}
                value={linkSearch}
                onChange={(e) => setLinkSearch(e.target.value)}
              />
            </label>
            {candidates.length ? (
              <div className="candidate-list">
                {(schedule.type === "transfer" || loanHistorySchedule ? candidates : candidates.slice(0, 30)).map((t) => {
                  const account = accountById.get(t.account_id);
                  return (
                    <label className="candidate-item" key={t.id}>
                      <input
                        type="radio"
                        name="transaction_id"
                        value={t.id}
                        checked={selectedTxId === t.id}
                        onChange={() => setSelectedTxId(t.id)}
                      />
                      <span className="candidate-meta">
                        <b>{t.payee || "Transaction"}</b>
                        <small>
                          {formatFullDate(t.date)} ·{" "}
                          {account?.name ?? "Account"}
                        </small>
                      </span>
                      <strong
                        className={t.type === "income" ? "green-text" : ""}
                      >
                        {t.type === "income" ? "+" : t.type === "expense" ? "−" : ""}
                        {money(t.amount, accountCurrency(account))}
                      </strong>
                    </label>
                  );
                })}
              </div>
            ) : (
              <p className="form-hint">
                {" "}
                {schedule.type === "transfer"
                  ? uiText("Record the transfer in Activity, then link it here.")
                  : <>{uiText("No unlinked")} {schedule.type}{" "}{uiText("transactions found.")}</>}{" "}
              </p>
            )}
            <p className="form-hint">
              {" "}
              {uiText(
                "Linking attaches this occurrence to an existing ledger record without creating a duplicate transaction or changing account balances.",
              )}{" "}
            </p>
          </div>
        )}

        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}

        <div className="modal-actions">
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={onClose}
          >
            {" "}
            {uiText("Cancel")}{" "}
          </button>
          <button
            className="primary"
            disabled={
              busy ||
              (mode === "link" && !selectedTxId) ||
              (mode === "history" && !selectedHistory.length)
            }
          >
            {busy
              ? uiText("Saving…")
              : mode === "history"
                ? `${uiText("Link selected payments")} (${selectedHistory.length})`
                : mode === "link"
                ? existingConfirmation
                  ? uiText("Update link")
                  : uiText("Link transaction")
                : uiText("Confirm & record")}
            <Check size={16} />
          </button>
        </div>
      </form>
    </dialog>
  );
}
