import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  money,
  shiftMonth,
  today,
  type Budget,
  type Category,
  type Household,
  type HouseholdExpense,
  type HouseholdSettlement,
} from "./domain";
import { downloadBlob } from "./export";
import {
  householdMonthClose,
  monthCloseCsv,
  monthCloseText,
  type CloseLabels,
} from "./householdMonthClose";
import { translateText as uiText } from "./i18n";
import { oweLine } from "./householdPhrases";
import { Button } from "@silsilalabs/ui";

/** Month close for one household: spending, who paid, open balances, budgets, export. */
export function HouseholdMonthClosePanel({
  household,
  memberIds,
  userId,
  expenses,
  settlements,
  budgets,
  categories,
  memberLabel,
}: {
  household: Household;
  memberIds: string[];
  userId: string;
  expenses: HouseholdExpense[];
  settlements: HouseholdSettlement[];
  budgets: Budget[];
  categories: Category[];
  memberLabel: (userId: string | null) => string;
}) {
  const current = today().slice(0, 7);
  const [month, setMonth] = useState(current);
  const [copied, setCopied] = useState(false);
  const close = useMemo(
    () =>
      householdMonthClose({ household, month, memberIds, expenses, settlements, budgets }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [household, month, memberIds.join(","), expenses, settlements, budgets],
  );
  const labels: CloseLabels = {
    household: household.name,
    member: (id) => (id === userId ? uiText("You") : memberLabel(id)),
    category: (id) => categories.find((c) => c.id === id)?.name ?? uiText("Uncategorised"),
    t: uiText,
  };
  // Exports go to other members, so they name everyone instead of "you".
  const exportLabels: CloseLabels = { ...labels, member: memberLabel };

  async function copy() {
    try {
      await navigator.clipboard.writeText(monthCloseText(close, exportLabels));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="shared-expenses">
      <div className="household-section-label">{uiText("Month close")}</div>
      <div className="household-card-actions">
        <Button
          variant="text"
          size="sm"
          iconOnly
          type="button"
          aria-label={uiText("Previous month")}
          onClick={() => setMonth(shiftMonth(month, -1))}
        >
          <ChevronLeft size={16} className="rtl-flip" />
        </Button>
        <strong>{month}</strong>
        <Button
          variant="text"
          size="sm"
          iconOnly
          type="button"
          aria-label={uiText("Next month")}
          disabled={month >= current}
          onClick={() => setMonth(shiftMonth(month, 1))}
        >
          <ChevronRight size={16} className="rtl-flip" />
        </Button>
        <span className="shared-badge">
          {close.settled ? uiText("Settled") : uiText("Open")}
        </span>
      </div>

      <div className="household-list">
        <div className="household-member-row">
          <span className="household-member-name">{uiText("Spent")}</span>
          <span className="num">
            {close.spent.length
              ? close.spent.map((s) => money(s.amount, s.currency)).join(" · ")
              : uiText("No shared expenses this month.")}
          </span>
        </div>
        {close.byPayer.map((p) => (
          <div className="household-member-row" key={`${p.userId}|${p.currency}`}>
            <div className="household-member-info">
              <span className="household-member-name">{labels.member(p.userId)}</span>
              <span className="muted small">
                {uiText("Paid")} · {p.count}
              </span>
            </div>
            <span className="num">{money(p.amount, p.currency)}</span>
          </div>
        ))}
      </div>

      <div className="household-section-label">{uiText("Still owed at month end")}</div>
      {close.outstanding.length ? (
        <div className="household-list">
          {close.outstanding.map((b) => (
            <div className="household-member-row" key={`${b.from}|${b.to}|${b.currency}`}>
              <span className="household-member-name">
                {b.from
                  ? oweLine(b.from, b.to, userId, memberLabel, uiText)
                  : `${household.name} ${uiText("owes")} ${b.to === userId ? uiText("you") : memberLabel(b.to)}`}
              </span>
              <span className="num">{money(b.amount, b.currency)}</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="muted small">{uiText("All settled up.")}</p>
      )}

      {close.settlements.length > 0 && (
        <p className="muted small">
          {uiText("Settle-ups this month")}: {close.settlements.length}
        </p>
      )}

      {close.budgets.length > 0 && (
        <>
          <div className="household-section-label">{uiText("Shared budgets")}</div>
          <div className="household-list">
            {close.budgets.map((b) => (
              <div className="household-member-row" key={b.categoryId}>
                <div className="household-member-info">
                  <span className="household-member-name">{labels.category(b.categoryId)}</span>
                  <progress value={Math.min(b.actual, b.budget)} max={Math.max(b.budget, 1)} />
                </div>
                <span className="num">
                  {money(b.actual, b.currency)} / {money(b.budget, b.currency)}
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      <p className="muted small">
        {uiText(
          "Only shared amounts are included. Members' other account activity is never shown, and a paying account is named only when its owner shares that name.",
        )}
      </p>
      <div className="household-card-actions">
        <Button variant="secondary" type="button" onClick={() => void copy()}>
          {copied ? uiText("Copied") : uiText("Copy summary")}
        </Button>
        <Button
          variant="secondary"
          type="button"
          onClick={() =>
            downloadBlob(
              monthCloseCsv(close, exportLabels),
              `${household.name.replace(/[^\w-]+/g, "-")}-${month}.csv`,
              "text/csv;charset=utf-8",
            )
          }
        >
          {uiText("Download CSV")}
        </Button>
      </div>
    </div>
  );
}
