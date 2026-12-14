import assert from "node:assert/strict";
import test from "node:test";
import type { HouseholdExpense, HouseholdSettlement } from "../src/domain.ts";
import {
  attachShares,
  needsConvertedTotal,
  normalizeHouseholdBalances,
  normalizeHouseholdExpense,
  openExpenses,
  reimburseBalances,
  splitDebts,
  shareFields,
} from "../src/sharedExpenses.ts";

const HOME = "hh-home";
const ME = "user-me";
const PARTNER = "user-partner";
let n = 0;
const expense = (
  amount: number,
  extra: Partial<HouseholdExpense> = {},
): HouseholdExpense => ({
  id: `e${++n}`,
  household_id: HOME,
  paid_by: ME,
  transaction_id: null,
  date: `2026-12-${String(10 + n).padStart(2, "0")}`,
  payee: "Shop",
  amount,
  currency: "AED",
  category_id: null,
  note: "",
  paid_from_account_id: null,
  paid_from_label: null,
  status: "open",
  ...extra,
});
const settlement = (
  amount: number,
  extra: Partial<HouseholdSettlement> = {},
): HouseholdSettlement => ({
  id: `s${++n}`,
  household_id: HOME,
  created_by: ME,
  from_user: null,
  to_user: ME,
  for_account_id: null,
  amount,
  currency: "AED",
  date: "2026-12-30",
  transaction_id: null,
  note: "",
  ...extra,
});

const cash = { paid_from_account_id: "acc-cash", paid_from_label: "Cash" };
const visa = { paid_from_account_id: "acc-visa", paid_from_label: "Visa" };

test("reimburse: Home owes me, broken down by the account that paid", () => {
  const [b] = reimburseBalances(
    HOME,
    [
      expense(5000, cash),
      expense(30000, visa),
      expense(10000, visa),
      expense(2000),
    ],
    [],
  );
  assert.equal(b.userId, ME);
  assert.equal(b.amount, 47000);
  assert.deepEqual(b.byAccount, [
    { accountId: "acc-cash", label: "Cash", amount: 5000 },
    { accountId: "acc-visa", label: "Visa", amount: 40000 },
    { accountId: null, label: null, amount: 2000 },
  ]);
});

test("reimburse: a per-account settle-up comes off that account, others pay the oldest first", () => {
  const expenses = [expense(5000, cash), expense(40000, visa)];
  const [perAccount] = reimburseBalances(HOME, expenses, [
    settlement(40000, { for_account_id: "acc-visa" }),
  ]);
  assert.deepEqual(perAccount.byAccount, [
    { accountId: "acc-cash", label: "Cash", amount: 5000 },
  ]);
  const [general] = reimburseBalances(HOME, expenses, [settlement(6000)]);
  assert.equal(general.amount, 39000);
  assert.deepEqual(general.byAccount, [
    { accountId: "acc-visa", label: "Visa", amount: 39000 },
  ]);
});

test("reimburse: void expenses, other households and split settlements don't count", () => {
  const balances = reimburseBalances(
    HOME,
    [
      expense(100),
      expense(999, { status: "void" }),
      expense(999, { household_id: "other" }),
    ],
    [settlement(50, { from_user: PARTNER })],
  );
  assert.equal(balances.length, 1);
  assert.equal(balances[0].amount, 100);
});

test("reimburse: overpaid shows a negative balance and no breakdown; settled shows nothing", () => {
  assert.deepEqual(
    reimburseBalances(HOME, [expense(100)], [settlement(100)]),
    [],
  );
  const [over] = reimburseBalances(HOME, [expense(100)], [settlement(150)]);
  assert.equal(over.amount, -50);
  assert.deepEqual(over.byAccount, []);
});

test("reimburse: currencies stay apart", () => {
  const balances = reimburseBalances(
    HOME,
    [expense(100), expense(70, { currency: "USD" })],
    [],
  );
  assert.deepEqual(
    balances.map((b) => `${b.currency}:${b.amount}`),
    ["AED:100", "USD:70"],
  );
});

