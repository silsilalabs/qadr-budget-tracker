import test from "node:test";
import assert from "node:assert/strict";
import { budgetLedger, countsInStats, isOffBudget, sortByBudget } from "../src/offBudget.ts";
import { balance, emptyLedger, type Account, type Ledger, type Transaction } from "../src/domain.ts";
import { totalNetBalanceInReporting } from "../src/multiCurrency.ts";
import { normalizeRecord } from "../src/backendTypes.ts";

const account = (id: string, extra: Partial<Account> = {}): Account => ({
  id,
  name: `Account ${id}`,
  type: "current",
  opening_balance: 0,
  opening_date: "1970-01-01",
  color: "#000",
  ...extra,
});
const tx = (id: string, extra: Partial<Transaction>): Transaction => ({
  id,
  date: "2026-11-10",
  account_id: "on",
  to_account_id: null,
  category_id: null,
  type: "expense",
  amount: 1000,
  payee: "Sample Shop",
  notes: "",
  ...extra,
});

const ledger: Ledger = {
  ...emptyLedger,
  accounts: [
    account("on", { opening_balance: 50_000 }),
    account("invest", { off_budget: true, opening_balance: 900_000 }),
    account("loan", { off_budget: true }),
  ],
  transactions: [
    tx("spend", {}),
    tx("growth", { account_id: "invest", type: "income", amount: 5_000 }),
    tx("move", { type: "transfer", to_account_id: "invest", amount: 20_000 }),
    tx("back", { type: "transfer", account_id: "invest", to_account_id: "on", amount: 3_000 }),
    tx("between", { type: "transfer", account_id: "invest", to_account_id: "loan", amount: 7_000 }),
  ],
};

test("off-budget accounts and their own transactions are left out of stats", () => {
  const stats = budgetLedger(ledger);
  assert.deepEqual(stats.accounts.map((a) => a.id), ["on"]);
  assert.deepEqual(stats.transactions.map((t) => t.id), ["spend", "move", "back"]);
  // The on-budget balance is unchanged, the off-budget balances are not in net worth.
  assert.equal(balance(stats.accounts[0], stats.transactions), balance(ledger.accounts[0], ledger.transactions));
  assert.equal(totalNetBalanceInReporting(stats.accounts, stats.transactions, "AED").total, 50_000 - 1_000 - 20_000 + 3_000);
});

test("a ledger with only on-budget accounts is returned as is", () => {
  const plain = { ...ledger, accounts: [account("on")] };
  assert.equal(budgetLedger(plain), plain);
  assert.equal(countsInStats(tx("x", {}), new Set()), true);
});

test("off-budget accounts sort after on-budget ones and survive loading", () => {
  assert.deepEqual(sortByBudget(ledger.accounts).map((a) => a.id), ["on", "invest", "loan"]);
  assert.deepEqual(sortByBudget([ledger.accounts[1], ledger.accounts[0]]).map((a) => a.id), ["on", "invest"]);
  assert.equal(isOffBudget(normalizeRecord("accounts", { ...account("a"), off_budget: true })), true);
  assert.equal("off_budget" in normalizeRecord("accounts", { ...account("a"), off_budget: false }), false);
});

test("account loan capability is absent on old schemas and retained when false", () => {
  assert.equal("is_loan" in normalizeRecord("accounts", account("a")), false);
  assert.equal(normalizeRecord("accounts", { ...account("a"), is_loan: false }).is_loan, false);
  assert.equal(normalizeRecord("accounts", { ...account("a"), is_loan: true }).is_loan, true);
});
