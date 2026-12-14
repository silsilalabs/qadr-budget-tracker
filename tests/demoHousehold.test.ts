import assert from "node:assert/strict";
import test from "node:test";
import { demoLedger } from "../src/demo.ts";
import {
  DEMO_HOME_CATEGORY,
  DEMO_HOUSEHOLD_ID,
  DEMO_JOINT_ACCOUNT_ID,
  DEMO_PARTNER_ID,
  DEMO_USER_ID,
  clearDemoHousehold,
  demoExpenseShares,
  demoHouseholdActivity,
  demoHouseholdLedger,
  demoHouseholdStore,
  demoHouseholdView,
  demoSampleHousehold,
  evenShares,
  seedDemoHousehold,
  withDemoHouseholdLedger,
  withoutDemoHousehold,
  withoutHouseholdOwned,
} from "../src/demoHousehold.ts";
import { householdMonthClose } from "../src/householdMonthClose.ts";
import { splitDebts } from "../src/sharedExpenses.ts";

const TODAY = "2026-06-15";

test("the demo household has you, a partner and a pending invite", () => {
  const s = demoSampleHousehold(DEMO_USER_ID, "demo@qadr.local", TODAY);
  assert.equal(s.households[0].id, DEMO_HOUSEHOLD_ID);
  assert.equal(s.households[0].settle_mode, "split");
  assert.deepEqual(s.members.map((m) => [m.user_id, m.role, m.status]), [
    [DEMO_USER_ID, "owner", "active"],
    [DEMO_PARTNER_ID, "editor", "active"],
    [null, "viewer", "pending"],
  ]);
  assert.ok(
    s.members.every(
      (m) => !m.member_email || m.member_email === "demo@qadr.local" || m.member_email.endsWith("@example.com"),
    ),
    "only made-up emails",
  );
});

test("shared expenses span this month and last, each with its parts", () => {
  const s = demoSampleHousehold(DEMO_USER_ID, "demo@qadr.local", TODAY);
  const { expenses } = s.shared;
  assert.ok(expenses.length >= 8);
  assert.ok(expenses.every((e) => e.date <= TODAY && e.household_id === DEMO_HOUSEHOLD_ID));
  assert.ok(expenses.some((e) => e.date.startsWith("2026-06")));
  assert.ok(expenses.some((e) => e.date.startsWith("2026-05")));
  assert.ok(expenses.some((e) => e.paid_by === DEMO_USER_ID));
  assert.ok(expenses.some((e) => e.paid_by === DEMO_PARTNER_ID));
  for (const e of expenses) {
    const sum = (e.shares ?? []).reduce((t, p) => t + p.amount, 0);
    assert.equal(sum, e.amount, `${e.payee}'s parts add up`);
  }
  assert.ok(
    expenses.some((e) => e.shares?.some((p) => p.amount !== e.amount / 2)),
    "one expense is split unevenly",
  );
});

test("last month is settled and this month you owe the partner", () => {
  const s = demoSampleHousehold(DEMO_USER_ID, "demo@qadr.local", TODAY);
  const members = [DEMO_USER_ID, DEMO_PARTNER_ID];
  const debts = splitDebts(DEMO_HOUSEHOLD_ID, members, s.shared.expenses, s.shared.settlements);
  assert.equal(debts.length, 1);
  assert.equal(debts[0].from, DEMO_USER_ID);
  assert.equal(debts[0].to, DEMO_PARTNER_ID);
  assert.ok(debts[0].amount > 0);

  const ledger = demoHouseholdLedger(TODAY);
  const close = (month: string) =>
    householdMonthClose({
      household: s.households[0],
      month,
      memberIds: members,
      expenses: s.shared.expenses,
      settlements: s.shared.settlements,
      budgets: ledger.budgets,
    });
  assert.equal(close("2026-05").settled, true);
  assert.equal(close("2026-06").settled, false);
  assert.ok(close("2026-06").budgets.length > 0, "month close shows the household's budgets");
});

test("the activity feed shows joins, shared expenses and settle-ups, newest first", () => {
  const s = demoSampleHousehold(DEMO_USER_ID, "demo@qadr.local", TODAY);
  const feed = demoHouseholdActivity(DEMO_HOUSEHOLD_ID, s);
  const kinds = new Set(feed.map((a) => a.kind));
  assert.deepEqual([...kinds].sort(), ["expense_shared", "member_joined", "settled"]);
  assert.ok(feed.every((a, i) => i === 0 || feed[i - 1].created >= a.created));
  assert.ok(feed.filter((a) => a.kind === "member_joined").every((a) => a.actor_id === DEMO_PARTNER_ID));
});

test("even shares give the odd fils to the first people", () => {
  assert.deepEqual(evenShares(1001, ["a", "b"]), [
    { user_id: "a", amount: 501 },
    { user_id: "b", amount: 500 },
  ]);
  const e = demoSampleHousehold(DEMO_USER_ID, "demo@qadr.local", TODAY).shared.expenses[0];
  const parts = demoExpenseShares(e, null, [DEMO_USER_ID, DEMO_PARTNER_ID]);
  assert.equal(parts.reduce((t, p) => t + p.amount, 0), e.amount);
});

