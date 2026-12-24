import assert from "node:assert/strict";
import test from "node:test";
import type { Account, Category, HouseholdExpense, Transaction } from "../src/domain.ts";
import { reportingTotals, type RateLookupFn } from "../src/multiCurrency.ts";
import { buildNetWorthSeries, computeNetWorthSummary, type NetWorthItem, type NetWorthSnapshot } from "../src/netWorth.ts";
import {
  handleApiRequest,
  type ApiContext,
  type ApiLedger,
  type ApiNetWorth,
  type ApiTransactionRow,
  type ApiWriteResult,
  type OpenKey,
  type RateNeed,
} from "../src/publicApi.ts";

const ME = "00000000-0000-4000-8000-00000000000a";
const HOME = "10000000-0000-4000-8000-000000000001";
const KEY = "sfk_" + "0123456789abcdef".repeat(3);
const TODAY = "2026-03-31";

const account = (id: string, extra: Partial<Account> = {}): Account => ({
  id, user_id: ME, name: id, type: "current", currency: "AED", opening_balance: 0,
  opening_date: "2026-01-01", color: "", off_budget: false, household_id: null, household_owned: false, ...extra,
});
// The database sends null for every empty field, so the made-up rows do too.
const tx = (id: string, date: string, amount: number, extra: Record<string, unknown> = {}) => ({
  id, date, amount, type: "expense", account_id: "bank", to_account_id: null, to_amount: null, category_id: null,
  splits: [], fx_status: "exact", share_household_id: null, share_amount: null, ...extra,
}) as unknown as Transaction;
const category = (id: string, name: string, extra: Partial<Category> = {}): Category =>
  ({ id, name, description: "", color: "", household_id: null, household_owned: false, ...extra });

const CATEGORIES = [category("food", "Food"), category("fun", "Fun"), category("home-food", "Home food", { household_id: HOME, household_owned: true })];
const ledger = (transactions: Transaction[], accounts = [account("bank")], extra: Partial<ApiLedger> = {}): ApiLedger =>
  ({ currency: "AED", accounts, categories: CATEGORIES, transactions, expenses: [], ...extra });

const usd: RateLookupFn = (from) => (from === "USD" ? { rate: 3.6725, estimated: true } : { rate: null, estimated: true });

const BANK = "20000000-0000-4000-8000-000000000001";
const SAVINGS = "20000000-0000-4000-8000-000000000002";
const FOOD = "40000000-0000-4000-8000-000000000001";
const ID = "30000000-0000-4000-8000-00000000000a";
const ROW: ApiTransactionRow = { id: ID, date: "2026-03-05", type: "expense", amount: 1250, currency: "AED", payee: "Example Market",
  account_id: BANK, to_account_id: null, to_amount: null, to_currency: null, category_id: "food", splits: [], household_amount: 0 };

function setup(options: {
  key?: OpenKey;
  scopes?: string[];
  access?: string;
  ledger?: ApiLedger;
  home?: ApiLedger | null;
  netWorth?: ApiNetWorth;
  rows?: ApiTransactionRow[];
  written?: ApiWriteResult;
} = {}) {
  const calls: unknown[][] = [];
  const needs: RateNeed[] = [];
  const ctx: ApiContext = {
    today: TODAY,
    hash: (key) => `hash of ${key}`,
    async rates(asked) {
      needs.push(...asked);
      return usd;
    },
    store: {
      async open(hash) {
        calls.push(["open", hash]);
        return options.key ?? { status: "ok", user_id: ME, name: "Tracker", expires_at: null,
          scopes: options.scopes ?? ["days", "net_worth", "accounts", "transactions", "household"],
          ...(options.access ? { access: options.access } : {}) };
      },
      async households(...args) {
        calls.push(["households", ...args]);
        return [{ id: HOME, name: "Home" }];
      },
      async ledger(...args) {
        calls.push(["ledger", ...args]);
        return args[1] ? (options.home ?? null) : (options.ledger ?? ledger([]));
      },
      async netWorth(...args) {
        calls.push(["netWorth", ...args]);
        return options.netWorth ?? { items: [], snapshots: [], inclusions: [] };
      },
      async transactions(...args) {
        calls.push(["transactions", ...args]);
        const [, range, after, limit] = args;
        return (options.rows ?? [])
          .filter((r) => r.date >= range.from && r.date <= range.to)
          .filter((r) => !after || `${r.date}${r.id}` > `${after.date}${after.id}`)
          .slice(0, limit);
      },
      async addTransaction(...args) {
        calls.push(["add", ...args]);
        return options.written ?? { status: "created", transaction: ROW };
      },
      async editTransaction(...args) {
        calls.push(["edit", ...args]);
        return options.written ?? { status: "ok", transaction: ROW };
      },
    },
  };
  const get = async (address: string, authorization: string | null = `Bearer ${KEY}`, method = "GET") => {
    const url = new URL(address, "https://example.test");
    return (await handleApiRequest({ method, path: url.pathname, params: url.searchParams, authorization }, ctx)) as { status: number; body: any; headers?: Record<string, string> };
  };
  const send = async (method: string, path: string, body: unknown) =>
    (await handleApiRequest({ method, path, params: new URLSearchParams(), authorization: `Bearer ${KEY}`,
      body: async () => (typeof body === "string" ? body : JSON.stringify(body)) }, ctx)) as { status: number; body: any; headers?: Record<string, string> };
  return { get, send, calls, needs };
}

