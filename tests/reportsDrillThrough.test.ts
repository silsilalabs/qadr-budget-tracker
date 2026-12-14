import { test } from "node:test";
import assert from "node:assert/strict";
import type { Transaction } from "../src/domain.ts";
import {
  drillThroughLabel,
  filterDrillThroughTransactions,
  matchesDrillThrough,
} from "../src/reportsDrillThrough.ts";

const tx = (overrides: Partial<Transaction> = {}): Transaction => ({
  id: "tx-1",
  type: "expense",
  amount: 1000,
  account_id: "account-1",
  to_account_id: null,
  category_id: "groceries",
  date: "2026-11-15",
  payee: "Example Market",
  notes: "",
  ...overrides,
});

test("category drill-through matches direct category and rejects other categories", () => {
  const filter = { categoryId: "groceries", kind: "expense" as const, label: "Groceries" };
  assert.equal(matchesDrillThrough(tx(), filter), true);
  assert.equal(matchesDrillThrough(tx({ category_id: "transport" }), filter), false);
  assert.equal(matchesDrillThrough(tx({ type: "transfer", category_id: "groceries" }), { categoryId: "groceries", label: "Groceries" }), false);
});

test("split categories match only their split parts, including uncategorized parts", () => {
  const split = tx({
    category_id: "groceries",
    splits: [
      { category_id: "transport", amount: 600 },
      { category_id: null, amount: 400 },
    ],
  });
  assert.equal(matchesDrillThrough(split, { categoryId: "transport", label: "Transport" }), true);
  assert.equal(matchesDrillThrough(split, { categoryId: "groceries", label: "Groceries" }), false);
  assert.equal(matchesDrillThrough(split, { categoryId: "uncategorized", label: "Uncategorized" }), true);
  assert.equal(matchesDrillThrough(tx({ category_id: null }), { categoryId: "uncategorized", label: "Uncategorized" }), true);
  assert.equal(matchesDrillThrough(tx(), { categoryId: "uncategorized", label: "Uncategorized" }), false);
});

test("payee drill-through ignores case and repeated whitespace and handles blank payees", () => {
  assert.equal(matchesDrillThrough(tx({ payee: "  EXAMPLE   market " }), { payee: "example market", label: "Example Market" }), true);
  assert.equal(matchesDrillThrough(tx(), { payee: "Other Market", label: "Other Market" }), false);
  assert.equal(matchesDrillThrough(tx({ payee: " " }), { payee: "(No payee)", label: "(No payee)" }), true);
});

test("month bounds are inclusive and kind is exact", () => {
  const filter = { fromMonth: "2026-10", toMonth: "2026-12", kind: "expense" as const, label: "Groceries" };
  assert.equal(matchesDrillThrough(tx({ date: "2026-10-01" }), filter), true);
  assert.equal(matchesDrillThrough(tx({ date: "2026-12-31" }), filter), true);
  assert.equal(matchesDrillThrough(tx({ date: "2026-09-30" }), filter), false);
  assert.equal(matchesDrillThrough(tx({ date: "2027-01-01" }), filter), false);
  assert.equal(matchesDrillThrough(tx({ type: "income" }), filter), false);
  assert.equal(drillThroughLabel(filter), "Groceries · Oct 2026 – Dec 2026");
});

test("clearing a drill-through restores the full transaction list", () => {
  const transactions = [tx(), tx({ id: "tx-2", category_id: "transport" })];
  const filter = { categoryId: "groceries", label: "Groceries" };
  assert.deepEqual(filterDrillThroughTransactions(transactions, filter), [transactions[0]]);
  assert.deepEqual(filterDrillThroughTransactions(transactions, null), transactions);
});
