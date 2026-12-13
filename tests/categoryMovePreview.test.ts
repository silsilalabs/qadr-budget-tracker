import assert from "node:assert/strict";
import test from "node:test";
import {
  categoriesWithCopies,
  moveNeedsConfirmation,
  normalizeCategoryMovePreview,
  stayingSummary,
} from "../src/categoryMovePreview.ts";

const raw = {
  moving_transactions: 3,
  staying_transactions: 2,
  categories: [
    { id: "g", name: "Groceries", moving_transactions: 2, staying_transactions: 2, staying_splits: 1,
      budgets: 1, recurring: 1, rules: 0, alerts: 0, examples: 0, staying_household_expenses: 0, sharing: true },
    { id: "f", name: "Fuel", moving_transactions: 1, staying_transactions: 0, staying_splits: 0,
      budgets: 0, recurring: 0, rules: 0, alerts: 0, examples: 0, staying_household_expenses: 0, sharing: false },
  ],
  transactions: [
    { id: "t1", date: "2026-12-06", payee: "Fuel station", amount: 6000, currency: "AED",
      account_name: "Joint", category_id: "f", category_name: "Fuel" },
  ],
};

test("a preview from the server is read safely", () => {
  const preview = normalizeCategoryMovePreview(raw);
  assert.equal(preview.moving_transactions, 3);
  assert.equal(preview.transactions[0].account_name, "Joint");
  assert.deepEqual(normalizeCategoryMovePreview(null), {
    categories: [], moving_transactions: 0, staying_transactions: 0, transactions: [],
  });
  assert.equal(normalizeCategoryMovePreview({ moving_transactions: -4 }).moving_transactions, 0);
});

test("only categories with something left behind get a personal copy", () => {
  const preview = normalizeCategoryMovePreview(raw);
  assert.deepEqual(categoriesWithCopies(preview).map((c) => c.name), ["Groceries"]);
  assert.deepEqual(stayingSummary(preview), [
    { part: "transactions", count: 2 },
    { part: "split lines", count: 1 },
    { part: "budgets", count: 1 },
    { part: "recurring items", count: 1 },
    { part: "sharing setting", count: 1 },
  ]);
});

test("an unused category moves without asking", () => {
  const unused = normalizeCategoryMovePreview({
    categories: [{ id: "x", name: "Empty" }], moving_transactions: 0, staying_transactions: 0, transactions: [],
  });
  assert.equal(moveNeedsConfirmation(unused), false);
  assert.equal(moveNeedsConfirmation(normalizeCategoryMovePreview(raw)), true);
});
