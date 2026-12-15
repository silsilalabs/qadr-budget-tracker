import assert from "node:assert/strict";
import test from "node:test";
import type { HouseholdSettlement } from "../src/domain.ts";
import {
  settleHomesForTransfer,
  settlementsByTransaction,
  transferSettleUpBadge,
  unsettledOnTransfer,
  type SettleHome,
} from "../src/transferSettleUp.ts";

const accounts = [
  { id: "joint", household_id: "h1", household_owned: true },
  { id: "card", household_id: null, household_owned: false },
  { id: "jointCard", household_id: "h1", household_owned: true },
];
const homes: SettleHome[] = [
  { id: "h2", name: "Flat", settleMode: "split", currency: "AED", others: [{ userId: "u2", label: "Lee" }] },
  { id: "h1", name: "Home", settleMode: "reimburse", currency: "AED", others: [] },
];
const settle = (id: string, householdId: string, amount: number, txId: string | null = "t1"): HouseholdSettlement =>
  ({
    id, household_id: householdId, created_by: "u1", from_user: null, to_user: "u1", for_account_id: null,
    amount, currency: "AED", date: "2026-07-01", transaction_id: txId, note: "", created: "2026-07-01T10:00:00Z",
    linked_transfer: true,
  }) as HouseholdSettlement;
const tx = { id: "t1", type: "transfer" as const, amount: 1000, account_id: "joint", to_account_id: "card" };

test("a transfer out of a household account into your card can count for that household", () => {
  const found = settleHomesForTransfer(tx, accounts, homes, []);
  assert.deepEqual(found.map((h) => h.id), ["h1", "h2"]);
});

test("moving money between the household's own accounts doesn't count", () => {
  const found = settleHomesForTransfer({ ...tx, to_account_id: "jointCard" }, accounts, homes, []);
  assert.deepEqual(found.map((h) => h.id), ["h2"]);
});

test("a household that already counts the transfer is left out, and other kinds never count", () => {
  assert.deepEqual(settleHomesForTransfer(tx, accounts, homes, [settle("s1", "h1", 400)]).map((h) => h.id), ["h2"]);
  assert.deepEqual(settleHomesForTransfer({ ...tx, type: "expense" }, accounts, homes, []), []);
});

test("what's left on a transfer takes its settle-ups off", () => {
  assert.equal(unsettledOnTransfer(tx, []), 1000);
  assert.equal(unsettledOnTransfer(tx, [settle("s1", "h1", 400), settle("s2", "h2", 100, "other")]), 600);
  assert.equal(unsettledOnTransfer(tx, [settle("s1", "h1", 1000)]), 0);
});

test("the Activity badge says whether the whole transfer counts", () => {
  const name = (id: string) => homes.find((h) => h.id === id)?.name;
  assert.equal(transferSettleUpBadge(tx, [], name), null);
  assert.equal(transferSettleUpBadge(tx, [settle("s1", "h1", 400)], name), "Partly a settle-up · Home");
  assert.equal(transferSettleUpBadge(tx, [settle("s1", "h1", 1000)], name), "Settle-up · Home");
  assert.equal(settlementsByTransaction([settle("s1", "h1", 1), settle("s2", "h1", 2, null)]).get("t1")?.length, 1);
});
