import { translateText as uiText } from "./i18n";
import { useMemo, useState } from "react";
import { accountCurrency } from "./domain.ts";
import { formatCurrencyInput, parseCurrencyMinor, mainCurrency } from "./currency.ts";
import {
  lowBalanceWarnings,
  type ForecastHorizonDays,
} from "./recurringForecast.ts";
import type { IntelligentForecast } from "./recurringAutomation.ts";
import type { CashFlowCommitmentsSummary } from "./cashFlowCommitments.ts";
import { formatShortDate, frequencyLabels } from "./RecurringView";
import { Button } from "@silsilalabs/ui";

const LOW_BALANCE_BUFFER_KEY = "qadr.recurring.lowBalanceBuffers.v1";

function readLowBalanceBuffers(): Record<string, number> {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem(LOW_BALANCE_BUFFER_KEY) ?? "{}",
    );
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value).filter(
        ([currency, amount]) =>
          /^[A-Z]{3}$/.test(currency) &&
          Number.isSafeInteger(amount) &&
          amount >= 0 &&
          amount <= 100_000_000_000,
      ),
    );
  } catch {
    return {};
  }
}

function LowBalanceBufferInput({
  currency,
  buffer,
  onSave,
}: {
  currency: string;
  buffer: number;
  onSave: (minorUnits: number) => void;
}) {
  const [input, setInput] = useState(() =>
    formatCurrencyInput(buffer, currency),
  );
  const [error, setError] = useState(false);
  return (
    <form
      className="recurring-buffer-form"
      onSubmit={(event) => {
        event.preventDefault();
        try {
          const amount = parseCurrencyMinor(input, currency);
          if (amount < 0) throw new Error("Negative buffer");
          onSave(amount);
          setInput(formatCurrencyInput(amount, currency));
          setError(false);
        } catch {
          setError(true);
        }
      }}
    >
      <label>
        {uiText("Balance buffer")} ({currency})
        <input
          inputMode="decimal"
          value={input}
          required
          aria-invalid={error}
          onChange={(event) => setInput(event.target.value)}
        />
      </label>
      <Button variant="secondary" type="submit">
        {uiText("Save buffer")}
      </Button>
      {error && (
        <small className="error" role="alert">
          {uiText("Enter a valid, non-negative amount for this currency.")}
        </small>
      )}
    </form>
  );
}

