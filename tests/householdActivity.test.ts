import assert from "node:assert/strict";
import test from "node:test";
import type { HouseholdActivity } from "../src/domain.ts";
import { describeActivity } from "../src/householdActivity.ts";

const names: Record<string, string> = { u1: "Sam", u2: "Lee" };
const label = (id: string | null) => (id && names[id]) || "A former member";
const fmt = (amount: number, currency: string) => `${currency} ${(amount / 100).toFixed(2)}`;
const row = (kind: HouseholdActivity["kind"], details: HouseholdActivity["details"], actor = "u1") =>
  ({ id: "x", household_id: "h", actor_id: actor, kind, subject_id: null, details, created: "2026-06-01T10:00:00Z" }) as HouseholdActivity;

test("describes each kind of household activity", () => {
  assert.equal(describeActivity(row("expense_shared", { payee: "Groceries", amount: 4500, currency: "AED" }), label, fmt),
    "Sam shared Groceries, AED 45.00");
  assert.equal(describeActivity(row("settled", { from_user: "u2", to_user: "u1", amount: 1000, currency: "AED" }), label, fmt),
    "Lee paid Sam AED 10.00");
  assert.equal(describeActivity(row("settled", { from_user: null, to_user: "u2", amount: 500, currency: "USD" }), label, fmt),
    "The household paid Lee USD 5.00");
  assert.equal(describeActivity(row("member_joined", { user_id: "u2" }, "u2"), label, fmt), "Lee joined the household");
  assert.equal(describeActivity(row("member_left", { user_id: "u2" }, "u2"), label, fmt), "Lee left the household");
  assert.equal(describeActivity(row("member_removed", { user_id: "u2" }), label, fmt), "Sam removed Lee");
  assert.equal(describeActivity(row("role_changed", { user_id: "u2", from: "editor", to: "viewer" }), label, fmt),
    "Lee is now Viewer");
});

test("copes with people who have gone and odd details", () => {
  assert.equal(describeActivity(row("expense_shared", { amount: "x" }, "gone"), label, fmt),
    "A former member shared an expense, AED 0.00");
  assert.equal(describeActivity(row("member_joined", { user_id: "gone" }), label, fmt), "A former member joined the household");
});

import { formatMinor, pushFor, sameSecret } from "../supabase/functions/household-activity-push/message.ts";

const pushRow = (kind: string, details: Record<string, unknown>, actor: string | null = "u1") =>
  ({ id: "r1", household_id: "h", actor_id: actor, kind, subject_id: (details.user_id as string) ?? null, details });
const pushName = (id: string | null) => (id && names[id]) || "Someone";

test("household pushes read naturally for each member", () => {
  assert.equal(pushFor(pushRow("expense_shared", { payee: "Groceries", amount: 4500, currency: "AED" }), "Home", "u2", pushName)?.body,
    "Sam shared Groceries: AED 45.00");
  assert.equal(pushFor(pushRow("expense_shared", { amount: 4500 }), "Home", "u1", pushName), null,
    "nobody is told about what they did themselves");
  assert.equal(pushFor(pushRow("settled", { from_user: "u1", to_user: "u2", amount: 1000, currency: "AED" }), "Home", "u2", pushName)?.body,
    "Sam paid you AED 10.00");
  assert.equal(pushFor(pushRow("settled", { from_user: null, to_user: "u2", amount: 1000, currency: "JOD" }, "u1"), "Home", "u3", pushName)?.body,
    "Home paid Lee JOD 1.000");
  assert.equal(pushFor(pushRow("role_changed", { user_id: "u2", to: "viewer" }), "Home", "u2", pushName)?.body, "You're now a viewer");
  assert.equal(pushFor(pushRow("role_changed", { user_id: "u2", to: "owner" }), "Home", "u3", pushName)?.body, "Lee is now an owner");
  assert.equal(pushFor(pushRow("member_joined", { user_id: "u2" }, "u2"), "Home", "u1", pushName)?.body, "Lee joined the household");
  assert.equal(pushFor(pushRow("member_joined", { user_id: "u2" }, "u2"), "Home", "u1", pushName)?.title, "Home");
  assert.equal(pushFor(pushRow("something_new", {}), "Home", "u2", pushName), null);
});