test("the demo ledger starts with the household's joint account, categories and budgets", () => {
  const ledger = demoLedger(TODAY);
  const joint = ledger.accounts.find((a) => a.id === DEMO_JOINT_ACCOUNT_ID);
  assert.ok(joint?.household_owned && joint.household_id === DEMO_HOUSEHOLD_ID);
  assert.ok(ledger.transactions.some((t) => t.account_id === DEMO_JOINT_ACCOUNT_ID));
  assert.ok(ledger.categories.some((c) => c.id === DEMO_HOME_CATEGORY.rent && c.household_owned));
  assert.ok((ledger.budgets ?? []).some((b) => b.household_id === DEMO_HOUSEHOLD_ID && b.household_owned));
  assert.ok(ledger.accounts.some((a) => !a.household_id), "personal accounts are still there");
  assert.ok(
    (ledger.net_worth_metal_holdings ?? []).some((h) => h.metal === "gold"),
    "net worth has a gold holding",
  );
  const again = withDemoHouseholdLedger(ledger, TODAY);
  assert.equal(again.accounts.length, ledger.accounts.length, "adding twice adds nothing");
});

test("the demo's backup copy has no household-owned records", () => {
  const mine = withoutHouseholdOwned(demoLedger(TODAY));
  assert.ok(!mine.categories.some((c) => c.household_owned));
  assert.ok(!(mine.budgets ?? []).some((b) => b.household_owned));
  assert.ok(!mine.accounts.some((a) => a.household_owned));
  assert.ok(mine.transactions.length > 0);
});

test("leaving the household drops what it owned and keeps your own data", () => {
  const ledger = demoLedger(TODAY);
  const left = withoutDemoHousehold(ledger, DEMO_HOUSEHOLD_ID);
  assert.ok(!left.accounts.some((a) => a.id === DEMO_JOINT_ACCOUNT_ID));
  assert.ok(!left.transactions.some((t) => t.account_id === DEMO_JOINT_ACCOUNT_ID));
  assert.ok(!left.categories.some((c) => c.household_owned));
  assert.ok(left.accounts.every((a) => a.household_id !== DEMO_HOUSEHOLD_ID));
  assert.equal(
    left.accounts.length,
    ledger.accounts.filter((a) => !a.household_owned).length,
  );
});

test("leaving the household drops its recurring schedules and their links", () => {
  const ledger = demoLedger(TODAY);
  const jointTx = ledger.transactions.find((t) => t.account_id === DEMO_JOINT_ACCOUNT_ID)!;
  const homeCategory = ledger.categories.find((c) => c.household_owned)!;
  const own = ledger.accounts.find((a) => !a.household_owned)!;
  const ownTx = ledger.transactions.find((t) => t.account_id === own.id)!;
  const schedule = (id: string, account_id: string, category_id: string | null) => ({
    id,
    name: id,
    type: "expense" as const,
    amount: 1000,
    amount_type: "fixed" as const,
    account_id,
    to_account_id: null,
    category_id,
    frequency: "monthly" as const,
    start_date: "2026-01-01",
    end_date: null,
    status: "active" as const,
    notes: "",
  });
  const withSchedules = {
    ...ledger,
    recurring: [
      ...(ledger.recurring ?? []),
      schedule("r-joint", DEMO_JOINT_ACCOUNT_ID, homeCategory.id),
      schedule("r-own", own.id, homeCategory.id),
    ],
    recurring_occurrences: [
      ...(ledger.recurring_occurrences ?? []),
      { id: "o-joint", recurring_id: "r-joint", occurrence_date: "2026-06-01", transaction_id: jointTx.id },
      { id: "o-own", recurring_id: "r-own", occurrence_date: "2026-06-01", transaction_id: ownTx.id },
    ],
  } as typeof ledger;
  const left = withoutDemoHousehold(withSchedules, DEMO_HOUSEHOLD_ID);
  assert.ok(!(left.recurring ?? []).some((r) => r.id === "r-joint"));
  const kept = (left.recurring ?? []).find((r) => r.id === "r-own");
  assert.ok(kept, "a schedule on your own account stays");
  assert.equal(kept.category_id, null, "it loses the home's category");
  const links = (left.recurring_occurrences ?? []).map((o) => o.id);
  assert.ok(!links.includes("o-joint"));
  assert.ok(links.includes("o-own"));
});

test("seeding fills the shared store and clearing empties it", () => {
  seedDemoHousehold(TODAY);
  const view = demoHouseholdView();
  assert.equal(view.households.length, 1);
  assert.ok(view.expenses.length > 0);
  assert.ok(demoHouseholdStore.members.length >= 2);
  clearDemoHousehold();
  assert.equal(demoHouseholdView().households.length, 0);
});