export function RecurringInsightsTab({
  forecast,
  commitments,
  concealed,
  onOpenSchedule,
}: {
  forecast: IntelligentForecast;
  commitments?: CashFlowCommitmentsSummary;
  concealed: (v: number, currency?: string) => string;
  onOpenSchedule: (scheduleId: string) => void;
}) {
  const [horizonDays, setHorizonDays] = useState<ForecastHorizonDays>(30);
  const [buffers, setBuffers] = useState(readLowBalanceBuffers);
  const currencies = [
    ...new Set(
      forecast.accountProjections.map(({ account }) =>
        accountCurrency(account),
      ),
    ),
  ].sort();
  // Start on the main currency when an account uses it.
  const firstCurrency = currencies.includes(mainCurrency())
    ? mainCurrency()
    : (currencies[0] ?? mainCurrency());
  const [selectedCurrency, setSelectedCurrency] = useState(firstCurrency);
  const currency = currencies.includes(selectedCurrency)
    ? selectedCurrency
    : firstCurrency;
  const warnings = useMemo(
    () =>
      lowBalanceWarnings(
        forecast.accountProjections,
        forecast.upcomingItems,
        forecast.asOfDate,
        horizonDays,
        0,
        { thresholdsByCurrency: buffers },
      ),
    [forecast, horizonDays, buffers],
  );

  return (
    <div className="recurring-insights-grid">
      <section
        className="panel section"
        aria-label={uiText("Low-balance outlook")}
      >
        <div className="panel-heading">
          <div>
            <h2>{uiText("Low-balance outlook")}</h2>
            <p>
              {uiText(
                "Estimated daily balances from recurring payments only; other spending is not included. Variable bills may change the outcome.",
              )}
            </p>
            <p>
              {uiText(
                "Uses predicted payment dates, nets same-day payments, and treats overdue unpaid items as due today.",
              )}
            </p>
          </div>
        </div>
        <div className="panel-body recurring-balance-controls">
          <label>
            {uiText("Forecast horizon")}
            <select
              value={horizonDays}
              onChange={(event) =>
                setHorizonDays(
                  Number(event.target.value) as ForecastHorizonDays,
                )
              }
            >
              {([30, 60, 90] as const).map((days) => (
                <option key={days} value={days}>
                  {days} {uiText("days")}
                </option>
              ))}
            </select>
          </label>
          <label>
            {uiText("Buffer currency")}
            <select
              value={currency}
              onChange={(event) => setSelectedCurrency(event.target.value)}
            >
              {(currencies.length ? currencies : [currency]).map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </label>
          <LowBalanceBufferInput
            key={currency}
            currency={currency}
            buffer={buffers[currency] ?? 0}
            onSave={(amount) => {
              const next = { ...buffers, [currency]: amount };
              setBuffers(next);
              try {
                localStorage.setItem(
                  LOW_BALANCE_BUFFER_KEY,
                  JSON.stringify(next),
                );
              } catch {
                /* Keep working without device storage. */
              }
            }}
          />
          <small className="muted">
            {uiText(
              "Saved on this device. Each currency has its own buffer; the default is zero.",
            )}
          </small>
        </div>
        <div
          className="panel-body recurring-balance-warnings"
          aria-live="polite"
        >
          {warnings.length === 0 && (
            <p className="muted">
              {uiText(
                "No projected balance dips below your buffers in this horizon.",
              )}
            </p>
          )}
          {warnings.map((warning) => (
            <article
              key={warning.accountId}
              className="recurring-balance-warning"
            >
              <h3>
                {warning.accountName} <small>({warning.currency})</small>
              </h3>
              <p>
                {warning.currentBalance < warning.threshold
                  ? uiText("Already below buffer")
                  : uiText("First possible dip")}
                {" · "}
                {formatShortDate(warning.firstDipDate)}
                {" · "}
                {uiText("Buffer")}:{" "}
                {concealed(warning.threshold, warning.currency)}
              </p>
              <p>
                {uiText(warning.availableCredit ? "Available credit" : "Current balance")}:{" "}
                {concealed(warning.currentBalance, warning.currency)}
              </p>
              <p>
                <strong>
                  {uiText("Lowest expected balance")}:{" "}
                  {concealed(warning.lowestProjectedExpected, warning.currency)}
                </strong>
              </p>
              {warning.hasVariableItems && (
                <p className="muted">
                  {uiText("Estimated lowest-balance range")}:{" "}
                  {concealed(warning.lowestProjectedWorst, warning.currency)} –{" "}
                  {concealed(warning.lowestProjectedBest, warning.currency)}
                  {". "}
                  {uiText(
                    "Variable amounts are estimates, not guaranteed outcomes.",
                  )}
                </p>
              )}
              {warning.hasEstimatedFx && (
                <small className="muted">
                  {uiText("Includes estimated exchange rates.")}
                </small>
              )}
              {warning.hasUnavailableFx && (
                <small className="muted">
                  {uiText(
                    "Some payments could not be converted; this projection is incomplete.",
                  )}
                </small>
              )}
              {warning.causingSchedules.length > 0 && (
                <div className="recurring-balance-causes">
                  <small className="muted">
                    {uiText("Outgoing payments through the first possible dip")}
                  </small>
                  {warning.causingSchedules.map((cause, index) => (
                    <Button
                      variant="text"
                      type="button"
                      key={`${cause.scheduleId}:${cause.date}:${index}`}
                      onClick={() => onOpenSchedule(cause.scheduleId)}
                    >
                      {uiText("Review schedule")}: {cause.name} ·{" "}
                      {formatShortDate(cause.date)} ·{" "}
                      {concealed(cause.amount, warning.currency)}
                    </Button>
                  ))}
                </div>
              )}
            </article>
          ))}
        </div>
      </section>
      <section className="panel section">
        <div className="panel-heading">
          <div>
            <h2>{uiText("30, 60 & 90-day cash flow horizons")}</h2>
            <p>
              {" "}
              {uiText(
                "Scheduled and predicted recurring payments. Confirmed payments are already recorded and never counted twice.",
              )}{" "}
            </p>
          </div>
        </div>

        <div className="panel-body horizon-cards-row">
          {([30, 60, 90] as const).map((h) => {
            const hz = forecast.horizons[h];
            return (
              <div className="horizon-card" key={h}>
                <div className="horizon-head">
                  <b>
                    {uiText("Next")} {h} {uiText("days")}
                  </b>
                  <span>
                    {formatShortDate(hz.fromDate)} –{" "}
                    {formatShortDate(hz.toDate)}
                  </span>
                </div>

                <div className="horizon-metrics">
                  <div className="horizon-metric">
                    <span className="muted">{uiText("Expected expenses")}</span>
                    <strong>−{concealed(hz.expense.expected)}</strong>
                    {hz.expense.low !== hz.expense.high && (
                      <small>
                        {" "}
                        {uiText("Range")} {concealed(hz.expense.low)} –{" "}
                        {concealed(hz.expense.high)}
                      </small>
                    )}
                  </div>
                  <div className="horizon-metric">
                    <span className="muted">{uiText("Expected income")}</span>
                    <strong className="green-text">
                      +{concealed(hz.income.expected)}
                    </strong>
                    {hz.income.low !== hz.income.high && (
                      <small>
                        {" "}
                        {uiText("Range")} {concealed(hz.income.low)} –{" "}
                        {concealed(hz.income.high)}
                      </small>
                    )}
                  </div>
                  <div className="horizon-metric net">
                    <span className="muted">{uiText("Net recurring")}</span>
                    <strong
                      className={hz.net.expected >= 0 ? "green-text" : ""}
                    >
                      {hz.net.expected >= 0 ? "+" : "−"}
                      {concealed(Math.abs(hz.net.expected))}
                    </strong>
                    <small>
                      {hz.unconfirmedCount} {uiText("payment")}{" "}
                      {hz.unconfirmedCount === 1 ? "" : "s"}{" "}
                      {uiText("expected")}{" "}
                    </small>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {commitments && (
        <section
          className="panel section"
          aria-label={uiText("Housing commitments vs debt payments")}
        >
          <div className="panel-heading">
            <div>
              <h2>{uiText("Housing commitments vs debt payments")}</h2>
              <p>
                {uiText(
                  "Reuses your existing recurring schedules. Paid rent is an expense; future scheduled rent stays a housing cash-flow commitment and never becomes a loan or lowers today's Net Worth.",
                )}
              </p>
            </div>
          </div>

          <div className="panel-body commitments-breakdown-row">
            <div className="commitment-stat-box">
              <span className="muted">
                {uiText("Housing / Rent (monthly)")}
              </span>
              <strong>{concealed(commitments.housingRent.monthlyFils)}</strong>
              <small>
                {uiText("Next 30d:")}{" "}
                {concealed(commitments.housingRent.horizons[30])} ·{" "}
                {uiText("Next 90d:")}{" "}
                {concealed(commitments.housingRent.horizons[90])}
              </small>
            </div>
            <div className="commitment-stat-box">
              <span className="muted">{uiText("Debt payments (monthly)")}</span>
              <strong>{concealed(commitments.debtPayments.monthlyFils)}</strong>
              <small>
                {uiText("Next 30d:")}{" "}
                {concealed(commitments.debtPayments.horizons[30])} ·{" "}
                {uiText("Next 90d:")}{" "}
                {concealed(commitments.debtPayments.horizons[90])}
              </small>
            </div>
            <div className="commitment-stat-box">
              <span className="muted">
                {uiText("Other recurring expenses / mo")}
              </span>
              <strong>
                {concealed(commitments.otherExpenses.monthlyFils)}
              </strong>
              <small>
                {uiText("Next 30d:")}{" "}
                {concealed(commitments.otherExpenses.horizons[30])} ·{" "}
                {uiText("Utilities, subscriptions & bills")}
              </small>
            </div>
          </div>

          {(commitments.housingRent.schedules.length > 0 ||
            commitments.debtPayments.schedules.length > 0) && (
            <div className="panel-body commitment-columns">
              <div className="commitment-column">
                <h3>{uiText("Housing (Rent) schedules")}</h3>
                {commitments.housingRent.schedules.length === 0 ? (
                  <small className="muted">
                    {uiText(
                      "No active recurring rent schedule yet. Add a recurring expense named Rent to track housing commitments here.",
                    )}
                  </small>
                ) : (
                  <div className="commitment-schedule-list">
                    {commitments.housingRent.schedules.map((entry) => (
                      <div
                        key={entry.schedule.id}
                        className="commitment-schedule-row"
                      >
                        <div>
                          <strong>{entry.schedule.name}</strong>
                          <small className="muted">
                            {uiText(frequencyLabels[entry.schedule.frequency])}{" "}
                            · {entry.accountName}
                            {entry.nextScheduledDate
                              ? ` · ${uiText("Next")} ${formatShortDate(entry.nextScheduledDate)}`
                              : ""}
                          </small>
                        </div>
                        <strong>{concealed(entry.expectedAmount)}</strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="commitment-column">
                <h3>{uiText("Debt payment schedules")}</h3>
                {commitments.debtPayments.schedules.length === 0 ? (
                  <small className="muted">
                    {uiText(
                      "No active recurring debt payment schedules yet. Connect one from Net Worth or Recurring.",
                    )}
                  </small>
                ) : (
                  <div className="commitment-schedule-list">
                    {commitments.debtPayments.schedules.map((entry) => (
                      <div
                        key={entry.schedule.id}
                        className="commitment-schedule-row"
                      >
                        <div>
                          <strong>{entry.schedule.name}</strong>
                          <small className="muted">
                            {uiText(frequencyLabels[entry.schedule.frequency])}{" "}
                            · {entry.accountName}
                            {entry.targetAccountName
                              ? ` → ${entry.targetAccountName}`
                              : ""}
                            {entry.nextScheduledDate
                              ? ` · ${uiText("Next")} ${formatShortDate(entry.nextScheduledDate)}`
                              : ""}
                          </small>
                        </div>
                        <strong>{concealed(entry.expectedAmount)}</strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      <section className="panel section">
        <div className="panel-heading">
          <div>
            <h2>{uiText("Projected account balances")}</h2>
            <p>
              {" "}
              {uiText(
                "Current ledger balances adjusted for scheduled payments. Recorded balances stay untouched until you confirm.",
              )}{" "}
            </p>
          </div>
        </div>

        <div className="panel-bleed projected-table-wrap">
          <table className="projected-table">
            <thead>
              <tr>
                <th>{uiText("Account")}</th>
                <th>{uiText("Current balance")}</th>
                <th>{uiText("Scheduled 30d delta")}</th>
                <th>{uiText("Projected (30d)")}</th>
                <th>{uiText("Projected (60d)")}</th>
                <th>{uiText("Projected (90d)")}</th>
              </tr>
            </thead>
            <tbody>
              {forecast.accountProjections.map((ap) => (
                <tr key={ap.account.id}>
                  <td>
                    <b>{ap.account.name}</b>
                  </td>
                  <td>{concealed(ap.currentBalance)}</td>
                  <td>
                    <span
                      className={
                        ap.horizons[30].scheduledDelta >= 0 ? "green-text" : ""
                      }
                    >
                      {ap.horizons[30].scheduledDelta >= 0 ? "+" : "−"}
                      {concealed(Math.abs(ap.horizons[30].scheduledDelta))}
                    </span>
                  </td>
                  <td>
                    <b
                      className={
                        ap.horizons[30].projectedBalance < 0
                          ? "terracotta-text"
                          : ""
                      }
                    >
                      {concealed(ap.horizons[30].projectedBalance)}
                    </b>
                    {ap.horizons[30].hasRange && (
                      <small className="cell-sub">
                        ({concealed(ap.horizons[30].lowBalance)} –{" "}
                        {concealed(ap.horizons[30].highBalance)})
                      </small>
                    )}
                  </td>
                  <td>
                    <b
                      className={
                        ap.horizons[60].projectedBalance < 0
                          ? "terracotta-text"
                          : ""
                      }
                    >
                      {concealed(ap.horizons[60].projectedBalance)}
                    </b>
                  </td>
                  <td>
                    <b
                      className={
                        ap.horizons[90].projectedBalance < 0
                          ? "terracotta-text"
                          : ""
                      }
                    >
                      {concealed(ap.horizons[90].projectedBalance)}
                    </b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel section monthly-commitment-panel">
        <div className="panel-heading">
          <div>
            <h2>{uiText("Monthly recurring commitment breakdown")}</h2>
            <p>
              {uiText(
                "Analysis of fixed commitments vs variable estimated bills",
              )}
            </p>
          </div>
        </div>

        <div className="panel-body commitments-breakdown-row">
          <div className="commitment-stat-box">
            <span className="muted">{uiText("Fixed expenses / mo")}</span>
            <strong>
              {concealed(forecast.monthlyCommitment.fixedExpense)}
            </strong>
            <small>{uiText("Subscriptions, rent & contracts")}</small>
          </div>
          <div className="commitment-stat-box">
            <span className="muted">{uiText("Variable expenses / mo")}</span>
            <strong>
              {concealed(forecast.monthlyCommitment.variableExpense)}
            </strong>
            <small>{uiText("Estimated utilities & fluctuating bills")}</small>
          </div>
          <div className="commitment-stat-box">
            <span className="muted">
              {uiText("Total recurring expenses / mo")}
            </span>
            <strong>
              {concealed(forecast.monthlyCommitment.totalExpense)}
            </strong>
            <small>{uiText("Combined monthly commitment")}</small>
          </div>
          <div className="commitment-stat-box">
            <span className="muted">
              {uiText("Annualized recurring expenses")}
            </span>
            <strong>
              {concealed(forecast.monthlyCommitment.annualizedExpense)}
            </strong>
            <small>{uiText("12-month recurring expenditure")}</small>
          </div>
        </div>
      </section>
    </div>
  );
}
