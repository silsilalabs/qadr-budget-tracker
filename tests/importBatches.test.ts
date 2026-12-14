import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildImportBatch,
  importFingerprint,
  planImportUndo,
} from "../src/importBatches.ts";
import type { ImportBatch, Ledger, Transaction } from "../src/domain.ts";

const tx = (id: string, extra: Partial<Transaction> = {}): Transaction => ({
  id,
  type: "expense",
  amount: 1250,
  account_id: "acc1",
  to_account_id: null,
  category_id: "cat1",
  date: "2026-11-02",
  payee: "Demo Grocer",
  notes: "",
  tags: [],
  ...extra,
});

const ledgerWith = (transactions: Transaction[], extra: Partial<Ledger> = {}): Ledger => ({
  accounts: [],
  categories: [],
  transactions,
  ...extra,
});

function batchOf(rows: Transaction[]): ImportBatch {
  return { id: "b1", ...buildImportBatch("csv", rows, { excluded: 2, duplicates: 1 }) };
}

test("buildImportBatch counts rows and fingerprints only the created ids", () => {
  const batch = buildImportBatch("pdf", [tx("a"), tx("b")], { excluded: 3, duplicates: -1 }, new Date("2026-12-01T00:00:00Z"));
  assert.equal(batch.included, 2);
  assert.equal(batch.excluded, 3);
  assert.equal(batch.duplicates, 0);
  assert.equal(batch.imported_at, "2026-12-01T00:00:00.000Z");
  assert.deepEqual(Object.keys(batch.fingerprints), ["a", "b"]);
});

test("fingerprint ignores manual ordering but sees user edits", () => {
  const base = tx("a");
  assert.equal(importFingerprint(base), importFingerprint({ ...base, sort_order: 4 }));
  for (const change of [
    { payee: "Other" },
    { amount: 1251 },
    { category_id: "cat2" },
    { date: "2026-11-03" },
    { notes: "x" },
    { tags: ["trip"] },
  ] as Partial<Transaction>[]) {
    assert.notEqual(importFingerprint(base), importFingerprint({ ...base, ...change }));
  }
});

test("untouched rows from the batch are removable; rows outside the batch never are", () => {
  const a = tx("a");
  const b = tx("b", { payee: "Demo Cafe" });
  const unrelated = tx("z");
  const plan = planImportUndo(ledgerWith([a, b, unrelated]), batchOf([a, b]));
  assert.deepEqual(plan.remove.map((t) => t.id), ["a", "b"]);
  assert.deepEqual(plan.keep, []);
  assert.equal(plan.gone, 0);
});

test("edited and linked rows are kept with a reason; deleted rows are counted as gone", () => {
  const rows = ["edited", "transfer", "split", "shared", "receipt", "recurring", "goal", "ok", "deleted"].map((id) => tx(id));
  const batch = batchOf(rows);
  const now: Transaction[] = [
    { ...rows[0], payee: "Changed" },
    { ...rows[1], type: "transfer", category_id: null, to_account_id: "acc2" },
    { ...rows[2], splits: [{ category_id: "cat1", amount: 1250 }] } as Transaction,
    { ...rows[3], share_household_id: "h1" },
    { ...rows[4], receipt: "r.jpg" },
    rows[5],
    rows[6],
    rows[7],
  ];
  const plan = planImportUndo(
    ledgerWith(now, {
      recurring_occurrences: [{ id: "o1", recurring_id: "r1", occurrence_date: "2026-11-02", transaction_id: "recurring" }],
      goal_contributions: [{ id: "g1", transaction_id: "goal" } as never],
    }),
    batch,
  );
  assert.deepEqual(plan.remove.map((t) => t.id), ["ok"]);
  assert.deepEqual(
    plan.keep.map((k) => [k.transaction.id, k.reason]),
    [
      ["edited", "edited"],
      ["transfer", "transfer"],
      ["split", "split"],
      ["shared", "shared"],
      ["receipt", "receipt"],
      ["recurring", "recurring"],
      ["goal", "goal"],
    ],
  );
  assert.equal(plan.gone, 1);
});

test("a batch with no fingerprints removes nothing", () => {
  const plan = planImportUndo(ledgerWith([tx("a")]), { ...batchOf([]), fingerprints: {} });
  assert.deepEqual(plan, { remove: [], keep: [], gone: 0 });
});
