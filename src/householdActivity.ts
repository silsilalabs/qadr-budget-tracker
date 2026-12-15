import { mainCurrency } from "./currency.ts";
import type { HouseholdActivity, HouseholdRole } from "./domain.ts";
import { HOUSEHOLD_ROLE_LABELS } from "./household.ts";

const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? n : 0;
};

/**
 * One line of the household activity feed, e.g. "Sam shared Groceries, AED 45.00".
 * `label` names a member by user id, `fmt` formats minor units, `t` translates.
 */
export function describeActivity(
  a: HouseholdActivity,
  label: (userId: string | null) => string,
  fmt: (amount: number, currency: string) => string,
  t: (english: string) => string = (s) => s,
): string {
  const d = a.details ?? {};
  const actor = label(a.actor_id);
  const amount = () => fmt(num(d.amount), str(d.currency) || mainCurrency());
  switch (a.kind) {
    case "expense_shared":
      return `${actor} ${t("shared")} ${str(d.payee) || t("an expense")}, ${amount()}`;
    case "settled": {
      const line = d.from_user
        ? `${label(str(d.from_user))} ${t("paid")} ${label(str(d.to_user))} ${amount()}`
        : `${t("The household paid")} ${label(str(d.to_user))} ${amount()}`;
      // Counted from a transfer already in Activity.
      return d.linked === true ? `${line} · ${t("a transfer from Activity")}` : line;
    }
    case "member_joined":
      return `${label(str(d.user_id) || a.subject_id)} ${t("joined the household")}`;
    case "member_left":
      return `${label(str(d.user_id) || a.subject_id)} ${t("left the household")}`;
    case "member_removed":
      return `${actor} ${t("removed")} ${label(str(d.user_id) || a.subject_id)}`;
    case "role_changed": {
      const role = HOUSEHOLD_ROLE_LABELS[str(d.to) as HouseholdRole] ?? str(d.to);
      return `${label(str(d.user_id) || a.subject_id)} ${t("is now")} ${t(role)}`;
    }
    default:
      return t("Something changed in the household");
  }
}

export type ActivityTone = "share" | "settle" | "member";

/** One thing that happened, split into what the feed shows in each column. */
export interface ActivityLine {
  id: string;
  tone: ActivityTone;
  /** What happened, without the amount: "You shared Groceries". */
  text: string;
  /** The amount on its own, when there is one. */
  amount?: string;
  /** A second, quieter line. */
  note?: string;
  created: string;
}

/**
 * A row of the feed: one line, or several expenses one person shared on the
 * same day, folded into one ("You shared 12 expenses") with the lines inside.
 */
export interface ActivityGroup extends ActivityLine {
  items: ActivityLine[];
}

export interface ActivityDay {
  /** Local calendar day, YYYY-MM-DD. */
  day: string;
  groups: ActivityGroup[];
}

export interface ActivityWords {
  /** Names a member by user id. */
  label: (userId: string | null) => string;
  /** The signed-in member, named "You" or "you" instead of by label. */
  selfId?: string | null;
  /** The household's name, for settle-ups the household paid. */
  householdName: string;
  fmt: (amount: number, currency: string) => string;
  t?: (english: string) => string;
}

const fill = (template: string, vars: Record<string, string>) =>
  template.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);

