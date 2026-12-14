import test from "node:test";
import assert from "node:assert/strict";
import {
  accountOptionGroups,
  isReadOnlyAccount,
} from "../src/accountOptionGroups.ts";

const account = (id: string) => ({ id, name: "Everyday" });
const joint = {
  ...account("joint"),
  household_id: "home",
  household_owned: true,
};
const shared = {
  ...account("shared"),
  household_id: "home",
  household_owned: false,
};

test("keeps personal-only options and On/Off budget grouping unchanged", () => {
  assert.deepEqual(accountOptionGroups([]), []);
  const a = account("1");
  const b = { ...account("2"), off_budget: true };
  assert.deepEqual(accountOptionGroups([a]), [
    { label: null, offBudget: false, accounts: [a] },
  ]);
  assert.deepEqual(accountOptionGroups([b, a]), [
    { label: "On budget", offBudget: false, accounts: [a] },
    { label: "Off budget", offBudget: false, accounts: [b] },
  ]);
});

test("separates duplicate names by ownership and keeps IDs and on-budget priority", () => {
  const a = account("1");
  const off = { ...joint, id: "joint-off", off_budget: true };
  const input = [off, shared, a, joint];
  const groups = accountOptionGroups(input);
  assert.deepEqual(
    groups.map((group) => [group.label, group.offBudget]),
    [
      ["Personal accounts", false],
      ["Joint accounts", false],
      ["Shared personal accounts", false],
      ["Joint accounts", true],
    ],
  );
  assert.deepEqual(
    groups.flatMap((group) => group.accounts.map((account) => account.id)),
    ["1", "joint", "shared", "joint-off"],
  );
  assert.equal(groups[2].accounts[0], shared);
  assert.deepEqual(
    input.map((a) => a.id),
    ["joint-off", "shared", "1", "joint"],
  );
});

test("another member's shared personal account is read-only for you", () => {
  const shared = { household_id: "hh", household_owned: false, user_id: "partner" };
  assert.equal(isReadOnlyAccount(shared, "me"), true);
  assert.equal(isReadOnlyAccount({ ...shared, user_id: "me" }, "me"), false, "your own shared account");
  assert.equal(isReadOnlyAccount({ ...shared, household_owned: true }, "me"), false, "a household-owned account");
  assert.equal(isReadOnlyAccount({ ...shared, household_id: null }, "me"), false, "a personal account");
  assert.equal(isReadOnlyAccount(shared, null), false, "demo and local mode");
});