test("split: equal shares, then a settle-up clears it", () => {
  const members = [ME, PARTNER];
  const expenses = [expense(6000), expense(2000, { paid_by: PARTNER })];
  assert.deepEqual(splitDebts(HOME, members, expenses, []), [
    { from: PARTNER, to: ME, currency: "AED", amount: 2000 },
  ]);
  assert.deepEqual(
    splitDebts(HOME, members, expenses, [
      settlement(2000, { from_user: PARTNER, to_user: ME }),
    ]),
    [],
  );
});

test("split: custom weights (60/40)", () => {
  assert.deepEqual(
    splitDebts(HOME, [ME, PARTNER], [expense(10000)], [], {
      [ME]: 60,
      [PARTNER]: 40,
    }),
    [{ from: PARTNER, to: ME, currency: "AED", amount: 4000 }],
  );
});

const NEW = "user-new";

test("split history: a member joining later doesn't owe old expenses", () => {
  const groceries = expense(30000, {
    shares: [
      { user_id: ME, amount: 15000 },
      { user_id: PARTNER, amount: 15000 },
    ],
  });
  // NEW is a member today but wasn't when the groceries were shared.
  const debts = splitDebts(HOME, [ME, PARTNER, NEW], [groceries], []);
  assert.deepEqual(debts, [
    { from: PARTNER, to: ME, currency: "AED", amount: 15000 },
  ]);
});

test("split history: a member who left keeps what they owe and are owed", () => {
  const theyPaid = expense(10000, {
    paid_by: PARTNER,
    shares: [
      { user_id: ME, amount: 5000 },
      { user_id: PARTNER, amount: 5000 },
    ],
  });
  const iPaid = expense(4000, {
    shares: [
      { user_id: ME, amount: 2000 },
      { user_id: PARTNER, amount: 2000 },
    ],
  });
  const partial = settlement(1000, { from_user: ME, to_user: PARTNER });
  // PARTNER has left: only ME is a member today.
  const debts = splitDebts(HOME, [ME], [theyPaid, iPaid], [partial]);
  assert.deepEqual(debts, [
    { from: ME, to: PARTNER, currency: "AED", amount: 2000 },
  ]);
});

test("split history: changing the weights doesn't re-split old expenses", () => {
  const rent = expense(10000, {
    shares: [
      { user_id: ME, amount: 5000 },
      { user_id: PARTNER, amount: 5000 },
    ],
  });
  const debts = splitDebts(HOME, [ME, PARTNER], [rent], [], {
    [ME]: 60,
    [PARTNER]: 40,
  });
  assert.deepEqual(debts, [
    { from: PARTNER, to: ME, currency: "AED", amount: 5000 },
  ]);
});

test("split history: attachShares puts saved parts on their expenses only", () => {
  const a = expense(100);
  const b = expense(200);
  const [withParts, without] = attachShares(
    [a, b],
    [
      { expense_id: a.id, user_id: ME, amount: 60 },
      { expense_id: a.id, user_id: PARTNER, amount: 40 },
      { expense_id: a.id, user_id: NEW, amount: 0 },
    ],
  );
  assert.deepEqual(withParts.shares, [
    { user_id: ME, amount: 60 },
    { user_id: PARTNER, amount: 40 },
  ]);
  assert.equal(without.shares, undefined);
});

test("openExpenses lists open ones newest first; normalize fills defaults", () => {
  const a = expense(1, { date: "2026-12-01" });
  const b = expense(2, { date: "2026-12-05" });
  const c = expense(3, { status: "void" });
  assert.deepEqual(
    openExpenses(HOME, [a, b, c]).map((e) => e.amount),
    [2, 1],
  );
  const raw = normalizeHouseholdExpense({
    id: "x",
    household_id: HOME,
    amount: "12" as unknown as number,
    date: "2026-12-01T00:00:00",
  } as HouseholdExpense);
  assert.equal(raw.amount, 12);
  assert.equal(raw.currency, "AED");
  assert.equal(raw.date, "2026-12-01");
  assert.equal(raw.paid_from_label, null);
});