/** The feed's columns for one row, with "you" written in its place. */
export function activityLine(a: HouseholdActivity, w: ActivityWords): ActivityLine {
  const t = w.t ?? ((s: string) => s);
  const d = a.details ?? {};
  const who = (id: string | null, start: boolean) =>
    id && w.selfId && id === w.selfId ? t(start ? "You" : "you") : w.label(id);
  const amount = () => w.fmt(num(d.amount), str(d.currency) || mainCurrency());
  const base = { id: a.id, created: a.created };
  switch (a.kind) {
    case "expense_shared":
      return {
        ...base,
        tone: "share",
        text: fill(t("{who} shared {what}"), {
          who: who(a.actor_id, true),
          what: str(d.payee) || t("an expense"),
        }),
        amount: amount(),
      };
    case "settled":
      return {
        ...base,
        tone: "settle",
        text: d.from_user
          ? fill(t("{payer} paid {payee}"), {
              payer: who(str(d.from_user), true),
              payee: who(str(d.to_user), false),
            })
          : fill(t("{household} paid {payee} back"), {
              household: w.householdName,
              payee: who(str(d.to_user), false),
            }),
        amount: amount(),
        note: d.linked === true ? t("Counted from a transfer in Activity") : undefined,
      };
    default:
      return {
        ...base,
        tone: "member",
        text: describeActivity(a, (id) => who(id, true), w.fmt, t),
      };
  }
}

/** Local calendar day of a timestamp, YYYY-MM-DD. */
export function localDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Newest first, grouped by day. Expenses one person shared in a row on the
 * same day fold into one row. A settle-up that was undone since is left out
 * (pass the ids of the settle-ups that still exist), so a redone settle-up
 * doesn't look like it was paid twice.
 */
export function groupActivity(
  rows: HouseholdActivity[],
  w: ActivityWords,
  liveSettlementIds?: ReadonlySet<string>,
): ActivityDay[] {
  const t = w.t ?? ((s: string) => s);
  const kept = rows
    .filter(
      (a) =>
        a.kind !== "settled" ||
        !liveSettlementIds ||
        !a.subject_id ||
        liveSettlementIds.has(a.subject_id),
    )
    .sort((a, b) => b.created.localeCompare(a.created));
  const days: ActivityDay[] = [];
  let run: HouseholdActivity[] = [];
  const flush = () => {
    if (!run.length) return;
    const day = days[days.length - 1];
    const lines = run.map((a) => activityLine(a, w));
    if (lines.length === 1) {
      day.groups.push({ ...lines[0], items: [] });
    } else {
      const first = run[0];
      const totals = new Map<string, number>();
      const payees = new Map<string, number>();
      for (const a of run) {
        const cur = str(a.details?.currency) || mainCurrency();
        totals.set(cur, (totals.get(cur) ?? 0) + num(a.details?.amount));
        const payee = str(a.details?.payee) || t("an expense");
        payees.set(payee, (payees.get(payee) ?? 0) + 1);
      }
      const named = [...payees.entries()].sort((x, y) => y[1] - x[1]);
      const shown = named
        .slice(0, 3)
        .map(([name, n]) => (n > 1 ? `${name} ×${n}` : name));
      if (named.length > 3) {
        shown.push(fill(t("{count} more"), { count: String(named.length - 3) }));
      }
      day.groups.push({
        id: `group-${first.id}`,
        tone: "share",
        created: first.created,
        text: fill(t("{who} shared {count} expenses"), {
          who: activityWho(first, w),
          count: String(run.length),
        }),
        amount: [...totals.entries()].map(([cur, sum]) => w.fmt(sum, cur)).join(" + "),
        note: shown.join(" · "),
        items: lines,
      });
    }
    run = [];
  };
  for (const a of kept) {
    const day = localDay(a.created);
    if (days[days.length - 1]?.day !== day) {
      flush();
      days.push({ day, groups: [] });
    }
    if (a.kind === "expense_shared" && (!run.length || run[0].actor_id === a.actor_id)) {
      run.push(a);
      continue;
    }
    flush();
    if (a.kind === "expense_shared") {
      run.push(a);
    } else {
      days[days.length - 1].groups.push({ ...activityLine(a, w), items: [] });
    }
  }
  flush();
  return days;
}

function activityWho(a: HouseholdActivity, w: ActivityWords): string {
  const t = w.t ?? ((s: string) => s);
  return a.actor_id && w.selfId && a.actor_id === w.selfId ? t("You") : w.label(a.actor_id);
}
