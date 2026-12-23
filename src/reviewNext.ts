import { budgetReport, NEAR_LIMIT_RATIO } from "./budgets.ts";
import { addDaysIso, type Ledger } from "./domain.ts";
import { computeGoalProgress } from "./goals.ts";
import { buildIntelligentForecast } from "./recurringForecast.ts";
import {
  capturedAlertQueueDetail,
  capturedAlertQueueLabel,
  summarizeCapturedAlertQueue,
  type QueueText,
} from "./triageInbox.ts";

export interface ReviewNextItem {
  id: string;
  kind: "imports" | "recurring" | "budget" | "goal";
  /** Lower numbers come first: imports, overdue bills, limits, due soon, pace. */
  priority: number;
  title: string;
  detail: string;
  actionLabel: string;
  target: "Inbox" | "Recurring" | "Budgets" | "Goals";
}

export function filterReviewNextItems(
  items: readonly ReviewNextItem[],
  dismissed: readonly string[] = [],
  limit = 5,
): ReviewNextItem[] {
  const hidden = new Set(dismissed);
  return items
    .filter((item) => !hidden.has(item.id))
    .sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id))
    .slice(0, Math.max(0, limit));
}

/** Derives work from today's ledger, never the dashboard's historical date range. */
export function buildReviewNext(
  ledger: Ledger,
  todayIso: string,
  options: {
    unparsedCount?: number;
    /** Foreign-currency amounts still estimated. */
    foreignCount?: number;
    dismissedIds?: readonly string[];
    text?: QueueText;
  } = {},
): ReviewNextItem[] {
  const text = options.text ?? ((s: string) => s);
  const items: ReviewNextItem[] = [];
  const queue = summarizeCapturedAlertQueue(
    ledger.captured_alerts,
    options.unparsedCount,
    options.foreignCount,
  );
  if (queue.totalNeedsReview)
    items.push({
      id: "imports",
      kind: "imports",
      priority: 10,
      title: capturedAlertQueueLabel(queue.totalNeedsReview, text),
      detail: capturedAlertQueueDetail(queue, text),
      actionLabel: text("Review"),
      target: "Inbox",
    });

  // "1 Dec", with the year only when it isn't this year.
  const shortDate = (iso: string) =>
    new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      ...(iso.slice(0, 4) === todayIso.slice(0, 4) ? {} : { year: "numeric" }),
      timeZone: "UTC",
    });

  // One row per schedule keeps a long overdue history from crowding out other work.
  const schedules = new Set<string>();
  const dueSoon = addDaysIso(todayIso, 7);
  const occurrences = buildIntelligentForecast(ledger, todayIso)
    .upcomingItems.filter(
      (item) => !item.isConfirmed && item.scheduledDate <= dueSoon,
    )
    .sort(
      (a, b) =>
        a.scheduledDate.localeCompare(b.scheduledDate) ||
        a.schedule.id.localeCompare(b.schedule.id),
    );
  for (const item of occurrences) {
    if (schedules.has(item.schedule.id)) continue;
    schedules.add(item.schedule.id);
    items.push({
      id: `recurring:${item.schedule.id}:${item.scheduledDate}`,
      kind: "recurring",
      priority: item.status === "overdue" ? 20 : 40,
      title: item.schedule.name,
      detail: text(
        item.status === "overdue"
          ? "Overdue since {date}"
          : "Unconfirmed · due {date}",
      ).replace("{date}", shortDate(item.scheduledDate)),
      actionLabel: text("Review recurring"),
      target: "Recurring",
    });
  }

  const month = todayIso.slice(0, 7);
  for (const row of budgetReport(ledger, month, month).rows) {
    if (row.ratio < NEAR_LIMIT_RATIO) continue;
    items.push({
      id: `budget:${row.category.id}:${month}`,
      kind: "budget",
      priority: row.ratio >= 1 ? 30 : 50,
      title: row.category.name,
      detail:
        row.budget === 0
          ? text("Spending against a zero budget")
          : text(
              row.ratio >= 1
                ? "At or over budget · {percent}% used"
                : "Near budget limit · {percent}% used",
            ).replace("{percent}", String(Math.floor(row.ratio * 100))),
      actionLabel: text("Review budgets"),
      target: "Budgets",
    });
  }
  for (const goal of ledger.goals ?? []) {
    if (
      goal.status !== "active" ||
      computeGoalProgress(goal, ledger.goal_contributions ?? [], todayIso)
        .healthStatus !== "behind"
    )
      continue;
    items.push({
      id: `goal:${goal.id}`,
      kind: "goal",
      priority: 60,
      title: goal.name,
      detail: text("Behind savings pace"),
      actionLabel: text("Review goals"),
      target: "Goals",
    });
  }
  return filterReviewNextItems(items, options.dismissedIds);
}
