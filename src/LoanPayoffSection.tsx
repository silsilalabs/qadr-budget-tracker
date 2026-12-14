import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { translateText as uiText } from "./i18n";
import { isOffBudget } from "./offBudget";
import {
  accountCurrency,
  errorMessage,
  today,
  type Account,
  type RecurringSchedule,
} from "./domain";
import { formatCurrencyInput, parseCurrencyMinor } from "./currency";
import {
  LOAN_PAYMENT_FREQUENCIES,
  computeLoanPayoffEstimate,
  eligiblePaymentSourceAccounts,
  eligibleRecurringSchedulesForLoan,
  formatAprPercent,
  parseAprPercentToBps,
  validateLoanPayoffPlan,
  type LoanPaymentFrequency,
  type LoanPayoffEstimate,
  type LoanPayoffPlan,
  type LoanPayoffPlanDraft,
  type LoanRateType,
} from "./loanPayoff";

function formatMonthLong(month: string): string {
  return new Date(`${month}-15T12:00:00Z`).toLocaleDateString("en-GB", {
    month: "short",
    year: "numeric",
    timeZone: "Asia/Dubai",
  });
}

function formatDateShort(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Dubai",
  });
}

const FREQUENCY_LABEL: Record<LoanPaymentFrequency, string> = {
  weekly: "Weekly",
  monthly: "Monthly",
  quarterly: "Quarterly",
  yearly: "Yearly",
};

