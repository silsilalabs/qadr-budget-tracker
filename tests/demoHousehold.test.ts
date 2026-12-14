import assert from "node:assert/strict";
import test from "node:test";
import {
  DEMO_HOUSEHOLD_ID,
  DEMO_JOINT_ACCOUNT_ID,
  DEMO_PARTNER_ID,
  demoJointAccount,
  demoSampleHousehold,
} from "../src/household.ts";
import { splitDebts } from "../src/sharedExpenses.ts";

test("the demo's sample household has a partner, shared expenses and a settle-up", () => {
  const s = demoSampleHousehold("demo-user", "demo@qadr.local", "2026-06-15");
  assert.equal(s.households[0].id, DEMO_HOUSEHOLD_ID);
  assert.deepEqual(s.members.map((m) => [m.user_id, m.role, m.status]),
    [["demo-user", "owner", "active"], [DEMO_PARTNER_ID, "editor", "active"]]);
  assert.ok(s.members.every((m) => m.member_email?.endsWith("@example.com") || m.member_email === "demo@qadr.local"),
    "only made-up emails");
  assert.equal(s.shared.expenses.length, 4);
  assert.ok(s.shared.expenses.every((e) => e.date < "2026-06-15" && e.household_id === DEMO_HOUSEHOLD_ID));
  const debts = splitDebts(DEMO_HOUSEHOLD_ID, ["demo-user", DEMO_PARTNER_ID], s.shared.expenses, s.shared.settlements);
  assert.deepEqual(debts.map((d) => [d.from, d.to, d.amount]), [[DEMO_PARTNER_ID, "demo-user", 1950]],
    "Sam still owes you a little, so the balance shows something");
});

test("the demo joint account belongs to the sample household", () => {
  const { account, transactions } = demoJointAccount("2026-06-15");
  assert.equal(account.id, DEMO_JOINT_ACCOUNT_ID);
  assert.equal(account.household_owned, true);
  assert.equal(account.household_id, DEMO_HOUSEHOLD_ID);
  assert.ok(transactions.every((t) => t.account_id === DEMO_JOINT_ACCOUNT_ID));
});
