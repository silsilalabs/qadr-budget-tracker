import assert from "node:assert/strict";
import test from "node:test";
import {
  saveAttributedExpense,
  type AttributedExpenseBackend,
} from "../src/attributedExpenseSave.ts";
import type { Account, Transaction } from "../src/domain.ts";

const personalCard: Account = {
  id: "acc_card",
  name: "Demo Card",
  type: "credit_card",
  opening_balance: 0,
  opening_date: "2026-01-01",
  color: "#2d6a4f",
};
const jointAccount: Account = {
  ...personalCard,
  id: "acc_joint",
  name: "Joint",
  household_owned: true,
  household_id: "hh1",
};

const baseTx: Transaction = {
  id: "tx1",
  type: "expense",
  amount: 10000,
  account_id: "acc_card",
  to_account_id: null,
  category_id: "cat_personal",
  date: "2026-03-01",
  payee: "Demo Store",
  notes: "",
};

const input = (over: Record<string, unknown> = {}) => ({
  accountId: "acc_card",
  amount: 10000,
  date: "2026-03-01",
  payee: "Demo Store",
  notes: "",
  tags: [] as string[],
  categoryId: "cat_home",
  householdId: "hh1" as string | null,
  shareAmount: null as number | null,
  ...over,
});

function mockBackend() {
  const calls: unknown[][] = [];
  let tx: Transaction = { ...baseTx };
  const backend: Required<AttributedExpenseBackend> = {
    async saveTransactionWithReceipt(value, id) {
      calls.push(["save", value, id]);
      tx = { ...tx, ...(value as Partial<Transaction>), id: id ?? "tx_new" };
      return tx;
    },
    async assignOwnedExpenseCategory(householdId, transactionId, categoryId) {
      calls.push(["assign", householdId, transactionId, categoryId]);
      tx = { ...tx, id: transactionId, category_id: categoryId };
      return tx;
    },
    async attributePersonalExpense(id, householdId, categoryId, share) {
      calls.push(["attribute", id, householdId, categoryId, share]);
      tx = {
        ...tx,
        category_id: categoryId,
        share_household_id: householdId,
        share_amount: share ?? null,
      };
      return tx;
    },
    async createPersonalAttributedExpense(value) {
      calls.push(["createAttributed", value]);
      tx = {
        ...baseTx,
        id: "tx_new",
        category_id: value.categoryId,
        share_household_id: value.householdId,
        share_amount: value.shareAmount ?? null,
      };
      return tx;
    },
  };
  return { backend, calls };
}

const notOwned = () => false;

test("household-owned create saves without a category, then assigns the owned one", async () => {
  const { backend, calls } = mockBackend();
  const saved = await saveAttributedExpense(
    backend,
    input({ accountId: "acc_joint", householdId: null }),
    jointAccount,
    notOwned,
  );
  assert.equal(calls.length, 2);
  assert.equal((calls[0][1] as Record<string, unknown>).category_id, null);
  assert.equal(calls[0][2], undefined);
  assert.deepEqual(calls[1], ["assign", "hh1", "tx_new", "cat_home"]);
  assert.equal(saved.category_id, "cat_home");
});

test("household-owned edit keeps the old category on save and reassigns it after", async () => {
  const { backend, calls } = mockBackend();
  await saveAttributedExpense(
    backend,
    input({ accountId: "acc_joint", existing: baseTx }),
    jointAccount,
    notOwned,
  );
  assert.equal((calls[0][1] as Record<string, unknown>).category_id, "cat_personal");
  assert.deepEqual(calls[1], ["assign", "hh1", "tx1", "cat_home"]);
});

test("household-owned edit moving off an owned category clears it first", async () => {
  const { backend, calls } = mockBackend();
  await saveAttributedExpense(
    backend,
    input({
      accountId: "acc_joint",
      existing: { ...baseTx, category_id: "cat_owned" },
      householdId: null,
      categoryId: "cat_personal",
    }),
    jointAccount,
    (id) => id === "cat_owned",
  );
  assert.deepEqual(calls[0], ["assign", "hh1", "tx1", null]);
  assert.equal((calls[1][1] as Record<string, unknown>).category_id, "cat_personal");
});

test("personal-card create attributes the full amount by default and then saves tags", async () => {
  const { backend, calls } = mockBackend();
  await saveAttributedExpense(backend, input({ tags: ["trip"] }), personalCard, notOwned);
  const created = calls[0][1] as { shareAmount: number; householdId: string };
  assert.equal(created.shareAmount, 10000);
  assert.equal(created.householdId, "hh1");
  assert.deepEqual(calls[1], ["save", { tags: ["trip"] }, "tx_new"]);
});

test("personal-card create refuses without a household category or backend support", async () => {
  const { backend } = mockBackend();
  await assert.rejects(
    saveAttributedExpense(backend, input({ categoryId: null }), personalCard, notOwned),
    /latest backend migration/,
  );
  await assert.rejects(
    saveAttributedExpense(
      { ...backend, createPersonalAttributedExpense: undefined },
      input(),
      personalCard,
      notOwned,
    ),
    /latest backend migration/,
  );
});

test("personal-card edit with no household removes the attribution", async () => {
  const { backend, calls } = mockBackend();
  const existing = { ...baseTx, share_household_id: "hh1", share_amount: 5000 };
  await saveAttributedExpense(
    backend,
    input({ existing, householdId: null, categoryId: "cat_personal" }),
    personalCard,
    notOwned,
  );
  assert.deepEqual(calls, [["attribute", "tx1", null, "cat_personal", null]]);

  const edited = mockBackend();
  await saveAttributedExpense(
    edited.backend,
    input({ existing, householdId: null, categoryId: "cat_personal", payee: "Other" }),
    personalCard,
    notOwned,
  );
  assert.equal(edited.calls.length, 2);
  assert.equal(edited.calls[1][0], "save");
});

test("personal-card edit clamps the share before lowering the amount", async () => {
  const { backend, calls } = mockBackend();
  const existing = {
    ...baseTx,
    category_id: "cat_home",
    share_household_id: "hh1",
    share_amount: 8000,
  };
  const saved = await saveAttributedExpense(
    backend,
    input({ existing, amount: 6000, shareAmount: 3000 }),
    personalCard,
    notOwned,
  );
  assert.deepEqual(calls[0], ["attribute", "tx1", "hh1", "cat_home", 6000]);
  const save = calls[1][1] as Record<string, unknown>;
  assert.equal(save.amount, 6000);
  assert.equal(save.share_amount, 6000);
  assert.deepEqual(calls[2], ["attribute", "tx1", "hh1", "cat_home", 3000]);
  assert.equal(saved.share_amount, 3000);
});

test("personal-card edit with nothing changed makes no calls", async () => {
  const { backend, calls } = mockBackend();
  const existing = {
    ...baseTx,
    category_id: "cat_home",
    share_household_id: "hh1",
    share_amount: 10000,
  };
  await saveAttributedExpense(backend, input({ existing }), personalCard, notOwned);
  assert.deepEqual(calls, []);
});