test("a request needs a working key", async () => {
  const none = setup();
  assert.equal((await none.get("/v1/me", null)).body.error.code, "missing_key");
  assert.equal((await none.get("/v1/me", "Basic abc")).status, 401);
  assert.equal((await none.get("/v1/me", "Bearer flc_something")).body.error.code, "invalid_key");
  assert.deepEqual(none.calls, [], "nothing is looked up without a key");
  for (const [status, code, http] of [["unknown", "invalid_key", 401], ["expired", "expired_key", 401], ["limited", "rate_limited", 429]] as const) {
    const s = setup({ key: { status } });
    const reply = await s.get("/v1/me");
    assert.equal(reply.status, http);
    assert.equal(reply.body.error.code, code);
    assert.equal(s.calls.length, 1, "no data is read");
  }
  assert.equal((await setup({ key: { status: "limited" } }).get("/v1/me")).headers?.["Retry-After"], "60");
  const ok = setup();
  await ok.get("/v1/me");
  assert.deepEqual(ok.calls[0], ["open", `hash of ${KEY}`], "only the key's hash is looked up");
});

test("each address takes only its own methods, and nothing can be deleted", async () => {
  const s = setup();
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) assert.equal((await s.get("/v1/me", `Bearer ${KEY}`, method)).status, 405);
  for (const method of ["PUT", "PATCH", "DELETE"]) assert.equal((await s.get("/v1/transactions", `Bearer ${KEY}`, method)).status, 405);
  for (const method of ["GET", "POST", "DELETE"]) assert.equal((await s.get(`/v1/transactions/${ID}`, `Bearer ${KEY}`, method)).status, 405);
  assert.deepEqual(s.calls, []);
});

test("each address needs its own permission", async () => {
  const range = "from=2026-03-01&to=2026-03-02";
  const addresses = {
    days: `/v1/days?${range}`,
    net_worth: `/v1/net-worth?${range}`,
    transactions: `/v1/transactions?${range}`,
    household: `/v1/days?${range}&household=${HOME}`,
  };
  const all = Object.keys(addresses);
  for (const [scope, address] of Object.entries(addresses)) {
    const without = setup({ scopes: all.filter((s) => s !== scope), home: ledger([]) });
    const refused = await without.get(address);
    assert.equal(refused.status, 403, scope);
    assert.equal(refused.body.error.code, "missing_permission");
    assert.equal(without.calls.length, 1, "no data is read");
    assert.equal((await setup({ scopes: [scope], home: ledger([]) }).get(address)).status, 200, scope);
  }
});

test("every read is for the key's owner", async () => {
  const s = setup({ home: ledger([]) });
  for (const address of ["/v1/me", "/v1/accounts", "/v1/days?from=2026-03-01&to=2026-03-01", `/v1/days?from=2026-03-01&to=2026-03-01&household=${HOME}`,
    "/v1/net-worth?from=2026-03-01&to=2026-03-01", "/v1/transactions?from=2026-03-01&to=2026-03-01&user_id=someone-else"])
    assert.equal((await s.get(address)).status, 200, address);
  for (const [name, user] of s.calls) if (name !== "open") assert.equal(user, ME, String(name));
});

test("me says what the key can do, and lists households only with that permission", async () => {
  const full = (await setup().get("/v1/me")).body;
  assert.deepEqual(full.key, { name: "Tracker", permissions: ["days", "net_worth", "accounts", "transactions", "household"], access: "read", expires_at: null });
  assert.equal(full.currency, "AED");
  assert.equal(full.decimals, 2);
  assert.deepEqual(full.households, [{ id: HOME, name: "Home" }]);
  assert.equal("households" in (await setup({ scopes: ["days"] }).get("/v1/me")).body, false);
});

