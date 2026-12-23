import { translateText as uiText } from "./i18n";
import { useMemo, useState } from "react";
import {
  ArrowDownLeft,
  Check,
  ChevronDown,
  Info,
  Pencil,
  ReceiptText,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { accountCurrency, money, type Ledger } from "./domain.ts";
import {
  transactionLabel,
  type DetectedPattern,
  type MatchCandidate,
  type ReconciliationResult,
} from "./recurringAutomation.ts";
import {
  categoryHintLabels,
  formatFullDate,
  formatShortDate,
  frequencyLabels,
} from "./RecurringView";
import { Button } from "@silsilalabs/ui";

export function RecurringSuggestionsTab({
  ledger,
  detectedPatterns,
  reconciliation,
  suggestionsBadgeCount,
  busy,
  onAcceptPattern,
  onEditPattern,
  onDismissPattern,
  onConfirmMatchCandidate,
  onDismissMatchCandidate,
  onRunReconciliation,
}: {
  ledger: Ledger;
  detectedPatterns: DetectedPattern[];
  reconciliation: ReconciliationResult;
  suggestionsBadgeCount: number;
  busy: boolean;
  onAcceptPattern?: (pattern: DetectedPattern) => Promise<void> | void;
  onEditPattern?: (pattern: DetectedPattern) => void;
  onDismissPattern?: (patternKey: string) => Promise<void> | void;
  onConfirmMatchCandidate?: (candidate: MatchCandidate) => Promise<void> | void;
  onDismissMatchCandidate?: (matchKey: string) => Promise<void> | void;
  onRunReconciliation?: () => Promise<void> | void;
}) {
  const [expandedPattern, setExpandedPattern] = useState<string | null>(null);

  const accountById = useMemo(
    () => new Map(ledger.accounts.map((a) => [a.id, a])),
    [ledger.accounts],
  );
  const categoryById = useMemo(
    () => new Map(ledger.categories.map((c) => [c.id, c])),
    [ledger.categories],
  );

  const activePatterns = useMemo(
    () => detectedPatterns.filter((p) => p.status === "active"),
    [detectedPatterns],
  );
  const pastPatterns = useMemo(
    () => detectedPatterns.filter((p) => p.status === "ended"),
    [detectedPatterns],
  );

  const renderPatternCard = (pattern: DetectedPattern) => {
    const isExpanded = expandedPattern === pattern.patternKey;
    const cat = categoryById.get(pattern.categoryId ?? "");
    const acc = accountById.get(pattern.accountId);
    return (
      <article className="suggestion-card" key={pattern.patternKey}>
        <div className="card-top">
          <span className="card-kind-badge">
            <Sparkles size={14} />
            {categoryHintLabels[pattern.categoryHint] ?? pattern.categoryHint}
          </span>
          <span className={`confidence-pill ${pattern.confidenceTier}`}>
            {Math.round(pattern.confidence * 100)}%{" "}
            {pattern.confidenceTier === "high"
              ? uiText("High")
              : uiText("Medium")}{" "}
            {uiText("confidence")}{" "}
          </span>
        </div>

        <div className="card-main">
          <div className="card-heading-row">
            <div>
              <h4>{pattern.displayName}</h4>
              <p className="card-subtitle">
                {frequencyLabels[pattern.frequency]} · {pattern.type} ·{" "}
                {acc?.name ?? "Account"} {cat ? `· ${cat.name}` : ""}
              </p>
              {pattern.status === "ended" && (
                <p className="card-subtitle">
                  {" "}
                  {uiText("Ended · paid")} {formatFullDate(pattern.firstDate)} –{" "}
                  {formatFullDate(pattern.lastDate)}
                </p>
              )}
            </div>
            <div className="card-amount">
              <b>
                {pattern.amountType === "variable" ? "≈ " : ""}
                {money(pattern.estimatedAmount, accountCurrency(acc))}
              </b>
              <small>
                {pattern.amountType === "variable"
                  ? `Range ${money(pattern.minAmount, accountCurrency(acc))} – ${money(pattern.maxAmount, accountCurrency(acc))}`
                  : uiText("Consistent amount")}
              </small>
            </div>
          </div>

          <div className="pattern-explanation-box">
            <Info size={14} />
            <span>{pattern.explanation}</span>
          </div>

          <div className="supporting-disclosure">
            <Button
              variant="text"
              size="sm"
              className="disclosure-btn"
              type="button"
              onClick={() =>
                setExpandedPattern(isExpanded ? null : pattern.patternKey)
              }
            >
              {isExpanded ? uiText("Hide") : uiText("View")}{" "}
              {pattern.supportingTransactions.length}{" "}
              {uiText("supporting transactions")}{" "}
              <ChevronDown
                size={14}
                style={{
                  transform: isExpanded ? "rotate(180deg)" : "none",
                }}
              />
            </Button>

            {isExpanded && (
              <div className="supporting-list">
                {pattern.supportingTransactions.map((tx) => (
                  <div className="supporting-row" key={tx.id}>
                    <span>{formatShortDate(tx.date)}</span>
                    <span className="supporting-payee">
                      {transactionLabel(tx)}
                    </span>
                    <b>
                      {money(
                        tx.amount,
                        accountCurrency(accountById.get(tx.account_id)),
                      )}
                    </b>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="card-actions">
          <Button
            variant="secondary"
            size="sm"
            type="button"
            disabled={busy}
            onClick={() => onDismissPattern?.(pattern.patternKey)}
          >
            {" "}
            {uiText("Dismiss")}{" "}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            type="button"
            disabled={busy}
            onClick={() => onEditPattern?.(pattern)}
          >
            <Pencil size={13} />{" "}
            {uiText(pattern.resumesScheduleId ? "Edit & resume" : "Edit & create")}{" "}
          </Button>
          <Button
            variant="primary"
            size="sm"
            type="button"
            disabled={busy}
            onClick={() => onAcceptPattern?.(pattern)}
          >
            <Check size={14} />{" "}
            {pattern.status === "ended"
              ? uiText("Add to history")
              : pattern.resumesScheduleId
                ? uiText("Resume schedule")
                : uiText("Accept & schedule")}
          </Button>
        </div>
      </article>
    );
  };

  return (
    <section className="panel section suggestions-tab-content">
      <div className="panel-heading recurring-panel-head">
        <div>
          <h2>
            {" "}
            {uiText("Recurring suggestions & match reviews")}{" "}
            <span className="count">{suggestionsBadgeCount}</span>
          </h2>
          <p>
            {" "}
            {uiText(
              "Statistical pattern detection across your transaction history and bank imports. Nothing is scheduled or altered until you accept.",
            )}{" "}
          </p>
        </div>
        {onRunReconciliation && (
          <Button
            variant="secondary"
            size="sm"
            type="button"
            disabled={busy}
            onClick={onRunReconciliation}
          >
            <RefreshCw size={14} /> {uiText("Scan transactions")}{" "}
          </Button>
        )}
      </div>

      {reconciliation.reviewCandidates.length > 0 && (
        <div className="review-candidates-block">
          <div className="sub-block-heading">
            <span className="eyebrow amber">
              {uiText("MATCH CONFIRMATION NEEDED")}
            </span>
            <h3>
              {" "}
              {uiText("Transactions matching existing schedules (")}{" "}
              {reconciliation.reviewCandidates.length})
            </h3>
            <p>
              {" "}
              {uiText(
                "These transactions resemble your scheduled payments but had slight amount/date variance or multiple possible matches.",
              )}{" "}
            </p>
          </div>

          <div className="suggestion-cards-grid">
            {reconciliation.reviewCandidates.map((candidate) => (
              <article
                className="suggestion-card review-card"
                key={candidate.matchKey}
              >
                <div className="card-top">
                  <span className="card-kind-badge">
                    {candidate.schedule.type === "income" ? (
                      <ArrowDownLeft size={14} />
                    ) : (
                      <ReceiptText size={14} />
                    )}{" "}
                    {uiText("Match Candidate")}{" "}
                  </span>
                  <span className="confidence-pill medium">
                    {Math.round(candidate.confidence * 100)}
                    {uiText("% match")}{" "}
                  </span>
                </div>

                <div className="card-main">
                  <h4>{candidate.schedule.name}</h4>
                  <p className="card-detail-line">
                    {" "}
                    {uiText("Scheduled for")}{" "}
                    <b>{formatShortDate(candidate.occurrenceDate)}</b> (
                    {money(
                      candidate.schedule.amount,
                      candidate.schedule.currency ??
                        accountCurrency(
                          accountById.get(candidate.schedule.account_id),
                        ),
                    )}
                    )
                  </p>

                  <div className="match-tx-preview">
                    <span className="preview-label">
                      {uiText("Bank transaction:")}
                    </span>
                    <b>{transactionLabel(candidate.transaction)}</b>
                    <span>
                      {formatShortDate(candidate.transaction.date)} ·{" "}
                      {money(
                        candidate.transaction.amount,
                        accountCurrency(
                          accountById.get(candidate.transaction.account_id),
                        ),
                      )}
                    </span>
                  </div>

                  <div className="reasons-pill-row">
                    {candidate.reasons.map((r) => (
                      <span className="reason-tag" key={r}>
                        {r}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="card-actions">
                  <Button
                    variant="secondary"
                    size="sm"
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      onDismissMatchCandidate?.(candidate.matchKey)
                    }
                  >
                    {" "}
                    {uiText("Dismiss")}{" "}
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    type="button"
                    disabled={busy}
                    onClick={() => onConfirmMatchCandidate?.(candidate)}
                  >
                    <Check size={14} /> {uiText("Confirm match")}{" "}
                  </Button>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      <div className="detected-patterns-block">
        <div className="sub-block-heading">
          <span className="eyebrow green">
            {uiText("UNSCHEDULED RECURRING PATTERNS")}
          </span>
          <h3>
            {uiText("Discovered from your history (")}
            {activePatterns.length})
          </h3>
          <p>
            {" "}
            {uiText(
              "Deterministic frequency analysis over your historical transactions and bank statements.",
            )}{" "}
          </p>
        </div>

        {activePatterns.length ? (
          <div className="suggestion-cards-grid">
            {activePatterns.map(renderPatternCard)}
          </div>
        ) : (
          <div className="empty">
            <Check size={28} />
            <h3>{uiText("All caught up")}</h3>
            <p>
              {" "}
              {uiText(
                "No unscheduled recurring patterns detected in your recent transactions. As you record transactions or import bank statements, new patterns will appear here.",
              )}{" "}
            </p>
          </div>
        )}
      </div>

      {pastPatterns.length > 0 && (
        <div className="detected-patterns-block">
          <div className="sub-block-heading">
            <span className="eyebrow">{uiText("PAST RECURRING PAYMENTS")}</span>
            <h3>
              {uiText("Stopped series (")}
              {pastPatterns.length})
            </h3>
            <p>
              {" "}
              {uiText(
                "Subscriptions, instalments and bills that used to repeat but have stopped. Adding one keeps it as an ended schedule with its payments linked, without any future due dates.",
              )}{" "}
            </p>
          </div>
          <div className="suggestion-cards-grid">
            {pastPatterns.map(renderPatternCard)}
          </div>
        </div>
      )}
    </section>
  );
}
