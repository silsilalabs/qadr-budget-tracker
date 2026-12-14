import { test } from "node:test";
import assert from "node:assert/strict";
import {
  guessEmoji,
  parseBulkLines,
  planBulkBudgets,
  planBulkCategories,
} from "../src/bulkAdd.ts";
import type { Budget, Category } from "../src/domain.ts";

const cat = (id: string, name: string): Category => ({
  id,
  name,
  description: "",
  color: "#1d5b48",
});

test("parseBulkLines drops bullets, blanks and comments and reads emojis", () => {
  const lines = parseBulkLines("- Groceries\n\n# note\n☕ Coffee\n2. Rent", false);
  assert.deepEqual(
    lines.map((l) => [l.name, l.emoji ?? ""]),
    [["Groceries", ""], ["Coffee", "☕"], ["Rent", ""]],
  );
});

test("parseBulkLines reads a trailing amount for budgets", () => {
  const [a, b, c, d] = parseBulkLines("Groceries 1,500\nRent: 6000\nNetflix 4K - 45.50\nFuel", true);
  assert.deepEqual([a.name, a.amountText], ["Groceries", "1,500"]);
  assert.deepEqual([b.name, b.amountText], ["Rent", "6000"]);
  assert.deepEqual([c.name, c.amountText], ["Netflix 4K", "45.50"]);
  assert.deepEqual([d.name, d.amountText], ["Fuel", undefined]);
});

test("planBulkCategories skips existing names and repeats, and gives colours", () => {
  const { rows, plan } = planBulkCategories("Groceries\nrent\nGym\ngym\nFuel", {
    categories: [cat("c1", "Rent")],
  });
  assert.deepEqual(plan.categories.map((c) => c.name), ["Groceries", "Gym", "Fuel"]);
  assert.deepEqual(rows.map((r) => r.status), ["new", "exists", "new", "repeat", "new"]);
  assert.equal(new Set(plan.categories.map((c) => c.color)).size, 3);
});

test("guessEmoji finds an emoji for common names", () => {
  assert.ok(guessEmoji("Coffee"));
  assert.equal(guessEmoji("Zzqx"), undefined);
});

test("planBulkBudgets matches categories, creates missing ones and skips clashes", () => {
  const budgets: Budget[] = [
    { id: "b1", category_id: "c2", amount: 100, start_month: "2026-01", end_month: null },
  ];
  const { rows, plan } = planBulkBudgets(
    "groceries 1500\nRent 6000\nCoffee\nTaxi abc",
    { categories: [cat("c1", "Groceries"), cat("c2", "Rent")], budgets },
    {
      currency: "AED",
      defaultAmountText: "200",
      startMonth: "2026-12",
      endMonth: null,
      createMissing: true,
    },
  );
  assert.deepEqual(rows.map((r) => r.status), ["new", "clash", "new", "new"]);
  assert.deepEqual(plan.categories.map((c) => c.name), ["Coffee", "Taxi abc"]);
  assert.deepEqual(
    plan.budgets.map((b) => [b.category_id, b.amount]),
    [["c1", 150000], ["", 20000], ["", 20000]],
  );
});
