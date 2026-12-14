import { test } from "node:test";
import assert from "node:assert/strict";
import type { Account, Category, Transaction } from "../src/domain.ts";
import { homesForMove, moveTotals, planMoveToHome, runMoves, skipCounts } from "../src/moveToHomePlan.ts";

const me = "user-1";
const accounts = [
  { id: "card", name: "Card", user_id: me },
  { id: "joint", name: "Joint", user_id: me, household_owned: true, household_id: "home" },
  { id: "shared", name: "Shared", user_id: me, household_id: "home" },
  { id: "theirs", name: "Theirs", user_id: "user-2" },
] as Account[];
const personal = [
  { id: "p-food", name: "Groceries " },
  { id: "p-fun", name: "Fun" },
] as Category[];
const owned = [
  { id: "h-food", name: "groceries", household_owned: true, household_id: "home" },
  { id: "h-bills", name: "Bills", household_owned: true, household_id: "home" },
] as Category[];
const tx = (id: string, extra: Partial<Transaction> = {}) =>
  ({ id, type: "expense", amount: 1000, account_id: "card", category_id: "p-food", date: "2026-12-01", splits: [], ...extra }) as Transaction;

test("matches categories by name and skips what can't move", () => {
  const items = [
    tx("a"),
    tx("b", { category_id: "p-fun" }),
    tx("c", { type: "income" }),
    tx("d", { account_id: "joint" }),
    tx("e", { account_id: "shared" }),
    tx("f", { account_id: "theirs" }),
    tx("g", { splits: [{ category_id: "p-food", amount: 1000 }] } as Partial<Transaction>),
    tx("h", { type: "transfer", to_account_id: "joint" }),
    tx("i", { category_id: "h-food", share_household_id: "home" }),
  ];
  const plan = planMoveToHome({ items, accounts, categories: [...personal, ...owned], homeId: "home", ownedCategories: owned, choice: { mode: "match" }, userId: me });
  assert.deepEqual(plan.moves.map((m) => [m.transaction.id, m.categoryId]), [["a", "h-food"]]);
  assert.deepEqual(Object.fromEntries(plan.skipped.map((s) => [s.transaction.id, s.reason])), {
    b: "no-match", c: "income", d: "home-account", e: "shared-account", f: "not-yours", g: "split", h: "transfer", i: "already-there",
  });
  assert.equal(skipCounts(plan)[0].reason, "no-match");
});

test("one category for all, keeping a partial share already set for that household", () => {
  const items = [tx("a"), tx("b", { share_household_id: "home", share_amount: 400, category_id: "h-food" })];
  const plan = planMoveToHome({ items, accounts, categories: [...personal, ...owned], homeId: "home", ownedCategories: owned, choice: { mode: "one", categoryId: "h-bills" }, userId: me });
  assert.deepEqual(plan.moves.map((m) => [m.transaction.id, m.categoryId, m.shareAmount]), [["a", "h-bills", 1000], ["b", "h-bills", 400]]);
  assert.deepEqual(moveTotals(plan.moves, () => "AED"), [{ currency: "AED", amount: 1400 }]);
});

test("only households that allow it are offered", () => {
  const homes = [{ id: "home", name: "Home" }, { id: "off", name: "Off" }] as never[];
  const offered = homesForMove(homes, {
    home: { enabled: true, can_write: true, can_attribute_personal_expenses: true, categories: owned },
    off: { enabled: true, can_write: true, can_attribute_personal_expenses: false, categories: owned },
  });
  assert.deepEqual(offered.map((h: { id: string }) => h.id), ["home"]);
});

test("runMoves saves in turn, reports progress and stops on failure or sign-out", async () => {
  const calls: string[] = [];
  const requests = ["a", "b", "c"].map((id) => ({ transactionId: id, householdId: "home", categoryId: "h-food", shareAmount: 1 }));
  const progress: number[] = [];
  await assert.rejects(
    runMoves(async (id) => {
      calls.push(id);
      if (id === "b") throw new Error("nope");
      return tx(id);
    }, requests, (_s, done) => progress.push(done)),
    /Moved 1 of 3, then one could not be moved: nope/,
  );
  assert.deepEqual(calls, ["a", "b"]);
  assert.deepEqual(progress, [1]);
  let live = true;
  await assert.rejects(
    runMoves(async (id) => { live = false; return tx(id); }, requests, () => {}, () => live),
    /Session changed/,
  );
});