export function LoanAccountCard({
  account,
  estimate,
  lastActivityDate,
  includedInNetWorth,
  concealed,
  busy,
  onEditPlan,
  onDeletePlan,
  onToggleInclusion,
}: {
  account: Account;
  estimate: LoanPayoffEstimate;
  lastActivityDate: string;
  includedInNetWorth: boolean;
  concealed: (v: number, currency?: string) => string;
  busy: boolean;
  onEditPlan: (account: Account, existing?: LoanPayoffPlan | null) => void;
  onDeletePlan: (account: Account) => void;
  onToggleInclusion?: (account: Account, include: boolean) => void;
}) {
  const [showDetails, setShowDetails] = useState(false);
  const curr = accountCurrency(account);
  const off = isOffBudget(account);

  const totalPaid = estimate.totalPaidFils ?? 0;
  const principalPct =
    totalPaid > 0 && estimate.totalPrincipalFils !== null
      ? Math.round((estimate.totalPrincipalFils / totalPaid) * 100)
      : 100;

  return (
    <article className="nw-loan-card">
      <div className="nw-loan-card-head">
        <div className="nw-loan-title">
          <div className="nw-badges">
            <span className="nw-kind-pill liability">{uiText("Loan account")}</span>
            {off && (
              <span className="nw-kind-pill">
                {includedInNetWorth
                  ? uiText("Off budget · Included in Net Worth")
                  : uiText("Off budget")}
              </span>
            )}
            {estimate.status === "estimated" && (
              <span className="nw-kind-pill asset">
                {estimate.annualRateBps === 0
                  ? uiText("Interest-free")
                  : `${formatAprPercent(estimate.annualRateBps ?? 0)} APR`}
              </span>
            )}
            {estimate.status === "paid_off" && (
              <span className="nw-kind-pill asset">{uiText("Paid off")}</span>
            )}
          </div>
          <h3>
            {account.emoji ? `${account.emoji} ` : ""}
            {account.name}
          </h3>
          <small className="muted">
            {uiText("Account balance")} · {uiText("Updated")}{" "}
            {formatDateShort(lastActivityDate)}
          </small>
        </div>
        <div className="nw-loan-balance-col">
          <strong
            className={
              estimate.currentBalanceFils < 0 ? "nw-value liability" : "nw-value"
            }
          >
            {concealed(estimate.currentBalanceFils, curr)}
          </strong>
          {off && onToggleInclusion && (
            <button
              type="button"
              className="text-button nw-inline-action"
              disabled={busy}
              onClick={() => onToggleInclusion(account, !includedInNetWorth)}
            >
              {includedInNetWorth
                ? uiText("Exclude from Net Worth")
                : uiText("Include in Net Worth")}
            </button>
          )}
        </div>
      </div>

      {estimate.status === "positive_balance" && (
        <div className="nw-loan-banner info" role="status">
          <Info size={16} />
          <span>
            {uiText(
              "Positive balance — not counted as debt. Payoff estimates apply only when you owe a negative balance.",
            )}
          </span>
        </div>
      )}

      {estimate.status === "paid_off" && (
        <div className="nw-loan-banner ok" role="status">
          <CheckCircle2 size={16} />
          <span>{uiText("This loan account has a zero balance.")}</span>
        </div>
      )}

      {(estimate.status === "insufficient_payment" ||
        estimate.status === "unestimable") && (
        <div className="nw-loan-banner warn" role="alert">
          <AlertTriangle size={16} />
          <div>
            <strong>
              {estimate.status === "insufficient_payment"
                ? uiText("Payment will not reduce this debt")
                : uiText("Payoff date cannot be estimated")}
            </strong>
            {estimate.warnings.map((w, idx) => (
              <p key={idx}>{uiText(w)}</p>
            ))}
            {estimate.status === "insufficient_payment" &&
              estimate.nextPaymentInterestFils !== null &&
              estimate.paymentAmountFils !== null && (
                <p>
                  {uiText("Scheduled payment")}{" "}
                  <b>{concealed(estimate.paymentAmountFils, curr)}</b>{" "}
                  {uiText("vs periodic interest")}{" "}
                  <b>{concealed(estimate.nextPaymentInterestFils, curr)}</b>.{" "}
                  {estimate.minimumPaymentToReduceDebtFils !== null && (
                    <>
                      {uiText("Needs more than")}{" "}
                      <b>{concealed(estimate.nextPaymentInterestFils, curr)}</b>{" "}
                      {uiText("per payment to reduce principal.")}
                    </>
                  )}
                </p>
              )}
            {estimate.remainingAtScheduleEndFils !== null && (
              <p>
                {uiText("Estimated remaining balance when schedule ends:")}{" "}
                <b>{concealed(estimate.remainingAtScheduleEndFils, curr)}</b>
              </p>
            )}
          </div>
        </div>
      )}

      {estimate.status === "missing_terms" && (
        <div className="nw-loan-banner info" role="status">
          <CalendarClock size={16} />
          <div>
            <strong>
              {estimate.plan
                ? uiText("Missing terms for payoff estimate")
                : uiText("No payoff plan yet")}
            </strong>
            <p>
              {estimate.missingTerms.map((m) => uiText(m)).join(" · ")}
            </p>
            {estimate.warnings.map((w, idx) => (
              <p key={idx}>{uiText(w)}</p>
            ))}
          </div>
        </div>
      )}

      {estimate.status === "estimated" && (
        <div className="nw-loan-plan-summary">
          <div className="nw-loan-metrics">
            <div className="nw-loan-metric">
              <small className="muted">{uiText("Est. payoff month")}</small>
              <strong>
                {estimate.estimatedPayoffMonth
                  ? formatMonthLong(estimate.estimatedPayoffMonth)
                  : "—"}
              </strong>
              <small className="muted">
                {estimate.paymentsRemaining}{" "}
                {estimate.paymentsRemaining === 1
                  ? uiText("payment left")
                  : uiText("payments left")}
              </small>
            </div>
            <div className="nw-loan-metric">
              <small className="muted">{uiText("Scheduled payment")}</small>
              <strong>
                {estimate.paymentAmountFils !== null
                  ? concealed(estimate.paymentAmountFils, curr)
                  : "—"}
              </strong>
              <small className="muted">
                {estimate.frequency
                  ? uiText(FREQUENCY_LABEL[estimate.frequency])
                  : ""}
                {estimate.linkedSchedule
                  ? ` · ${estimate.linkedSchedule.name}`
                  : ` · ${uiText("Planned")}`}
              </small>
            </div>
            <div className="nw-loan-metric">
              <small className="muted">{uiText("Principal")}</small>
              <strong>
                {estimate.totalPrincipalFils !== null
                  ? concealed(estimate.totalPrincipalFils, curr)
                  : "—"}
              </strong>
              {estimate.nextPaymentPrincipalFils !== null && (
                <small className="muted">
                  {uiText("Next:")}{" "}
                  {concealed(estimate.nextPaymentPrincipalFils, curr)}
                </small>
              )}
            </div>
            <div className="nw-loan-metric">
              <small className="muted">{uiText("Est. interest")}</small>
              <strong>
                {estimate.totalInterestFils !== null
                  ? concealed(estimate.totalInterestFils, curr)
                  : "—"}
              </strong>
              <small className="muted">
                {estimate.annualRateBps === 0
                  ? uiText("Interest-free")
                  : estimate.nextPaymentInterestFils !== null
                    ? `${uiText("Next:")} ${concealed(estimate.nextPaymentInterestFils, curr)}`
                    : ""}
              </small>
            </div>
          </div>

          {estimate.totalInterestFils !== null &&
            estimate.totalInterestFils > 0 && (
              <div className="nw-loan-split-bar-wrap">
                <div
                  className="nw-loan-split-bar"
                  role="img"
                  aria-label={`${principalPct}% principal, ${100 - principalPct}% interest`}
                >
                  <span
                    className="nw-loan-split-principal"
                    style={{ width: `${principalPct}%` }}
                  />
                  <span
                    className="nw-loan-split-interest"
                    style={{ width: `${100 - principalPct}%` }}
                  />
                </div>
                <div className="nw-loan-split-legend">
                  <span>
                    {uiText("Principal")} ({principalPct}%)
                  </span>
                  <span>
                    {uiText("Interest")} ({100 - principalPct}%)
                  </span>
                </div>
              </div>
            )}

          {estimate.warnings.length > 0 && (
            <div className="nw-loan-banner info">
              <Info size={15} />
              <div>
                {estimate.warnings.map((w, idx) => (
                  <p key={idx}>{uiText(w)}</p>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {estimate.currentBalanceFils < 0 && (
        <div className="nw-loan-card-footer">
          <div className="nw-loan-footer-actions">
            <button
              type="button"
              className={estimate.plan ? "secondary" : "primary"}
              disabled={busy}
              onClick={() => onEditPlan(account, estimate.plan)}
            >
              {estimate.plan ? (
                <>
                  <Pencil size={14} /> {uiText("Edit payoff plan")}
                </>
              ) : (
                <>
                  <Plus size={14} /> {uiText("Add payoff plan")}
                </>
              )}
            </button>
            {estimate.plan && (
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={() => onDeletePlan(account)}
              >
                <Trash2 size={14} /> {uiText("Remove plan")}
              </button>
            )}
          </div>
          {estimate.assumptions.length > 0 && (
            <button
              type="button"
              className="text-button"
              onClick={() => setShowDetails((prev) => !prev)}
              aria-expanded={showDetails}
            >
              {showDetails ? (
                <>
                  <ChevronUp size={14} /> {uiText("Hide assumptions")}
                </>
              ) : (
                <>
                  <ChevronDown size={14} /> {uiText("Assumptions & preview")}
                </>
              )}
            </button>
          )}
        </div>
      )}

      {showDetails && (
        <div className="nw-loan-details">
          <div className="nw-loan-assumptions">
            <strong>{uiText("Forecast assumptions")}</strong>
            <ul>
              {estimate.assumptions.map((line, idx) => (
                <li key={idx}>{uiText(line)}</li>
              ))}
            </ul>
          </div>
          {estimate.schedulePreview.length > 0 && (
            <div className="nw-loan-preview-wrap">
              <table className="nw-loan-preview-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>{uiText("Date")}</th>
                    <th>{uiText("Payment")}</th>
                    <th>{uiText("Principal")}</th>
                    <th>{uiText("Interest")}</th>
                    <th>{uiText("Remaining")}</th>
                  </tr>
                </thead>
                <tbody>
                  {estimate.schedulePreview.map((pt) => (
                    <tr key={pt.period}>
                      <td>{pt.period}</td>
                      <td>{formatDateShort(pt.date)}</td>
                      <td>{concealed(pt.paymentFils, curr)}</td>
                      <td>{concealed(pt.principalFils, curr)}</td>
                      <td>{concealed(pt.interestFils, curr)}</td>
                      <td>{concealed(pt.remainingBalanceFils, curr)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

type PaymentMode = "link_existing" | "create_transfer" | "planned_only";

export function LoanPayoffPlanModal({
  loanAccount,
  currentBalanceFils,
  existingPlan,
  accounts,
  schedules,
  concealed,
  busy,
  canCreateRecurringTransfer = true,
  onClose,
  onSavePlan,
  onCreateTransferAndSavePlan,
}: {
  loanAccount: Account;
  currentBalanceFils: number;
  existingPlan?: LoanPayoffPlan | null;
  accounts: readonly Account[];
  schedules: readonly RecurringSchedule[];
  concealed: (v: number, currency?: string) => string;
  busy: boolean;
  canCreateRecurringTransfer?: boolean;
  onClose: () => void;
  onSavePlan: (draft: LoanPayoffPlanDraft) => Promise<void>;
  onCreateTransferAndSavePlan?: (input: {
    transfer: Omit<RecurringSchedule, "id">;
    plan: Omit<LoanPayoffPlanDraft, "recurring_schedule_id">;
  }) => Promise<void>;
}) {
  const curr = accountCurrency(loanAccount);
  const eligibleSources = useMemo(
    () => eligiblePaymentSourceAccounts(loanAccount, accounts),
    [loanAccount, accounts],
  );
  const eligibleSchedules = useMemo(
    () => eligibleRecurringSchedulesForLoan(loanAccount, schedules, accounts),
    [loanAccount, schedules, accounts],
  );

  const initialPaymentMode: PaymentMode = existingPlan?.recurring_schedule_id
    ? "link_existing"
    : existingPlan?.planned_payment_amount
      ? "planned_only"
      : eligibleSchedules.length > 0
        ? "link_existing"
        : canCreateRecurringTransfer && eligibleSources.length > 0
          ? "create_transfer"
          : "planned_only";

  const [rateType, setRateType] = useState<LoanRateType>(
    existingPlan?.rate_type ?? "interest_free",
  );
  const [aprInput, setAprInput] = useState(
    existingPlan?.annual_rate_bps != null && existingPlan.rate_type === "fixed_apr"
      ? (existingPlan.annual_rate_bps / 100).toString()
      : "",
  );
  const [paymentMode, setPaymentMode] = useState<PaymentMode>(initialPaymentMode);
  const [scheduleId, setScheduleId] = useState(
    existingPlan?.recurring_schedule_id ?? eligibleSchedules[0]?.id ?? "",
  );
  const [sourceAccountId, setSourceAccountId] = useState(
    existingPlan?.payment_source_account_id ?? eligibleSources[0]?.id ?? "",
  );
  const [paymentInput, setPaymentInput] = useState(
    existingPlan?.planned_payment_amount
      ? formatCurrencyInput(existingPlan.planned_payment_amount, curr)
      : "",
  );
  const [frequency, setFrequency] = useState<LoanPaymentFrequency>(
    existingPlan?.payment_frequency ?? "monthly",
  );
  const [transferName, setTransferName] = useState(
    `${loanAccount.name} payment`,
  );
  const [transferStartDate, setTransferStartDate] = useState(today());
  const [notes, setNotes] = useState(existingPlan?.notes ?? "");
  const [err, setErr] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const trigger = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, []);

  // Build live preview estimate without saving or mutating ledger state.
  const previewEstimate = useMemo(() => {
    let aprBps: number | null = rateType === "interest_free" ? 0 : null;
    if (rateType === "fixed_apr" && aprInput.trim()) {
      try {
        aprBps = parseAprPercentToBps(aprInput);
      } catch {
        aprBps = null;
      }
    }
    let parsedPayment: number | null = null;
    if (paymentMode !== "link_existing" && paymentInput.trim()) {
      try {
        const val = parseCurrencyMinor(paymentInput, curr);
        parsedPayment = val > 0 ? val : null;
      } catch {
        parsedPayment = null;
      }
    }
    const syntheticPlan: LoanPayoffPlan = {
      id: existingPlan?.id ?? "preview",
      account_id: loanAccount.id,
      rate_type: rateType,
      annual_rate_bps: aprBps,
      recurring_schedule_id:
        paymentMode === "link_existing" ? scheduleId || null : null,
      payment_source_account_id:
        paymentMode !== "link_existing" ? sourceAccountId || null : null,
      planned_payment_amount:
        paymentMode !== "link_existing" ? parsedPayment : null,
      payment_frequency: paymentMode !== "link_existing" ? frequency : null,
      notes,
    };
    return computeLoanPayoffEstimate({
      loanAccount,
      currentBalanceFils,
      plan: syntheticPlan,
      accounts,
      schedules,
      asOfDate: today(),
    });
  }, [
    rateType,
    aprInput,
    paymentMode,
    scheduleId,
    sourceAccountId,
    paymentInput,
    frequency,
    notes,
    existingPlan?.id,
    loanAccount,
    currentBalanceFils,
    accounts,
    schedules,
    curr,
  ]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    try {
      const annualRateBps =
        rateType === "interest_free"
          ? 0
          : aprInput.trim()
            ? parseAprPercentToBps(aprInput)
            : null;

      if (paymentMode === "create_transfer") {
        if (!onCreateTransferAndSavePlan) {
          throw new Error("Creating a recurring transfer is not available here.");
        }
        if (!sourceAccountId) {
          throw new Error("Choose an account to pay from.");
        }
        const amount = parseCurrencyMinor(paymentInput, curr);
        if (amount <= 0) {
          throw new Error("Payment amount must be greater than zero.");
        }
        const transfer: Omit<RecurringSchedule, "id"> = {
          name: transferName.trim() || `${loanAccount.name} payment`,
          type: "transfer",
          amount,
          currency: curr,
          amount_type: "fixed",
          account_id: sourceAccountId,
          to_account_id: loanAccount.id,
          category_id: null,
          frequency,
          start_date: transferStartDate,
          end_date: null,
          status: "active",
          notes: notes.trim(),
        };
        const planBase: Omit<LoanPayoffPlanDraft, "recurring_schedule_id"> = {
          account_id: loanAccount.id,
          rate_type: rateType,
          annual_rate_bps: annualRateBps,
          payment_source_account_id: sourceAccountId,
          planned_payment_amount: null,
          payment_frequency: null,
          notes: notes.trim(),
        };
        validateLoanPayoffPlan(
          { ...planBase, recurring_schedule_id: null },
          accounts,
          schedules,
        );
        await onCreateTransferAndSavePlan({ transfer, plan: planBase });
        return;
      }

      const plannedAmount =
        paymentMode === "planned_only" && paymentInput.trim()
          ? parseCurrencyMinor(paymentInput, curr)
          : null;

      const draft: LoanPayoffPlanDraft = {
        account_id: loanAccount.id,
        rate_type: rateType,
        annual_rate_bps: annualRateBps,
        recurring_schedule_id:
          paymentMode === "link_existing" ? scheduleId || null : null,
        payment_source_account_id:
          paymentMode === "planned_only" ? sourceAccountId || null : null,
        planned_payment_amount:
          paymentMode === "planned_only" ? plannedAmount : null,
        payment_frequency: paymentMode === "planned_only" ? frequency : null,
        notes: notes.trim(),
      };
      validateLoanPayoffPlan(draft, accounts, schedules);
      await onSavePlan(draft);
    } catch (error) {
      setErr(errorMessage(error));
    }
  }

  return (
    <dialog
      ref={dialog}
      className="modal"
      aria-label={
        existingPlan
          ? uiText("Edit loan payoff plan")
          : uiText("Add loan payoff plan")
      }
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="modal-head">
        <div>
          <h2>
            {existingPlan
              ? uiText("Edit payoff plan")
              : uiText("Add payoff plan")}
          </h2>
          <p className="muted">
            {loanAccount.name} · {uiText("Balance:")}{" "}
            {concealed(currentBalanceFils, curr)}
          </p>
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

      <form onSubmit={submit} className="form-grid">
        {err && (
          <div className="error" role="alert">
            {err}
          </div>
        )}

        <div>
          <span className="field-label">{uiText("Interest terms")}</span>
          <div
            className="segmented"
            role="group"
            aria-label={uiText("Interest terms")}
          >
            <button
              type="button"
              className={`segmented-btn${rateType === "interest_free" ? " active" : ""}`}
              aria-pressed={rateType === "interest_free"}
              onClick={() => setRateType("interest_free")}
            >
              {uiText("Interest-free (0%)")}
            </button>
            <button
              type="button"
              className={`segmented-btn${rateType === "fixed_apr" ? " active" : ""}`}
              aria-pressed={rateType === "fixed_apr"}
              onClick={() => setRateType("fixed_apr")}
            >
              {uiText("Fixed rate (APR)")}
            </button>
          </div>
        </div>

        {rateType === "fixed_apr" && (
          <label>
            {uiText("Annual interest rate (APR %)")}
            <input
              inputMode="decimal"
              placeholder="e.g. 4.5"
              value={aprInput}
              onChange={(e) => setAprInput(e.target.value)}
            />
          </label>
        )}

        <div>
          <span className="field-label">{uiText("Payment source")}</span>
          <div
            className="segmented"
            role="group"
            aria-label={uiText("Payment source")}
          >
            <button
              type="button"
              className={`segmented-btn${paymentMode === "link_existing" ? " active" : ""}`}
              aria-pressed={paymentMode === "link_existing"}
              onClick={() => setPaymentMode("link_existing")}
            >
              {uiText("Existing schedule")}
            </button>
            {canCreateRecurringTransfer && onCreateTransferAndSavePlan && (
              <button
                type="button"
                className={`segmented-btn${paymentMode === "create_transfer" ? " active" : ""}`}
                aria-pressed={paymentMode === "create_transfer"}
                onClick={() => setPaymentMode("create_transfer")}
              >
                {uiText("New recurring payment")}
              </button>
            )}
            <button
              type="button"
              className={`segmented-btn${paymentMode === "planned_only" ? " active" : ""}`}
              aria-pressed={paymentMode === "planned_only"}
              onClick={() => setPaymentMode("planned_only")}
            >
              {uiText("Planned estimate")}
            </button>
          </div>
        </div>

        {paymentMode === "link_existing" && (
          <label>
            {uiText("Recurring payment schedule")}
            <select
              value={scheduleId}
              onChange={(e) => setScheduleId(e.target.value)}
            >
              <option value="">{uiText("None selected")}</option>
              {eligibleSchedules.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({concealed(s.amount, curr)} · {s.frequency}
                  {s.status === "paused" ? ` · ${uiText("Paused")}` : ""})
                </option>
              ))}
            </select>
          </label>
        )}

        {paymentMode === "create_transfer" && (
          <>
            <label>
              {uiText("Pay from account")}
              <select
                required
                value={sourceAccountId}
                onChange={(e) => setSourceAccountId(e.target.value)}
              >
                <option value="">{uiText("Choose account")}</option>
                {eligibleSources.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({accountCurrency(acc)})
                  </option>
                ))}
              </select>
            </label>
            <label>
              {uiText("Schedule name")}
              <input
                required
                maxLength={160}
                value={transferName}
                onChange={(e) => setTransferName(e.target.value)}
              />
            </label>
            <div className="form-row">
              <label>
                {uiText("Payment amount")} ({curr})
                <input
                  required
                  inputMode="decimal"
                  placeholder={formatCurrencyInput(0, curr)}
                  value={paymentInput}
                  onChange={(e) => setPaymentInput(e.target.value)}
                />
              </label>
              <label>
                {uiText("Frequency")}
                <select
                  value={frequency}
                  onChange={(e) =>
                    setFrequency(e.target.value as LoanPaymentFrequency)
                  }
                >
                  {LOAN_PAYMENT_FREQUENCIES.map((f) => (
                    <option key={f} value={f}>
                      {uiText(FREQUENCY_LABEL[f])}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              {uiText("First scheduled date")}
              <input
                type="date"
                required
                value={transferStartDate}
                onChange={(e) => setTransferStartDate(e.target.value)}
              />
            </label>
          </>
        )}

        {paymentMode === "planned_only" && (
          <>
            <div className="form-row">
              <label>
                {uiText("Planned payment")} ({curr})
                <input
                  inputMode="decimal"
                  placeholder={formatCurrencyInput(0, curr)}
                  value={paymentInput}
                  onChange={(e) => setPaymentInput(e.target.value)}
                />
              </label>
              <label>
                {uiText("Frequency")}
                <select
                  value={frequency}
                  onChange={(e) =>
                    setFrequency(e.target.value as LoanPaymentFrequency)
                  }
                >
                  {LOAN_PAYMENT_FREQUENCIES.map((f) => (
                    <option key={f} value={f}>
                      {uiText(FREQUENCY_LABEL[f])}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {eligibleSources.length > 0 && (
              <label>
                {uiText("Pay from account (optional)")}
                <select
                  value={sourceAccountId}
                  onChange={(e) => setSourceAccountId(e.target.value)}
                >
                  <option value="">{uiText("Not specified")}</option>
                  {eligibleSources.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({accountCurrency(acc)})
                    </option>
                  ))}
                </select>
              </label>
            )}
          </>
        )}

        <div className="nw-loan-live-preview" role="status">
          <strong>{uiText("Forecast preview")}</strong>
          {previewEstimate.status === "estimated" ? (
            <p>
              {uiText("Est. payoff:")}{" "}
              <b>
                {previewEstimate.estimatedPayoffMonth
                  ? formatMonthLong(previewEstimate.estimatedPayoffMonth)
                  : "—"}
              </b>{" "}
              ({previewEstimate.paymentsRemaining}{" "}
              {previewEstimate.paymentsRemaining === 1
                ? uiText("payment")
                : uiText("payments")}
              ) · {uiText("Principal")}{" "}
              {concealed(previewEstimate.totalPrincipalFils ?? 0, curr)} ·{" "}
              {uiText("Interest")}{" "}
              {concealed(previewEstimate.totalInterestFils ?? 0, curr)}
            </p>
          ) : previewEstimate.status === "insufficient_payment" ? (
            <p className="terracotta-text">
              {uiText(
                "Payment does not cover periodic interest — balance will not decrease.",
              )}
            </p>
          ) : previewEstimate.warnings.length > 0 ? (
            <p className="muted">{uiText(previewEstimate.warnings[0])}</p>
          ) : (
            <p className="muted">
              {uiText("Missing:")}{" "}
              {previewEstimate.missingTerms.map((m) => uiText(m)).join(" · ")}
            </p>
          )}
          <small className="muted">
            {uiText(
              "Forecast only — saving a plan never posts transactions or changes balances.",
            )}
          </small>
        </div>

        <label>
          {uiText("Notes")}
          <textarea
            rows={2}
            maxLength={500}
            placeholder={uiText("Optional loan notes or lender reference")}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>

        <div className="modal-actions">
          <button type="button" className="secondary" onClick={onClose}>
            {uiText("Cancel")}
          </button>
          <button type="submit" className="primary" disabled={busy}>
            {busy ? uiText("Saving…") : uiText("Save payoff plan")}
          </button>
        </div>
      </form>
    </dialog>
  );
}
