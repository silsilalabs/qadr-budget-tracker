import assert from "node:assert/strict";
import test from "node:test";
import type { Account, Budget, Category, Ledger, Transaction } from "../src/domain.ts";
import {
  accountInScope,
  categoriesInScope,
  resolveScope,
  scopeLedger,
  transactionsInScope,
} from "../src/scope.ts";

const ME = "user-me";
const PARTNER = "user-partner";
const HOME = "hh-home";

const account = (id: string, extra: Partial<Account> = {}): Account => ({
  id,
  name: id,
  type: "bank",
  opening_balance: 0,
  opening_date: "2026-01-01",
  color: "",
  user_id: ME,
  ...extra,
});
const tx = (
  id: string,
  account_id: string,
  extra: Partial<Transaction> = {},
): Transaction =>
  ({
    id,
    type: "expense",
    amount: 100,
    account_id,
    date: "2026-12-01",
    payee: id,
    category_id: null,
    ...extra,
  }) as Transaction;

const salary = account("salary");
const card = account("card", { household_id: HOME }); // mine, shared into Home
const joint = account("joint", { household_id: HOME, household_owned: true });
const partnerCard = account("partner-card", {
  user_id: PARTNER,
  household_id: HOME,
});

const ledger = {
  accounts: [salary, card, joint, partnerCard],
  transactions: [
    tx("rent", "salary"),
    tx("food", "card"),
    tx("groceries", "joint"),
    tx("fuel", "partner-card"),
    tx("deposit", "salary", {
      type: "transfer",
      to_account_id: "joint",
      category_id: null,
    }),
  ],
  categories: [],
  budgets: [
    {
      id: "b-me",
      category_id: "c",
      amount: 1,
      start_month: "2026-12",
      end_month: null,
    } as Budget,
    {
      id: "b-home",
      category_id: "c",
      amount: 1,
      start_month: "2026-12",
      end_month: null,
      household_id: HOME,
    } as Budget,
  ],
} as unknown as Ledger;

test("accountInScope: me covers my accounts, including ones I shared in", () => {
  assert.equal(accountInScope(salary, "me", ME), true);
  assert.equal(accountInScope(card, "me", ME), true);
  assert.equal(accountInScope(joint, "me", ME), false);
  assert.equal(accountInScope(partnerCard, "me", ME), false);
});

test("accountInScope: a household covers its accounts from every member", () => {
  assert.equal(accountInScope(salary, HOME, ME), false);
  assert.equal(accountInScope(card, HOME, ME), true);
  assert.equal(accountInScope(joint, HOME, ME), true);
  assert.equal(accountInScope(partnerCard, HOME, ME), true);
});

test("accountInScope: accounts without an owner count as mine", () => {
  assert.equal(
    accountInScope(account("x", { user_id: undefined }), "me", ME),
    true,
  );
  assert.equal(
    accountInScope(account("x", { user_id: PARTNER }), "me", null),
    true,
  );
});

test("resolveScope falls back to everything", () => {
  const homes = [{ id: HOME, name: "Home" }];
  assert.equal(resolveScope(null, homes), "all");
  assert.equal(resolveScope("me", homes), "me");
  assert.equal(resolveScope(HOME, homes), HOME);
  assert.equal(resolveScope("hh-gone", homes), "all");
  assert.equal(resolveScope("me", []), "all");
});

test("scopeLedger: all returns the same ledger", () => {
  assert.equal(scopeLedger(ledger, "all", ME), ledger);
});

test("scopeLedger: me keeps my accounts and the deposit into the joint account", () => {
  const me = scopeLedger(ledger, "me", ME);
  assert.deepEqual(
    me.accounts.map((a) => a.id),
    ["salary", "card"],
  );
  assert.deepEqual(
    me.transactions.map((t) => t.id),
    ["rent", "food", "deposit"],
  );
  assert.deepEqual(
    me.budgets?.map((b) => b.id),
    ["b-me"],
  );
});

test("scopeLedger: home keeps household accounts and the deposit landing in them", () => {
  const home = scopeLedger(ledger, HOME, ME);
  assert.deepEqual(
    home.accounts.map((a) => a.id),
    ["card", "joint", "partner-card"],
  );
  assert.deepEqual(
    home.transactions.map((t) => t.id),
    ["food", "groceries", "fuel", "deposit"],
  );
  assert.deepEqual(
    home.budgets?.map((b) => b.id),
    ["b-home"],
  );
});

test("transactionsInScope keeps transfers touching the scope from either end", () => {
  const out = scopeLedger(ledger, "me", ME); // deposit is kept from the salary side
  assert.ok(out.transactions.some((t) => t.id === "deposit"));
  assert.deepEqual(
    transactionsInScope(ledger, HOME, ME).map((t) => t.id),
    ["food", "groceries", "fuel", "deposit"],
  );
});

test("category pages distinguish a household link from expense-sharing preferences", () => {
  const category = (id: string, extra: Partial<Category> = {}): Category => ({
    id,
    name: id,
    description: "",
    color: "#54245F",
    user_id: ME,
    ...extra,
  });
  const categories = [
    category("personal"),
    category("expense-rule-only", { share_household_id: HOME, share_mode: "always" }),
    category("shared-mine", { household_id: HOME }),
    category("shared-partner", { household_id: HOME, user_id: PARTNER }),
    category("second-household", { household_id: "home-two" }),
    category("unlinked-other-owner", { user_id: PARTNER }),
  ];
  assert.strictEqual(categoriesInScope(categories, "all", ME), categories);
  assert.deepEqual(categoriesInScope(categories, "me", ME).map((c) => c.id), [
    "personal", "expense-rule-only",
  ]);
  assert.deepEqual(categoriesInScope(categories, HOME, ME).map((c) => c.id), [
    "shared-mine", "shared-partner",
  ]);
});
