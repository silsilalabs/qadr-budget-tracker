import assert from "node:assert/strict";
import test from "node:test";
import { needsOwnedCategoryFlow, saveBulkRow, type BulkOwnedBackend } from "../src/bulkOwnedCategories.ts";
import type { Transaction } from "../src/domain.ts";

const homeOf = (id: string | null | undefined) => (id?.startsWith("home-") ? "h1" : undefined);
const tx = (over: Partial<Transaction> = {}): Transaction =>
  ({ id: "t1", type: "expense", amount: 100, account_id: "joint", to_account_id: null,
    category_id: null, date: "2026-12-01", payee: "Shop", notes: "", ...over }) as Transaction;

function fakeApi() {
  const calls: string[] = [];
  let row = tx();
  const api: BulkOwnedBackend = {
    async updateTransactions(values, progress) {
      row = { ...row, ...values[0] };
      calls.push(`update:${values[0].category_id ?? "none"}`);
      progress(1, [row]);
    },
    async assignOwnedExpenseCategory(_home, _id, category) {
      row = { ...row, category_id: category };
      calls.push(`assign:${category ?? "none"}`);
      return row;
    },
  };
  return { api, calls, set: (t: Transaction) => (row = t) };
}

test("only changes that touch a household category take the extra steps", () => {
  assert.equal(needsOwnedCategoryFlow(tx(), tx({ category_id: "home-food" }), homeOf), true);
  assert.equal(needsOwnedCategoryFlow(tx({ category_id: "home-food" }), tx({ category_id: "mine" }), homeOf), true);
  assert.equal(needsOwnedCategoryFlow(tx({ category_id: "home-food" }), tx({ category_id: "home-food", type: "income" }), homeOf), true);
  assert.equal(needsOwnedCategoryFlow(tx({ category_id: "home-food" }), tx({ category_id: "home-food", notes: "x" }), homeOf), false);
  assert.equal(needsOwnedCategoryFlow(tx({ category_id: "a" }), tx({ category_id: "b" }), homeOf), false);
});

test("moving into a household category saves the fields, then assigns it", async () => {
  const { api, calls, set } = fakeApi();
  set(tx({ category_id: "mine" }));
  const saved = await saveBulkRow(api, tx({ category_id: "mine" }), tx({ category_id: "home-food", payee: "New" }), homeOf);
  assert.deepEqual(calls, ["update:none", "assign:home-food"]);
  assert.equal(saved.category_id, "home-food");
  assert.equal(saved.payee, "New");
});

test("leaving a household category takes it off before saving", async () => {
  const { api, calls, set } = fakeApi();
  set(tx({ category_id: "home-food" }));
  const saved = await saveBulkRow(api, tx({ category_id: "home-food" }), tx({ category_id: "mine" }), homeOf);
  assert.deepEqual(calls, ["assign:none", "update:mine"]);
  assert.equal(saved.category_id, "mine");
});

test("switching between household categories, or changing type, clears and reassigns", async () => {
  const { api, calls, set } = fakeApi();
  set(tx({ category_id: "home-food" }));
  await saveBulkRow(api, tx({ category_id: "home-food" }), tx({ category_id: "home-food", type: "income" }), homeOf);
  assert.deepEqual(calls, ["assign:none", "update:none", "assign:home-food"]);
});

test("a failed save after the household category came off puts it back", async () => {
  const { api, calls, set } = fakeApi();
  set(tx({ category_id: "home-food" }));
  api.updateTransactions = async () => {
    calls.push("update:fail");
    throw new Error("no access");
  };
  await assert.rejects(
    saveBulkRow(api, tx({ category_id: "home-food" }), tx({ category_id: "mine" }), homeOf),
    /no access/,
  );
  assert.deepEqual(calls, ["assign:none", "update:fail", "assign:home-food"]);
});

test("a sign-out between steps stops the edit", async () => {
  const { api, calls, set } = fakeApi();
  set(tx({ category_id: "home-food" }));
  let owner = true;
  const original = api.assignOwnedExpenseCategory!;
  api.assignOwnedExpenseCategory = async (...args) => {
    const row = await original(...args);
    owner = false;
    return row;
  };
  await assert.rejects(
    saveBulkRow(api, tx({ category_id: "home-food" }), tx({ category_id: "mine" }), homeOf, () => owner),
    /Session changed/,
  );
  assert.deepEqual(calls, ["assign:none"]);
});
