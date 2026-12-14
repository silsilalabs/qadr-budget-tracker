import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyOrder,
  compareTxChrono,
  ORDER_STEP,
  orderLedger,
  planMove,
  sortByOrder,
  transactionsOnDay,
} from "../src/ordering.ts";
import { emptyLedger, type Transaction } from "../src/domain.ts";

const items = (...orders: (number | undefined)[]) =>
  orders.map((sort_order, i) => ({ id: `r${i}`, ...(sort_order === undefined ? {} : { sort_order }) }));

test("sortByOrder puts ordered rows first and keeps the rest in place", () => {
  const list = [{ id: "a" }, { id: "b", sort_order: 2 }, { id: "c", sort_order: 1 }, { id: "d" }];
  assert.deepEqual(sortByOrder(list).map((x) => x.id), ["c", "b", "a", "d"]);
  const sorted = [{ id: "x", sort_order: 1 }, { id: "y" }];
  assert.equal(sortByOrder(sorted), sorted, "already sorted keeps identity");
});

test("planMove numbers an unordered list on the first move", () => {
  const list = items(undefined, undefined, undefined);
  const updates = planMove(list, "r2", "r0", "before");
  const next = sortByOrder(applyOrder(list, updates));
  assert.deepEqual(next.map((x) => x.id), ["r2", "r0", "r1"]);
});

test("planMove writes one midpoint once the list is numbered", () => {
  const list = items(1024, 2048, 3072);
  assert.deepEqual(planMove(list, "r2", "r0", "after"), [{ id: "r2", sort_order: 1536 }]);
  assert.deepEqual(planMove(list, "r2", "r0", "before"), [{ id: "r2", sort_order: 1024 - ORDER_STEP }]);
  assert.deepEqual(planMove(list, "r0", "r2", "after"), [{ id: "r0", sort_order: 3072 + ORDER_STEP }]);
  assert.deepEqual(planMove(list, "r0", "r1", "before"), [], "no-op move writes nothing");
});

test("planMove renumbers when a new unordered row sits at the end", () => {
  const list = items(1024, 2048, undefined);
  const updates = planMove(list, "r0", "r2", "after");
  const next = sortByOrder(applyOrder(list, updates));
  assert.deepEqual(next.map((x) => x.id), ["r1", "r2", "r0"]);
});

test("planMove renumbers when the gap is used up", () => {
  const list = [
    { id: "a", sort_order: 1 },
    { id: "b", sort_order: 1 + 1e-9 },
    { id: "c", sort_order: 5 },
  ];
  const updates = planMove(list, "c", "a", "after");
  assert.ok(updates.length > 1);
  assert.deepEqual(sortByOrder(applyOrder(list, updates)).map((x) => x.id), ["a", "c", "b"]);
});

const tx = (id: string, date: string, sort_order?: number): Transaction => ({
  id,
  type: "expense",
  amount: 100,
  account_id: "acc",
  to_account_id: null,
  category_id: null,
  date,
  payee: id,
  notes: "",
  ...(sort_order === undefined ? {} : { sort_order }),
});

test("transactions order by date, then manual order, then id", () => {
  const list = [tx("b", "2026-01-02"), tx("a", "2026-01-02", 5), tx("c", "2026-01-01")];
  assert.deepEqual([...list].sort(compareTxChrono).map((t) => t.id), ["c", "a", "b"]);
  assert.deepEqual(transactionsOnDay(list, "2026-01-02").map((t) => t.id), ["a", "b"]);
});

test("orderLedger sorts accounts, categories and budgets but not transactions", () => {
  const ledger = {
    ...emptyLedger,
    categories: [
      { id: "c1", name: "A", description: "", color: "#000", sort_order: 2 },
      { id: "c2", name: "B", description: "", color: "#000", sort_order: 1 },
    ],
  };
  assert.deepEqual(orderLedger(ledger).categories.map((c) => c.id), ["c2", "c1"]);
  assert.equal(orderLedger(emptyLedger), emptyLedger);
});
