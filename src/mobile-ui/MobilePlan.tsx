import { Badge } from "@silsilalabs/ui";
import { useMemo, type ReactNode } from "react";
import { ChevronRight, Landmark, Repeat, Target, Users } from "lucide-react";
import { money, reportingCurrency, today, type HouseholdExpense, type Ledger } from "../domain";
import { translateText as uiText } from "../i18n";
import { buildPlanHub, upcomingCurrency } from "../planHub";
import { formatShortDate } from "../dates";

/** Read-only plan overview: goals, next bills, loans and shared spending, each linking to its page. */
export function MobilePlan({
  ledger,
  sharedExpenses,
  userId,
  hidden,
  onNavigate,
}: {
  ledger: Ledger;
  sharedExpenses: HouseholdExpense[];
  userId: string | null;
  hidden: boolean;
  onNavigate: (page: string) => void;
}) {
  const todayIso = today();
  const hub = useMemo(
    () => buildPlanHub({ ledger, sharedExpenses, userId, todayIso }),
    [ledger, sharedExpenses, userId, todayIso],
  );
  const show = (amount: number, currency: string) => (hidden ? "••••" : money(amount, currency));
  const repCurr = reportingCurrency(ledger);

  const link = (page: string, icon: ReactNode, label: string, right: string) => (
    <button key={`${page}|${label}`} type="button" className="m-pref-row" onClick={() => onNavigate(page)}>
      <span className="m-pref-left">
        {icon}
        <span>{label}</span>
      </span>
      <span className="m-pref-right m-num">
        <span>{right}</span>
        <ChevronRight size={15} className="rtl-flip" />
      </span>
    </button>
  );

  return (
    <div className="m-page">
      <h2 className="m-section-title">{uiText("Savings Goals")}</h2>
      <div className="m-list-card">
        {link(
          "Goals",
          <Target size={16} />,
          `${hub.goals.overallPercent}% ${uiText("saved")}`,
          `${show(hub.goals.totalSaved, repCurr)} / ${show(hub.goals.totalTarget, repCurr)}`,
        )}
        {hub.topGoals.map((g) => (
          <div className="m-pref-row" key={g.goal.id}>
            <span className="m-pref-left">
              <span>{g.goal.emoji} {g.goal.name}</span>
            </span>
            <span className="m-pref-right m-num">{g.progressPercent}%</span>
          </div>
        ))}
      </div>

      <h2 className="m-section-title">{uiText("Next 30 days")}</h2>
      <div className="m-list-card">
        {link("Recurring", <Repeat size={16} />, uiText("Recurring & Bills"), String(hub.upcoming.length))}
        {hub.upcoming.map((i) => (
          <div className="m-pref-row" key={`${i.schedule.id}|${i.scheduledDate}`}>
            <span className="m-pref-left">
              <span>{formatShortDate(i.predictedDate)} · {i.schedule.name}</span>
            </span>
            <span className="m-pref-right m-num">
              {i.status === "overdue" && (
                <Badge tone="danger" size="sm" className="m-mini-tag">
                  {uiText("Overdue")}
                </Badge>
              )}
              {show(i.expectedAmount, upcomingCurrency(i, ledger))}
            </span>
          </div>
        ))}
      </div>

      {hub.loans.length > 0 && (
        <>
          <h2 className="m-section-title">{uiText("Loans")}</h2>
          <div className="m-list-card">
            {hub.loans.map((l) =>
              link(
                "Net Worth",
                <Landmark size={16} />,
                l.estimatedPayoffMonth
                  ? `${l.accountName} · ${uiText("paid off")} ${l.estimatedPayoffMonth}`
                  : l.accountName,
                show(l.remainingDebtFils, l.currency),
              ),
            )}
          </div>
        </>
      )}

      <h2 className="m-section-title">{uiText("Household")}</h2>
      <div className="m-list-card">
        {link(
          "Household",
          <Users size={16} />,
          uiText("Settle up"),
          hub.sharedPaid.length
            ? hub.sharedPaid.map((p) => show(p.amount, p.currency)).join(" · ")
            : "—",
        )}
      </div>
      {hub.sharedPaid.length > 0 && (
        <p className="m-page-sub">{uiText("Shared expenses you paid this month.")}</p>
      )}
    </div>
  );
}