test("Just me on an always-share category tells the server not to share", () => {
  assert.deepEqual(
    shareFields("", "all", 100, () => 0, false, true),
    {
      share_opt_out: true,
    },
  );
  assert.deepEqual(
    shareFields("", "all", 100, () => 0, false),
    {},
  );
  assert.deepEqual(
    shareFields("h1", "half", 100, () => 0, false, false, true),
    {
      share_household_id: "h1",
      share_amount: 50,
      share_opt_out: false,
    },
  );
});

test("server balances are read safely and only shown when currencies mix", () => {
  const b = normalizeHouseholdBalances({
    household_id: HOME,
    currency: "AED",
    mode: "split",
    people: [
      { user_id: ME, active: true, total: 3700, missing: [], by_currency: { USD: 1000 } },
      { user_id: PARTNER, total: -3700, by_currency: { USD: -1000 } },
      { total: 5 },
    ],
    debts: [
      { from: PARTNER, to: ME, amount: 3700, currency: "AED" },
      { from: PARTNER, to: ME, amount: 0 },
    ],
  });
  assert.equal(b.people.length, 2);
  assert.equal(b.people[1].active, true);
  assert.deepEqual(b.debts, [{ from: PARTNER, to: ME, amount: 3700, currency: "AED" }]);
  assert.equal(needsConvertedTotal(b), true, "USD in an AED household");

  const same = normalizeHouseholdBalances({
    household_id: HOME,
    currency: "AED",
    people: [{ user_id: ME, total: 500, by_currency: { AED: 500 } }],
  });
  assert.equal(same.mode, "reimburse");
  assert.equal(needsConvertedTotal(same), false, "nothing to convert");

  const missing = normalizeHouseholdBalances({
    household_id: HOME,
    currency: "AED",
    people: [{ user_id: ME, total: 0, missing: ["EUR"], by_currency: { AED: 0 } }],
  });
  assert.equal(needsConvertedTotal(missing), true, "a missing rate is worth showing");
  assert.equal(needsConvertedTotal(null), false);
});

test("sharesRequest builds a people or amounts request", async () => {
  const { sharesRequest } = await import("../src/sharedExpenses.ts");
  const rows = [
    { userId: ME, included: true, amount: 300 },
    { userId: PARTNER, included: true, amount: 700 },
    { userId: "user-guest", included: false, amount: 50 },
  ];
  assert.deepEqual(sharesRequest(1000, rows, false), { ok: true, shares: { people: [ME, PARTNER] } });
  assert.deepEqual(sharesRequest(1000, rows, true), { ok: true, shares: { amounts: { [ME]: 300, [PARTNER]: 700 } } });
  assert.deepEqual(sharesRequest(900, rows, true), { ok: false, reason: "sum", sum: 1000 });
  assert.deepEqual(sharesRequest(1000, rows.map((r) => ({ ...r, included: false })), false), { ok: false, reason: "nobody" });
  assert.deepEqual(sharesRequest(1000, [{ userId: ME, included: true, amount: null }], true), { ok: false, reason: "amount" });
  assert.deepEqual(sharesRequest(0, [{ userId: ME, included: true, amount: 0 }], true), { ok: false, reason: "nobody" });
});

test("hasCustomShares spots a split that isn't everyone evenly", async () => {
  const { hasCustomShares } = await import("../src/sharedExpenses.ts");
  const base = { id: "x", household_id: HOME, amount: 300, currency: "AED", status: "open" } as HouseholdExpense;
  assert.equal(hasCustomShares(base, [ME, PARTNER]), false);
  assert.equal(hasCustomShares({ ...base, shares: [{ user_id: ME, amount: 150 }, { user_id: PARTNER, amount: 150 }] }, [ME, PARTNER]), false);
  assert.equal(hasCustomShares({ ...base, shares: [{ user_id: ME, amount: 101 }, { user_id: PARTNER, amount: 100 }] }, [ME, PARTNER]), false);
  assert.equal(hasCustomShares({ ...base, shares: [{ user_id: ME, amount: 300 }] }, [ME, PARTNER]), true);
  assert.equal(hasCustomShares({ ...base, shares: [{ user_id: ME, amount: 100 }, { user_id: PARTNER, amount: 200 }] }, [ME, PARTNER]), true);
});