test("push helpers handle odd input", () => {
  assert.equal(formatMinor("x", "nope"), "AED 0.00");
  assert.equal(sameSecret("abc", "abc"), true);
  assert.equal(sameSecret("abc", "abd"), false);
  assert.equal(sameSecret("", ""), false, "an unset secret never matches");
  assert.equal(sameSecret("abc", "abcd"), false);
});

test("a settle-up counted from a transfer says so", () => {
  assert.equal(
    describeActivity(row("settled", { from_user: null, to_user: "u1", amount: 1000, currency: "AED", linked: true }), label, fmt),
    "The household paid Sam AED 10.00 · a transfer from Activity",
  );
});

import { activityLine, groupActivity } from "../src/householdActivity.ts";

const words = { label, selfId: "u1", householdName: "Home", fmt };
const at = (id: string, kind: HouseholdActivity["kind"], details: HouseholdActivity["details"], created: string, actor = "u1", subject: string | null = null) =>
  ({ id, household_id: "h", actor_id: actor, kind, subject_id: subject, details, created }) as HouseholdActivity;

test("the feed writes you as you, mid-sentence too", () => {
  const paid = activityLine(at("s", "settled", { from_user: null, to_user: "u1", amount: 356500, currency: "AED", linked: true }, "2026-12-15T06:30:00Z"), words);
  assert.equal(paid.text, "Home paid you back");
  assert.equal(paid.amount, "AED 3565.00");
  assert.equal(paid.note, "Counted from a transfer in Activity");
  assert.equal(activityLine(at("e", "expense_shared", { payee: "Groceries", amount: 4500 }, "2026-12-15T06:30:00Z"), words).text,
    "You shared Groceries");
  assert.equal(activityLine(at("p", "settled", { from_user: "u2", to_user: "u1", amount: 100 }, "2026-12-15T06:30:00Z"), words).text,
    "Lee paid you");
});

test("expenses shared together fold into one row, and undone settle-ups drop out", () => {
  const rows = [
    at("a", "expense_shared", { payee: "Noon Food", amount: 1000, currency: "AED" }, "2026-12-15T09:00:00Z"),
    at("b", "expense_shared", { payee: "Noon Food", amount: 2000, currency: "AED" }, "2026-12-15T08:59:00Z"),
    at("c", "expense_shared", { payee: "Noon Minutes", amount: 500, currency: "AED" }, "2026-12-15T08:58:00Z"),
    at("old", "settled", { to_user: "u1", amount: 356500, currency: "AED" }, "2026-12-15T05:53:00Z", "u1", "gone"),
    at("new", "settled", { to_user: "u1", amount: 356500, currency: "AED", linked: true }, "2026-12-15T10:00:00Z", "u1", "live"),
    at("d", "expense_shared", { payee: "Rent", amount: 9000, currency: "AED" }, "2026-12-15T07:00:00Z", "u2"),
  ];
  const days = groupActivity(rows, words, new Set(["live"]));
  assert.equal(days.length, 1);
  const groups = days[0].groups;
  assert.deepEqual(groups.map((g) => g.id), ["new", "group-a", "d"]);
  assert.equal(groups[1].text, "You shared 3 expenses");
  assert.equal(groups[1].amount, "AED 35.00");
  assert.equal(groups[1].note, "Noon Food ×2 · Noon Minutes");
  assert.equal(groups[1].items.length, 3);
  assert.equal(groups[2].text, "Lee shared Rent");
  assert.equal(groupActivity(rows, words).flatMap((d) => d.groups).filter((g) => g.tone === "settle").length, 2,
    "without the live list nothing is dropped");
});