test("date ranges are checked, and stop at today", async () => {
  const s = setup();
  for (const q of ["", "from=2026-03-01", "from=2026-02-30&to=2026-03-01", "from=2026-03-02&to=2026-03-01", "from=2025-03-30&to=2026-03-31"])
    assert.equal((await s.get(`/v1/days?${q}`)).status, 400, q);
  const year = (await s.get("/v1/days?from=2025-03-31&to=2026-03-31")).body;
  assert.equal(year.days.length, 366);
  const ahead = (await s.get("/v1/days?from=2026-03-30&to=2026-12-31")).body;
  assert.equal(ahead.to, TODAY);
  assert.deepEqual(ahead.days.map((d: { date: string }) => d.date), ["2026-03-30", "2026-03-31"]);
  assert.deepEqual((await s.get("/v1/days?from=2027-01-01&to=2027-01-02")).body.days, []);
});

const MIXED = ledger(
  [
    tx("t1", "2026-03-01", 1000, { category_id: "food" }),
    tx("t2", "2026-03-01", 3000, { splits: [{ category_id: "food", amount: 1000 }, { category_id: "fun", amount: 2000 }] }),
    tx("t3", "2026-03-01", 9000, { type: "income" }),
    tx("t4", "2026-03-01", 5000, { type: "transfer", to_account_id: "savings" }),
    tx("t5", "2026-03-02", 100, { account_id: "dollars", category_id: "fun" }),
    tx("t6", "2026-03-02", 777, { account_id: "hidden", category_id: "fun" }),
    tx("t7", "2026-03-03", 800, { category_id: "home-food", share_household_id: HOME, share_amount: 300 }),
    tx("t8", "2026-03-03", 400, { category_id: "home-food", share_household_id: HOME }),
    tx("t9", "2026-03-03", 50, { account_id: "euros" }),
  ],
  [account("bank"), account("savings"), account("dollars", { currency: "USD" }), account("euros", { currency: "EUR" }), account("hidden", { off_budget: true })],
);

test("daily totals follow the app: no transfers, no off-budget accounts, splits by category", async () => {
  const s = setup({ ledger: MIXED });
  const { days } = (await s.get("/v1/days?from=2026-03-01&to=2026-03-04")).body;
  assert.deepEqual(days[0], {
    date: "2026-03-01", spending: 4000, income: 9000, estimated: false, incomplete: false,
    categories: [
      { id: "food", name: "Food", spending: 2000, income: 0 },
      { id: "fun", name: "Fun", spending: 2000, income: 0 },
      { id: null, name: null, spending: 0, income: 9000 },
    ],
  });
  assert.equal(days[1].spending, 367, "dollars are converted, and marked as an estimate");
  assert.equal(days[1].estimated, true);
  assert.equal(days[3].spending, 0, "a day with nothing is still listed");
  assert.deepEqual(s.needs.map((n) => n.from), ["USD", "EUR"]);
});

test("a day that can't be converted is marked incomplete", async () => {
  const { days } = (await setup({ ledger: MIXED }).get("/v1/days?from=2026-03-03&to=2026-03-03")).body;
  assert.equal(days[0].incomplete, true);
  assert.equal(days[0].spending, 500, "the part shared with a household isn't personal spending");
  assert.deepEqual(days[0].categories.map((c: { name: string | null }) => c.name), [null], "and the household's category isn't named");
});

test("the days add up to the app's own total", async () => {
  const { days } = (await setup({ ledger: MIXED }).get("/v1/days?from=2026-03-01&to=2026-03-02")).body;
  const inApp = reportingTotals(MIXED.transactions.filter((t) => t.date <= "2026-03-02" && t.account_id !== "hidden"), MIXED.accounts, "AED", usd);
  const sum = (key: string) => days.reduce((n: number, d: Record<string, number>) => n + d[key], 0);
  assert.equal(sum("spending"), inApp.expense);
  assert.equal(sum("income"), inApp.income);
});

