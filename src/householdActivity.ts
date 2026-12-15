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
  const amount = () => fmt(num(d.amount), str(d.currency) || "AED");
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
