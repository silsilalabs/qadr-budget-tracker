import { accountCurrency, type HouseholdExpense, type Ledger } from "./domain.ts";
import { computeGoalProgress, summarizeGoals, type GoalProgress, type GoalsSummary } from "./goals.ts";
import { computeLoanPayoffEstimate, type LoanPayoffEstimate } from "./loanPayoff.ts";
import { accountBalanceAsOf } from "./netWorth.ts";
import { buildIntelligentForecast, type ForecastItem } from "./recurringForecast.ts";

export interface PlanHub {
  goals: GoalsSummary;
  /** Active goals still short of target, closest to done first. */
  topGoals: GoalProgress[];
  /** Unpaid recurring items due in the next 30 days, soonest first. */
  upcoming: ForecastItem[];
  loans: LoanPayoffEstimate[];
  /** Open shared expenses you paid this month, per currency. */
  sharedPaid: { currency: string; amount: number; count: number }[];
}

/** Read-only selectors for the mobile Plan hub, reusing the detail pages' maths. */
export function buildPlanHub(input: {
  ledger: Ledger;
  sharedExpenses: readonly HouseholdExpense[];
  userId: string | null;
  todayIso: string;
}): PlanHub {
  const { ledger, todayIso } = input;
  const goals = ledger.goals ?? [];
  const contributions = ledger.goal_contributions ?? [];
  const topGoals = goals
    .filter((g) => g.status === "active" && g.current_amount < g.target_amount)
    .map((g) => computeGoalProgress(g, contributions, todayIso))
    .sort((a, b) => b.progressPercent - a.progressPercent)
    .slice(0, 3);

  const forecast = buildIntelligentForecast(ledger, todayIso);
  const in30 = forecast.horizons[30].toDate;
  const upcoming = forecast.upcomingItems.filter((i) => i.status !== "paid" && i.predictedDate <= in30)
    .sort((a, b) => a.predictedDate.localeCompare(b.predictedDate))
    .slice(0, 5);

  const plans = new Map((ledger.loan_payoff_plans ?? []).map((p) => [p.account_id, p]));
  const loans = ledger.accounts
    .filter((a) => a.is_loan)
    .map((a) =>
      computeLoanPayoffEstimate({
        loanAccount: a,
        currentBalanceFils: accountBalanceAsOf(a, ledger.transactions, todayIso),
        plan: plans.get(a.id) ?? null,
        accounts: ledger.accounts,
        schedules: ledger.recurring ?? [],
        asOfDate: todayIso,
      }),
    )
    .filter((e) => e.remainingDebtFils > 0);

  const month = todayIso.slice(0, 7);
  const paid = new Map<string, { currency: string; amount: number; count: number }>();
  for (const e of input.sharedExpenses) {
    if (e.status !== "open" || e.paid_by !== input.userId || !e.date.startsWith(month)) continue;
    const p = paid.get(e.currency) ?? { currency: e.currency, amount: 0, count: 0 };
    p.amount += e.amount;
    p.count++;
    paid.set(e.currency, p);
  }

  return {
    goals: summarizeGoals(goals),
    topGoals,
    upcoming,
    loans,
    sharedPaid: [...paid.values()],
  };
}

/** Currency for an upcoming item: its own, else its account's. */
export function upcomingCurrency(item: ForecastItem, ledger: Ledger): string {
  return item.currency ?? accountCurrency(ledger.accounts.find((a) => a.id === item.schedule.account_id));
}