test("household totals are its own accounts plus what members shared", async () => {
  const expense = { id: "e1", household_id: HOME, date: "2026-03-03", amount: 300, currency: "AED", category_id: "home-food", status: "open" } as HouseholdExpense;
  const home = ledger([tx("h1", "2026-03-03", 250, { account_id: "joint", category_id: "home-food" })],
    [account("joint", { household_id: HOME, household_owned: true, user_id: "someone" })], { expenses: [expense] });
  const { days, household } = (await setup({ home }).get(`/v1/days?from=2026-03-03&to=2026-03-03&household=${HOME}`)).body;
  assert.equal(household, HOME);
  assert.equal(days[0].spending, 550);
  assert.deepEqual(days[0].categories, [{ id: "home-food", name: "Home food", spending: 550, income: 0 }]);
  assert.equal((await setup({ home: null }).get(`/v1/days?from=2026-03-03&to=2026-03-03&household=${HOME}`)).status, 404);
  assert.equal((await setup().get("/v1/days?from=2026-03-03&to=2026-03-03&household=all")).status, 400);
});

const ITEMS = [
  { id: "car", kind: "asset", category: "vehicle", current_value: 90_000, as_of_date: "2026-03-10", name: "", notes: "", color: "" },
  { id: "debt", kind: "liability", category: "personal_loan", current_value: 20_000, as_of_date: "2026-02-10", name: "", notes: "", color: "" },
  { id: "flat", kind: "asset", category: "property", current_value: 5_000, as_of_date: "2026-01-01", linked_account_id: "savings", name: "", notes: "", color: "" },
  { id: "out", kind: "asset", category: "property", current_value: 1, as_of_date: "2026-01-01", include_in_net_worth: false, name: "", notes: "", color: "" },
] as NetWorthItem[];
const SNAPSHOTS = [
  { id: "s2", item_id: "car", value: 90_000, date: "2026-03-10", notes: "", revision: 2 },
  { id: "s1", item_id: "car", value: 95_000, date: "2026-03-10", notes: "", revision: 1 },
  { id: "s0", item_id: "car", value: 100_000, date: "2026-02-05", notes: "", revision: 1 },
] as NetWorthSnapshot[];
const WORTH = ledger(
  [
    tx("w1", "2026-02-02", 1000),
    tx("w2", "2026-02-20", 7000, { type: "income" }),
    tx("w3", "2026-03-15", 3673, { type: "transfer", to_account_id: "dollars", to_amount: 1000 }),
    tx("w4", "2026-03-15", 500, { type: "transfer", to_account_id: "savings" }),
    tx("w5", "2026-03-20", 60_000, { account_id: "card" }),
    tx("w6", "2026-03-21", 10, { account_id: "tracked" }),
  ],
  [account("bank", { opening_balance: 50_000, opening_date: "2026-03-01" }), account("savings", { opening_balance: 9 }), account("card", { type: "credit_card" }),
    account("dollars", { currency: "USD" }), account("tracked", { off_budget: true, opening_balance: 400 }), account("hidden", { off_budget: true, opening_balance: 5 })],
);
const INCLUSIONS = [{ account_id: "tracked", include_in_net_worth: true }];

test("daily net worth matches the Net Worth page, today and at past month ends", async () => {
  const s = setup({ ledger: WORTH, netWorth: { items: ITEMS, snapshots: SNAPSHOTS, inclusions: INCLUSIONS } });
  const { days } = (await s.get("/v1/net-worth?from=2026-01-31&to=2026-03-31")).body;
  assert.equal(days.length, 60);
  const on = (date: string) => days.find((d: { date: string }) => d.date === date);
  const plain = WORTH.transactions.map(({ to_amount, ...t }) => (to_amount == null ? t : { ...t, to_amount }));
  const options = { reportingCurrency: "AED", rateLookup: usd, inclusions: INCLUSIONS };
  const page = computeNetWorthSummary(WORTH.accounts, plain, ITEMS, TODAY, options);
  assert.deepEqual([on(TODAY).net_worth, on(TODAY).assets, on(TODAY).liabilities], [page.netWorth, page.totalAssets, page.totalLiabilities]);
  for (const point of buildNetWorthSeries(WORTH.accounts, plain, ITEMS, SNAPSHOTS, 3, TODAY, options))
    assert.equal(on(point.date).net_worth, point.netWorth, point.date);
  assert.equal(on("2026-03-14").estimated, false);
  assert.equal(on("2026-03-15").estimated, true);
});

