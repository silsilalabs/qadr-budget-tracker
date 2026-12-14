import assert from "node:assert/strict";
import test from "node:test";
import { buildBulkCategoryGroups } from "../src/householdWorkspaces.ts";
import type { Account, Category } from "../src/domain.ts";

const accounts = [
  { id: "joint", name: "Joint", household_owned: true, household_id: "h1" },
  { id: "card", name: "Card", household_owned: false, user_id: "u1" },
] as Account[];
const mine = { id: "food", name: "Food", user_id: "u1" } as Category;
const homeFood = { id: "hfood", name: "Food", household_owned: true, household_id: "h1" } as Category;
const owned = { h1: { enabled: true, can_write: true, can_assign_expenses: true, categories: [homeFood] } };
const households = [{ id: "h1", name: "Home" }];
const ids = (groups: ReturnType<typeof buildBulkCategoryGroups>) => groups.map((g) => g.id);

test("rows on a home's account get that home's categories first, then personal", () => {
  const groups = buildBulkCategoryGroups({
    rows: [{ account_id: "joint", type: "expense" }, { account_id: "joint", type: "income" }],
    accounts, legacyCategories: [mine], households, ownedByHome: owned,
  });
  assert.deepEqual(ids(groups), ["owned:h1", "personal"]);
  assert.equal(groups[0].label, "Home · Owned by this household");
});

test("a personal-card row, a split or a transfer hides the home's categories", () => {
  for (const extra of [
    { account_id: "card", type: "expense" as const },
    { account_id: "joint", type: "expense" as const, splits: [{}] },
    { account_id: "joint", type: "transfer" as const },
  ]) {
    const groups = buildBulkCategoryGroups({
      rows: [{ account_id: "joint", type: "expense" }, extra],
      accounts, legacyCategories: [mine], households, ownedByHome: owned,
    });
    assert.deepEqual(ids(groups), ["personal"]);
  }
});

test("a shared household category stays visible when it wouldn't be offered", () => {
  const groups = buildBulkCategoryGroups({
    rows: [{ account_id: "card", type: "expense" }],
    accounts, legacyCategories: [mine], households, ownedByHome: owned, currentCategoryId: "hfood",
  });
  assert.deepEqual(ids(groups), ["current:hfood", "personal"]);
});
