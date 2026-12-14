import assert from "node:assert/strict";
import test from "node:test";
import { HOUSEHOLD_PAGES, householdSectionFor, isHouseholdPage } from "../src/householdPages.ts";

test("every Household tab maps to its own section", () => {
  assert.deepEqual(
    HOUSEHOLD_PAGES.map((p) => p.section),
    ["expenses", "accounts", "budgets", "categories", "members"],
  );
  assert.equal(householdSectionFor("Household members"), "members");
  assert.equal(householdSectionFor("Budgets"), undefined);
});

test("only Household tabs count as the Household page", () => {
  assert.equal(isHouseholdPage("Household"), true);
  assert.equal(isHouseholdPage("Household accounts"), true);
  assert.equal(isHouseholdPage("Accounts"), false);
});
