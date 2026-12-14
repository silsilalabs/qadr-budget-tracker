import assert from "node:assert/strict";
import { test } from "node:test";
import { accountNameKey, hasAccountNameConflict } from "../src/accountNames.ts";

const accounts = [
  { id: "personal", name: "Cash", user_id: "me", household_id: "home" },
  { id: "peer", name: "Spending", user_id: "other", household_id: "home" },
  { id: "home-cash", name: "Cash", user_id: "other", household_id: "home", household_owned: true },
  { id: "other-home-cash", name: "Cash", user_id: "me", household_id: "other-home", household_owned: true },
];

test("editor detects canonical clashes only in the account owner's scope", () => {
  assert.equal(accountNameKey(" Cafe\u0301 "), "café");
  assert.equal(hasAccountNameConflict(accounts, "  caSH  ", { viewerId: "me" }), true);
  assert.equal(hasAccountNameConflict(accounts, "spending", { viewerId: "me" }), false);
  assert.equal(hasAccountNameConflict(accounts, "cash", { viewerId: "me", newHouseholdId: "home" }), true);
  assert.equal(hasAccountNameConflict(accounts, "cash", { viewerId: "me", newHouseholdId: "new-home" }), false);
  assert.equal(hasAccountNameConflict(accounts.slice(0, 2), "cash", { viewerId: "me", newHouseholdId: "home" }), false);
  assert.equal(hasAccountNameConflict(accounts.slice(2), "cash", { viewerId: "me" }), false);
});

test("existing duplicate-named accounts can still be edited, but new clashes are blocked", () => {
  const legacy = [
    ...accounts,
    { id: "legacy-duplicate", name: "  CASH ", user_id: "me" },
    { id: "rainy-day", name: "Rainy Day", user_id: "me" },
  ];
  assert.equal(hasAccountNameConflict(legacy, "cash", { viewerId: "me", accountId: "legacy-duplicate" }), false);
  assert.equal(hasAccountNameConflict(legacy, "rainy day", { viewerId: "me", accountId: "legacy-duplicate" }), true);
  assert.equal(hasAccountNameConflict(legacy, "Reserve", { viewerId: "me", accountId: "legacy-duplicate" }), false);
  assert.equal(hasAccountNameConflict(legacy, "cash", { viewerId: "me" }), true);
});

test("a joint rename uses household ID, independent of the member who created it", () => {
  const home = [...accounts, { id: "reserve", name: "Reserve", user_id: "me", household_id: "home", household_owned: true }];
  assert.equal(hasAccountNameConflict(home, "Reserve", { viewerId: "me", accountId: "home-cash" }), true);
  assert.equal(hasAccountNameConflict(home, "Reserve", { viewerId: "me", accountId: "other-home-cash" }), false);
});

test("demo or legacy accounts without owner IDs are treated as personal", () => {
  const demo = [{ id: "legacy", name: "Current" }];
  assert.equal(hasAccountNameConflict(demo, "CURRENT"), true);
  assert.equal(hasAccountNameConflict(demo, "CURRENT", { viewerId: "me" }), true);
  assert.equal(hasAccountNameConflict(demo, "CURRENT", { newHouseholdId: "home" }), false);
});