test("accounts give today's balance in their own currency", async () => {
  const { accounts, as_of } = (await setup({ ledger: WORTH }).get("/v1/accounts")).body;
  assert.equal(as_of, TODAY);
  assert.deepEqual(accounts.find((a: { id: string }) => a.id === "dollars"),
    { id: "dollars", name: "dollars", type: "current", currency: "USD", decimals: 2, balance: 1000, off_budget: false, is_loan: false });
  assert.equal(accounts.find((a: { id: string }) => a.id === "bank").balance, 50_000 - 3673 - 500);
});

test("transactions come in pages that don't repeat or skip", async () => {
  const rows: ApiTransactionRow[] = Array.from({ length: 5 }, (_, i) => ({
    id: `30000000-0000-4000-8000-00000000000${i}`, date: i < 3 ? "2026-03-01" : "2026-03-02", type: "expense", amount: 100 + i, currency: "AED", payee: "Shop",
    account_id: "bank", to_account_id: null, to_amount: null, to_currency: null, category_id: i ? "food" : "someone-elses", splits: [], household_amount: 0 }));
  const s = setup({ rows });
  const seen: string[] = [];
  let cursor: string | null = "";
  let pages = 0;
  while (cursor !== null) {
    const { body } = await s.get(`/v1/transactions?from=2026-03-01&to=2026-03-31&limit=2${cursor && `&cursor=${encodeURIComponent(cursor)}`}`);
    seen.push(...body.transactions.map((t: { id: string }) => t.id));
    cursor = body.next_cursor;
    pages++;
  }
  assert.equal(pages, 3);
  assert.deepEqual(seen, rows.map((r) => r.id));
  const [first, second] = (await s.get("/v1/transactions?from=2026-03-01&to=2026-03-31")).body.transactions;
  assert.deepEqual(first.categories, [{ id: null, name: null, amount: 100 }], "a category the person can't see isn't given");
  assert.deepEqual(second.categories, [{ id: "food", name: "Food", amount: 101 }]);
  for (const q of ["limit=0", "limit=501", "limit=x", "cursor=nope", `cursor=${btoa("2026-03-01|x")}`])
    assert.equal((await s.get(`/v1/transactions?from=2026-03-01&to=2026-03-31&${q}`)).status, 400, q);
});

test("other addresses don't exist", async () => {
  assert.equal((await setup().get("/v1/users")).status, 404);
  assert.equal((await setup().get("/")).status, 404);
});


test("accounts come without balances when the key can only read transactions", async () => {
  const s = setup({ ledger: WORTH, scopes: ["transactions"] });
  const { body } = await s.get("/v1/accounts");
  assert.equal("as_of" in body, false);
  assert.deepEqual(body.accounts[0], { id: "bank", name: "bank", type: "current", currency: "AED", decimals: 2, off_budget: false, is_loan: false });
  assert.equal((await setup({ scopes: ["days"] }).get("/v1/accounts")).status, 403);
  assert.equal((await setup({ scopes: ["accounts"], ledger: WORTH }).get("/v1/accounts")).body.accounts.length, WORTH.accounts.length);
});

test("categories list those a transaction can use", async () => {
  assert.deepEqual((await setup().get("/v1/categories")).body.categories, [{ id: "food", name: "Food" }, { id: "fun", name: "Fun" }]);
  assert.equal((await setup({ scopes: ["days", "accounts"] }).get("/v1/categories")).status, 403);
});

const ADD = { type: "expense", date: "2026-03-05", amount: 1250, account_id: BANK };

test("the access level decides whether a key can add or edit", async () => {
  const tries = async (options: Parameters<typeof setup>[0]) => {
    const s = setup(options);
    const statuses = [(await s.send("POST", "/v1/transactions", ADD)).status, (await s.send("PATCH", `/v1/transactions/${ID}`, { amount: 1 })).status];
    return { statuses, wrote: s.calls.filter(([name]) => name === "add" || name === "edit").length };
  };
  assert.deepEqual(await tries({ access: "read" }), { statuses: [403, 403], wrote: 0 });
  assert.deepEqual(await tries({}), { statuses: [403, 403], wrote: 0 }, "a key without a level only reads");
  assert.deepEqual(await tries({ access: "admin" }), { statuses: [403, 403], wrote: 0 }, "so does an unknown level");
  assert.deepEqual(await tries({ access: "add" }), { statuses: [201, 403], wrote: 1 });
  assert.deepEqual(await tries({ access: "edit" }), { statuses: [201, 200], wrote: 2 });
  assert.deepEqual(await tries({ access: "edit", scopes: ["days"] }), { statuses: [403, 403], wrote: 0 }, "not without the transactions permission");
  assert.deepEqual(await tries({ access: "edit", key: { status: "expired" } }), { statuses: [401, 401], wrote: 0 });
});

