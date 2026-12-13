import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCategoryChoiceGroups,
  CATEGORY_GROUP_LABELS,
  categoryOptionLabel,
  flattenPickerGroups,
  pickerSortFrom,
  sortForPicker,
  sortPickerGroups,
} from "../src/categoryOptions.ts";
import { buildBulkCategoryGroups, buildCategoryPickerGroups } from "../src/householdWorkspaces.ts";
import type { Account, Category } from "../src/domain.ts";

const cat = (id: string, name: string, extra: Partial<Category> = {}) =>
  ({ id, name, description: "", color: "#000", ...extra }) as Category;

const rent = cat("rent", "Rent", { emoji: "🏠" });
const food = cat("food", "food");
const bills = cat("bills", "Bills");
const sharedGym = cat("gym", "Gym", { household_id: "h1" });
const homeFood = cat("hfood", "Food", { household_owned: true, household_id: "h1" });
const households = [{ id: "h1", name: "Home" }];

test("an option reads emoji then name, or the name alone", () => {
  assert.equal(categoryOptionLabel(rent), "🏠 Rent");
  assert.equal(categoryOptionLabel(food), "food");
  assert.equal(categoryOptionLabel({ name: "Tea", emoji: "  " }), "Tea");
});

test("pickers list A to Z unless the Categories page uses your own order", () => {
  assert.deepEqual(pickerSortFrom({ key: "count", dir: "desc" }), { key: "name", dir: "asc" });
  assert.deepEqual(pickerSortFrom({ key: "name", dir: "desc" }), { key: "name", dir: "asc" });
  assert.deepEqual(pickerSortFrom({ key: "custom", dir: "asc" }), { key: "custom", dir: "asc" });
  const list = [rent, food, bills];
  assert.deepEqual(sortForPicker(list, { key: "name", dir: "asc" }).map((c) => c.id), ["bills", "food", "rent"]);
  assert.deepEqual(sortForPicker(list, { key: "custom", dir: "asc" }).map((c) => c.id), ["rent", "food", "bills"]);
});

test("account-free pickers group personal, then each home's own, then shared in", () => {
  const all = [rent, sharedGym, homeFood, food];
  const plain = buildCategoryChoiceGroups({ categories: all, includeOwned: false });
  assert.deepEqual(plain.map((g) => g.label), [CATEGORY_GROUP_LABELS.personal, CATEGORY_GROUP_LABELS.sharedIn]);
  assert.deepEqual(flattenPickerGroups(plain).map((c) => c.id), ["rent", "food", "gym"]);
  const withHomes = buildCategoryChoiceGroups({ categories: all, households, includeOwned: true });
  assert.deepEqual(withHomes.map((g) => g.label), [
    "Personal categories",
    "Home · Owned by this household",
    "Shared from a personal workspace",
  ]);
});

test("one workspace gives one group, which pickers show as a plain list", () => {
  assert.equal(buildCategoryChoiceGroups({ categories: [rent, food] }).length, 1);
  assert.equal(buildCategoryChoiceGroups({ categories: [homeFood], includeOwned: true, households }).length, 1);
  assert.equal(buildCategoryChoiceGroups({ categories: [] }).length, 0);
});

test("single and bulk pickers use the same group names as the Categories page", () => {
  const account = { id: "card", name: "Card", user_id: "u1" } as Account;
  const single = buildCategoryPickerGroups({
    account, kind: "expense", hasSplits: false, userId: "u1",
    legacyCategories: [rent, sharedGym], households, ownedByHome: {},
  });
  const bulk = buildBulkCategoryGroups({
    rows: [{ account_id: "card", type: "expense" }], accounts: [account],
    legacyCategories: [rent, sharedGym], households, ownedByHome: {},
  });
  for (const groups of [single, bulk])
    assert.deepEqual(groups.map((g) => g.label), [CATEGORY_GROUP_LABELS.personal, CATEGORY_GROUP_LABELS.sharedIn]);
});

test("sorting groups keeps the group order and sorts inside each", () => {
  const groups = sortPickerGroups(
    buildCategoryChoiceGroups({ categories: [rent, food, bills, sharedGym] }),
    { key: "name", dir: "asc" },
  );
  assert.deepEqual(groups.map((g) => g.id), ["personal", "shared-in"]);
  assert.deepEqual(groups[0].categories.map((c) => c.id), ["bills", "food", "rent"]);
});