test("adding sends a clean transaction for the key's owner and answers with it", async () => {
  const s = setup({ access: "add" });
  const reply = await s.send("POST", "/v1/transactions", { ...ADD, id: ID.toUpperCase(), payee: "  Example Market ", category_id: FOOD, notes: "weekly" });
  assert.equal(reply.status, 201);
  assert.deepEqual(reply.body.transaction.categories, [{ id: "food", name: "Food", amount: 1250 }]);
  assert.deepEqual(s.calls.find(([name]) => name === "add"), ["add", ME, { id: ID, type: "expense", date: "2026-03-05", amount: 1250, to_amount: null,
    account_id: BANK, to_account_id: null, category_id: FOOD, payee: "Example Market", notes: "weekly" }]);
  const again = await setup({ access: "add", written: { status: "exists", transaction: ROW } }).send("POST", "/v1/transactions", { ...ADD, id: ID });
  assert.equal(again.status, 200, "sending it again isn't an error, and adds nothing");
  const move = { type: "transfer", date: "2026-03-05", amount: 3673, to_amount: 1000, account_id: BANK, to_account_id: SAVINGS };
  assert.equal((await s.send("POST", "/v1/transactions", move)).status, 201);
});

test("anything wrong with a new transaction is refused before it is saved", async () => {
  const s = setup({ access: "edit" });
  const wrong: unknown[] = [
    "", "nope", "[]", "null", { ...ADD, type: "gift" }, { ...ADD, amount: 0 }, { ...ADD, amount: -5 }, { ...ADD, amount: 12.5 }, { ...ADD, amount: "1250" },
    { ...ADD, amount: 100_000_000_001 }, { ...ADD, date: "2026-02-30" }, { ...ADD, date: "2026-04-01" }, { ...ADD, date: undefined }, { ...ADD, account_id: "bank" },
    { ...ADD, account_id: undefined }, { ...ADD, id: "1" }, { ...ADD, payee: 5 }, { ...ADD, payee: "x".repeat(121) }, { ...ADD, payee: "a\0b" }, { ...ADD, notes: "x".repeat(501) },
    { ...ADD, category: FOOD }, { ...ADD, user_id: ME }, { ...ADD, to_account_id: SAVINGS }, { ...ADD, to_amount: 5 },
    { ...ADD, type: "transfer" }, { ...ADD, type: "transfer", to_account_id: BANK }, { ...ADD, type: "transfer", to_account_id: SAVINGS, category_id: FOOD },
    JSON.stringify({ ...ADD, notes: "" }) + " ".repeat(10_000),
  ];
  for (const body of wrong) {
    const reply = await s.send("POST", "/v1/transactions", body);
    assert.equal(reply.status, 400, JSON.stringify(body)?.slice(0, 200));
    assert.equal(reply.body.error.code, "bad_request");
  }
  assert.equal(s.calls.some(([name]) => name === "add"), false);
});

test("editing sends only the fields given", async () => {
  const s = setup({ access: "edit" });
  assert.equal((await s.send("PATCH", `/v1/transactions/${ID}`, { payee: " New name ", category_id: null })).status, 200);
  assert.deepEqual(s.calls.find(([name]) => name === "edit"), ["edit", ME, ID, { payee: "New name", category_id: null }]);
  for (const body of [{}, { amount: null }, { date: null }, { payee: null }, { type: "income" }, { account_id: BANK }, { notes: "x" }, { date: "2026-04-01" }])
    assert.equal((await s.send("PATCH", `/v1/transactions/${ID}`, body)).status, 400, JSON.stringify(body));
  assert.equal((await s.send("PATCH", "/v1/transactions/x", { amount: 1 })).status, 404);
  assert.equal(s.calls.filter(([name]) => name === "edit").length, 1);
});

test("a change the database refuses says why", async () => {
  for (const [status, http, code] of [["not_found", 404, "not_found"], ["no_account", 400, "bad_request"], ["needs_to_amount", 400, "bad_request"], ["deleted", 409, "deleted"],
    ["id_taken", 409, "id_taken"], ["shared", 409, "change_in_app"], ["something new", 409, "change_in_app"]] as const) {
    const reply = await setup({ access: "edit", written: { status } }).send("PATCH", `/v1/transactions/${ID}`, { amount: 1 });
    assert.deepEqual([reply.status, reply.body.error.code], [http, code], status);
  }
});
