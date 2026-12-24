// The API behind people's own API keys (docs/api.md). The `api` Edge Function
// supplies the store and the exchange rates; everything here is plain logic, and the totals
// come from the same functions the app's pages use, so both show the same numbers.
//
// One server process answers several people at once, so nothing here may set the shared
// main currency (setMainCurrency): the currency is always passed along.

import { getCurrencyDecimals, normalizeCurrencyCode } from "./currency.ts";
import {
  accountCurrency,
  accountDelta,
  addDaysIso,
  isIsoCalendarDate,
  type Account,
  type Category,
  type HouseholdExpense,
  type Ledger,
  type Transaction,
} from "./domain.ts";
import { transactionCategoryAmounts } from "./enrichment.ts";
import {
  applyPersonalSpendingExclusion,
  householdExpenseToVirtualTransaction,
  virtualHouseholdExpenseAccount,
} from "./householdWorkspaces.ts";
import {
  accountCurrencyMap,
  convertAmountToReporting,
  convertTransactionToReporting,
  transactionCategoryAmountsInReporting,
  type RateLookupFn,
} from "./multiCurrency.ts";
import {
  accountBalanceAsOf,
  countsInNetWorth,
  type NetWorthAccountInclusion,
  type NetWorthItem,
  type NetWorthSnapshot,
} from "./netWorth.ts";
import { budgetLedger } from "./offBudget.ts";
import { scopeLedger } from "./scope.ts";

export const API_SCOPES = ["days", "net_worth", "accounts", "transactions", "household"] as const;
export type ApiScope = (typeof API_SCOPES)[number];

/** What a key may do with transactions. Each level includes the ones before it. */
export const API_ACCESS = ["read", "add", "edit"] as const;
export type ApiAccess = (typeof API_ACCESS)[number];

export const MAX_AMOUNT = 100_000_000_000;
export const MAX_BODY_CHARS = 10_000;
export const MAX_RANGE_DAYS = 366;
export const DEFAULT_PAGE = 100;
export const MAX_PAGE = 500;

export interface OpenKey {
  status: "ok" | "unknown" | "expired" | "limited";
  user_id?: string;
  name?: string;
  scopes?: string[];
  access?: string;
  expires_at?: string | null;
}

export interface ApiLedger {
  currency: string;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  expenses: HouseholdExpense[];
}

export interface ApiNetWorth {
  items: NetWorthItem[];
  snapshots: NetWorthSnapshot[];
  inclusions: NetWorthAccountInclusion[];
}

export interface ApiTransactionRow {
  id: string;
  date: string;
  type: Transaction["type"];
  amount: number;
  currency: string;
  payee: string;
  account_id: string | null;
  to_account_id: string | null;
  to_amount: number | null;
  to_currency: string | null;
  category_id: string | null;
  splits: { category_id: string | null; amount: number }[];
  household_amount: number;
}

export interface NewApiTransaction {
  id: string | null;
  type: Transaction["type"];
  date: string;
  amount: number;
  to_amount: number | null;
  account_id: string;
  to_account_id: string | null;
  category_id: string | null;
  payee: string;
  notes: string;
}

export type ApiTransactionChanges = Partial<
  Pick<NewApiTransaction, "date" | "amount" | "to_amount" | "category_id" | "payee">
>;

export interface ApiWriteResult {
  /** "created", "exists" or "ok", or why nothing was saved (a key of WRITE_PROBLEMS). */
  status: string;
  transaction?: ApiTransactionRow;
}

/** Everything here takes the key owner's id; the database functions keep to that person. */
export interface ApiStore {
  open(keyHash: string): Promise<OpenKey>;
  households(userId: string): Promise<{ id: string; name: string }[]>;
  /** Null when the person isn't in the household. */
  ledger(
    userId: string,
    household: string | null,
    range: { from: string; to: string } | null,
  ): Promise<ApiLedger | null>;
  netWorth(userId: string): Promise<ApiNetWorth>;
  transactions(
    userId: string,
    range: { from: string; to: string },
    after: { date: string; id: string } | null,
    limit: number,
  ): Promise<ApiTransactionRow[]>;
  addTransaction(userId: string, value: NewApiTransaction): Promise<ApiWriteResult>;
  editTransaction(userId: string, id: string, changes: ApiTransactionChanges): Promise<ApiWriteResult>;
}

export interface RateNeed {
  from: string;
  to: string;
  date: string;
}

export interface ApiContext {
  store: ApiStore;
  /** The current day where the app counts days (Dubai). */
  today: string;
  hash(key: string): string | Promise<string>;
  /** Gets the rates ready and returns the lookup the calculations use. */
  rates(needs: RateNeed[]): Promise<RateLookupFn>;
}

export interface ApiReply {
  status: number;
  body: Record<string, unknown>;
  headers?: Record<string, string>;
}

class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly headers?: Record<string, string>;
  constructor(status: number, code: string, message: string, headers?: Record<string, string>) {
    super(message);
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

const bad = (message: string) => new ApiError(400, "bad_request", message);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function apiErrorReply(status: number, code: string, message: string, headers?: Record<string, string>): ApiReply {
  return { status, body: { error: { code, message } }, ...(headers ? { headers } : {}) };
}

function readRange(params: URLSearchParams, today: string): { from: string; to: string } {
  const from = params.get("from") ?? "";
  const asked = params.get("to") ?? "";
  if (!isIsoCalendarDate(from) || !isIsoCalendarDate(asked))
    throw bad("Give from and to as dates, like from=2026-01-01&to=2026-01-31.");
  if (asked < from) throw bad("to must be the same day as from, or later.");
  // Days that haven't come yet have no totals, so the answer stops at today.
  const to = asked > today ? today : asked;
  if (from <= to && addDaysIso(from, MAX_RANGE_DAYS) <= to)
    throw bad(`Ask for at most ${MAX_RANGE_DAYS} days at a time.`);
  return { from, to };
}

function eachDay(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDaysIso(day, 1)) days.push(day);
  return days;
}

/** Only cross-currency transfers have a to_amount; the calculations expect it to be absent otherwise. */
function withoutEmptyFields(data: ApiLedger): ApiLedger {
  return {
    ...data,
    transactions: data.transactions.map((t) => {
      const { to_amount, ...rest } = t;
      return to_amount == null ? rest : { ...rest, to_amount };
    }),
  };
}

function asLedger(data: ApiLedger): Ledger {
  return { accounts: data.accounts, categories: data.categories, transactions: data.transactions };
}

interface CategoryTotal {
  id: string | null;
  name: string | null;
  spending: number;
  income: number;
}

/**
 * Spending and income for each day, as the app's pages count them. "Me" is a person's own
 * accounts without the part of an expense shared with a household; a household is its own
 * accounts plus the parts its members shared into it. Every expense is in one of them only.
 */
export async function dailyTotals(
  data: ApiLedger,
  range: { from: string; to: string },
  currency: string,
  userId: string,
  household: string | null,
  rates: ApiContext["rates"],
): Promise<Record<string, unknown>[]> {
  const stats = budgetLedger(scopeLedger(asLedger(data), household ?? "me", userId));
  let transactions: Transaction[];
  let accounts = data.accounts;
  if (household) {
    transactions = [...stats.transactions, ...data.expenses.map(householdExpenseToVirtualTransaction)];
    accounts = [
      ...accounts,
      ...[...new Set(data.expenses.map((e) => normalizeCurrencyCode(e.currency)))].map(virtualHouseholdExpenseAccount),
    ];
  } else {
    transactions = applyPersonalSpendingExclusion(
      stats.transactions,
      new Set(data.categories.filter((c) => c.household_owned).map((c) => c.id)),
    );
  }
  const counted = transactions.filter(
    (t) => t.type !== "transfer" && t.date >= range.from && t.date <= range.to,
  );
  const currencies = accountCurrencyMap(accounts);
  const currencyOf = (t: Transaction) => currencies.get(t.account_id) ?? currency;
  const lookup = await rates(
    counted
      .filter((t) => currencyOf(t) !== currency)
      .map((t) => ({ from: currencyOf(t), to: currency, date: t.date })),
  );
  const names = new Map(data.categories.map((c) => [c.id, c.name]));

  const byDay = new Map(
    eachDay(range.from, range.to).map((date) => [
      date,
      { spending: 0, income: 0, estimated: false, incomplete: false, categories: new Map<string | null, CategoryTotal>() },
    ]),
  );
  for (const t of counted) {
    const day = byDay.get(t.date)!;
    const whole = convertTransactionToReporting(t, currencyOf(t), currency, lookup);
    const kind = t.type === "income" ? "income" : "spending";
    day[kind] += whole.amount;
    day.estimated ||= whole.estimated;
    day.incomplete ||= whole.unavailable;
    for (const part of transactionCategoryAmountsInReporting(t, currencyOf(t), currency, lookup).parts) {
      const id = part.category_id && names.has(part.category_id) ? part.category_id : null;
      const total = day.categories.get(id) ?? { id, name: id ? names.get(id)! : null, spending: 0, income: 0 };
      total[kind] += part.amount;
      day.categories.set(id, total);
    }
  }
  return [...byDay].map(([date, day]) => ({
    date,
    spending: day.spending,
    income: day.income,
    categories: [...day.categories.values()].sort(
      (a, b) => b.spending - a.spending || b.income - a.income || (a.name ?? "").localeCompare(b.name ?? ""),
    ),
    estimated: day.estimated,
    incomplete: day.incomplete,
  }));
}

/**
 * Net worth at the end of each day, by the rules of the Net Worth page: off-budget accounts
 * only when included there, and a separately valued item in place of its linked account.
 */
export async function dailyNetWorth(
  data: ApiLedger,
  planning: ApiNetWorth,
  range: { from: string; to: string },
  today: string,
  currency: string,
  rates: ApiContext["rates"],
): Promise<Record<string, unknown>[]> {
  const days = eachDay(range.from, range.to);
  if (!days.length) return [];
  const replaced = new Set(planning.items.map((i) => i.linked_account_id).filter(Boolean));
  const included = new Set(planning.inclusions.filter((i) => i.include_in_net_worth).map((i) => i.account_id));
  const accounts = data.accounts.filter((a) => !replaced.has(a.id) && (!a.off_budget || included.has(a.id)));
  const items = planning.items.filter(countsInNetWorth);

  const foreign = [...new Set(accounts.map(accountCurrency))].filter((c) => c !== currency);
  const lookup = await rates(foreign.flatMap((from) => days.map((date) => ({ from, to: currency, date }))));

  // Start from the first day's balance and move it day by day, which is far less work than
  // adding up the whole history again for every day.
  const balances = new Map(accounts.map((a) => [a.id, accountBalanceAsOf(a, data.transactions, range.from)]));
  const moves = new Map<string, Transaction[]>();
  for (const t of data.transactions) {
    if (t.date <= range.from || t.date > range.to) continue;
    const list = moves.get(t.date);
    if (list) list.push(t);
    else moves.set(t.date, [t]);
  }
  const values = new Map<string, NetWorthSnapshot[]>();
  for (const s of [...planning.snapshots].sort(
    (a, b) => a.date.localeCompare(b.date) || (a.revision ?? 0) - (b.revision ?? 0),
  )) {
    const list = values.get(s.item_id);
    if (list) list.push(s);
    else values.set(s.item_id, [s]);
  }

  return days.map((date) => {
    for (const t of moves.get(date) ?? []) {
      for (const id of new Set([t.account_id, t.to_account_id])) {
        if (id && balances.has(id)) balances.set(id, balances.get(id)! + accountDelta(t, id));
      }
    }
    let assets = 0;
    let liabilities = 0;
    let estimated = false;
    let incomplete = false;
    for (const a of accounts) {
      const balance = balances.get(a.id)!;
      if (!balance) continue;
      const converted = convertAmountToReporting(balance, accountCurrency(a), currency, date, lookup);
      estimated ||= converted.estimated;
      incomplete ||= converted.unavailable;
      if (converted.amount >= 0) assets += converted.amount;
      else liabilities -= converted.amount;
    }
    for (const item of items) {
      const saved = values.get(item.id)?.filter((s) => s.date <= date).at(-1)?.value;
      // Without a saved value yet, the item counts from the day its value is for.
      const value = saved ?? (date >= today || item.as_of_date <= date ? item.current_value : 0);
      const whole = Math.max(0, Math.trunc(value || 0));
      if (item.kind === "asset") assets += whole;
      else liabilities += whole;
    }
    return { date, net_worth: assets - liabilities, assets, liabilities, estimated, incomplete };
  });
}

/** Safe to put in an address as it is. */
const encodeCursor = (row: { date: string; id: string }) =>
  btoa(`${row.date}|${row.id}`).replace(/=+$/, "").replaceAll("+", "-").replaceAll("/", "_");

function decodeCursor(cursor: string | null): { date: string; id: string } | null {
  if (cursor === null) return null;
  let text = "";
  try {
    text = atob(cursor.replaceAll("-", "+").replaceAll("_", "/"));
  } catch {
    // Falls through to the error below.
  }
  const [date = "", id = "", ...rest] = text.split("|");
  if (rest.length || !isIsoCalendarDate(date) || !UUID.test(id)) throw bad("That cursor isn't valid. Use next_cursor as it was given.");
  return { date, id };
}

function transactionBody(row: ApiTransactionRow, names: Map<string, string>): Record<string, unknown> {
  const parts = transactionCategoryAmounts({ ...row, notes: "" } as unknown as Transaction);
  return {
    id: row.id,
    date: row.date,
    type: row.type,
    amount: row.amount,
    currency: row.currency,
    payee: row.payee,
    account_id: row.account_id,
    to_account_id: row.to_account_id,
    ...(row.to_amount !== null ? { to_amount: row.to_amount, to_currency: row.to_currency } : {}),
    categories:
      row.type === "transfer"
        ? []
        : parts.map((p) => ({
            id: p.category_id && names.has(p.category_id) ? p.category_id : null,
            name: (p.category_id && names.get(p.category_id)) || null,
            amount: p.amount,
          })),
    household_amount: row.household_amount,
  };
}

/** Why the database didn't save a transaction. */
const WRITE_PROBLEMS: Record<string, [status: number, code: string, message: string]> = {
  no_account: [400, "bad_request", "account_id must be one of your own accounts. See /v1/accounts."],
  no_to_account: [400, "bad_request", "to_account_id must be one of your own accounts. See /v1/accounts."],
  no_category: [400, "bad_request", "category_id must be one of the categories in /v1/categories."],
  needs_to_amount: [400, "bad_request", "These accounts have different currencies, so send to_amount too: what arrives, in the receiving account's currency."],
  same_currency: [400, "bad_request", "to_amount is only for a transfer between accounts with different currencies."],
  transfer_category: [400, "bad_request", "A transfer doesn't have a category."],
  not_found: [404, "not_found", "There is no transaction with that id on your own accounts."],
  id_taken: [409, "id_taken", "That id is already in use. Choose a new random one."],
  deleted: [409, "deleted", "A transaction with that id was deleted, so it isn't added again."],
  split: [409, "change_in_app", "This transaction is split between categories. Change its amount or category in the app."],
  shared: [409, "change_in_app", "This expense is shared with a household. Change its amount in the app."],
  foreign: [409, "change_in_app", "This amount comes from another currency. Change it in the app."],
  refused: [409, "change_in_app", "This change can't be made through the API. Make it in the app."],
};

const ADD_FIELDS = ["id", "type", "date", "amount", "to_amount", "account_id", "to_account_id", "category_id", "payee", "notes"];
const EDIT_FIELDS = ["date", "amount", "to_amount", "category_id", "payee"];

async function readFields(request: ApiRequest, allowed: string[]): Promise<Record<string, unknown>> {
  const text = (await request.body?.()) ?? "";
  if (text.length > MAX_BODY_CHARS) throw bad("The request is too long. Send one transaction at a time.");
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw bad("Send one transaction as JSON.");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw bad("Send one transaction as a JSON object.");
  // A misspelled field would otherwise be lost without anyone noticing.
  const unknown = Object.keys(value).find((name) => !allowed.includes(name));
  if (unknown !== undefined) throw bad(`"${unknown.slice(0, 40)}" can't be set here. The fields are ${allowed.join(", ")}.`);
  return value as Record<string, unknown>;
}

function readAmount(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > MAX_AMOUNT)
    throw bad(`${field} must be a whole number above zero, in minor units: 12.50 is 1250.`);
  return value;
}

function readDay(value: unknown, today: string): string {
  if (typeof value !== "string" || !isIsoCalendarDate(value) || value < "1970-01-01" || value > today)
    throw bad("date must be a day like 2026-01-31, today or earlier.");
  return value;
}

function readId(value: unknown, field: string): string {
  if (typeof value !== "string" || !UUID.test(value)) throw bad(`${field} must be an id.`);
  return value.toLowerCase();
}

function readText(value: unknown, field: string, max: number): string {
  if (typeof value !== "string" || value.includes("\0") || value.trim().length > max)
    throw bad(`${field} must be text of up to ${max} characters.`);
  return value.trim();
}

function readNewTransaction(fields: Record<string, unknown>, today: string): NewApiTransaction {
  const { type } = fields;
  if (type !== "expense" && type !== "income" && type !== "transfer") throw bad("type must be expense, income or transfer.");
  const transfer = type === "transfer";
  if (!transfer && (fields.to_account_id != null || fields.to_amount != null))
    throw bad("Only a transfer has to_account_id and to_amount.");
  if (transfer && fields.category_id != null) throw bad("A transfer doesn't have a category.");
  const value: NewApiTransaction = {
    id: fields.id == null ? null : readId(fields.id, "id"),
    type,
    date: readDay(fields.date, today),
    amount: readAmount(fields.amount, "amount"),
    to_amount: fields.to_amount == null ? null : readAmount(fields.to_amount, "to_amount"),
    account_id: readId(fields.account_id, "account_id"),
    to_account_id: transfer ? readId(fields.to_account_id, "to_account_id") : null,
    category_id: fields.category_id == null ? null : readId(fields.category_id, "category_id"),
    payee: fields.payee == null ? "" : readText(fields.payee, "payee", 120),
    notes: fields.notes == null ? "" : readText(fields.notes, "notes", 500),
  };
  if (value.to_account_id === value.account_id) throw bad("A transfer needs two different accounts.");
  return value;
}

function readChanges(fields: Record<string, unknown>, today: string): ApiTransactionChanges {
  const changes: ApiTransactionChanges = {};
  if ("date" in fields) changes.date = readDay(fields.date, today);
  if ("amount" in fields) changes.amount = readAmount(fields.amount, "amount");
  if ("to_amount" in fields) changes.to_amount = readAmount(fields.to_amount, "to_amount");
  if ("payee" in fields) changes.payee = readText(fields.payee, "payee", 120);
  if ("category_id" in fields) changes.category_id = fields.category_id === null ? null : readId(fields.category_id, "category_id");
  if (!Object.keys(changes).length) throw bad(`Send at least one field to change: ${EDIT_FIELDS.join(", ")}.`);
  return changes;
}

async function answer(request: ApiRequest, ctx: ApiContext): Promise<ApiReply> {
  const { store, today } = ctx;
  const key = /^Bearer\s+(\S+)$/i.exec(request.authorization ?? "")?.[1];
  if (!key) throw new ApiError(401, "missing_key", "Send your API key in the Authorization header, as Bearer <key>.");
  if (!/^sfk_[0-9a-f]{48}$/.test(key)) throw new ApiError(401, "invalid_key", "This API key isn't valid.");
  const opened = await store.open(await ctx.hash(key));
  if (opened.status === "limited")
    throw new ApiError(429, "rate_limited", "Too many requests. A key can make 60 a minute.", { "Retry-After": "60" });
  if (opened.status === "expired") throw new ApiError(401, "expired_key", "This API key has ended. Make a new one in Settings.");
  if (opened.status !== "ok" || !opened.user_id) throw new ApiError(401, "invalid_key", "This API key isn't valid.");

  const userId = opened.user_id;
  const scopes = opened.scopes ?? [];
  const need = (scope: ApiScope) => {
    if (!scopes.includes(scope))
      throw new ApiError(403, "missing_permission", `This API key doesn't have the "${scope}" permission.`);
  };
  const access = API_ACCESS.find((level) => level === opened.access) ?? "read";
  const needAccess = (level: ApiAccess) => {
    need("transactions");
    if (API_ACCESS.indexOf(access) < API_ACCESS.indexOf(level))
      throw new ApiError(403, "missing_permission", `This API key can't ${level} transactions.`);
  };
  const { params } = request;
  const money = (code: string) => {
    const currency = normalizeCurrencyCode(code);
    return { currency, decimals: getCurrencyDecimals(currency) };
  };
  const own = async (range: { from: string; to: string } | null): Promise<ApiLedger> => {
    const data = await store.ledger(userId, null, range);
    if (!data) throw new Error("No ledger for the key's owner.");
    return withoutEmptyFields(data);
  };
  const written = async (result: ApiWriteResult): Promise<ApiReply> => {
    if (!result.transaction) throw new ApiError(...(WRITE_PROBLEMS[result.status] ?? WRITE_PROBLEMS.refused));
    const { categories } = await own({ from: today, to: today });
    return {
      status: result.status === "created" ? 201 : 200,
      body: { transaction: transactionBody(result.transaction, new Map(categories.map((c) => [c.id, c.name]))) },
    };
  };

  if (request.method === "POST") {
    needAccess("add");
    return written(await store.addTransaction(userId, readNewTransaction(await readFields(request, ADD_FIELDS), today)));
  }
  if (request.method === "PATCH") {
    needAccess("edit");
    const id = request.path.slice(ONE_TRANSACTION.length);
    if (!UUID.test(id)) throw new ApiError(...WRITE_PROBLEMS.not_found);
    return written(await store.editTransaction(userId, id.toLowerCase(), readChanges(await readFields(request, EDIT_FIELDS), today)));
  }
  return { status: 200, body: await read() };

  async function read(): Promise<Record<string, unknown>> {
    switch (request.path) {
      case "/v1/me": {
        const data = await own({ from: today, to: today });
        return {
          key: { name: opened.name ?? "", permissions: scopes, access, expires_at: opened.expires_at ?? null },
          ...money(data.currency),
          today,
          ...(scopes.includes("household") ? { households: await store.households(userId) } : {}),
        };
      }
      case "/v1/days": {
        const household = params.get("household");
        need(household === null ? "days" : "household");
        const range = readRange(params, today);
        if (household !== null && !UUID.test(household)) throw bad("household must be an id from /v1/me.");
        const shared = household === null ? null : await store.ledger(userId, household, range);
        if (household !== null && !shared) throw new ApiError(404, "not_found", "You aren't in a household with that id.");
        const data = shared ? withoutEmptyFields(shared) : await own(range);
        const currency = money(data.currency);
        return {
          ...currency,
          ...range,
          ...(household ? { household } : {}),
          days: await dailyTotals(data, range, currency.currency, userId, household, ctx.rates),
        };
      }
      case "/v1/net-worth": {
        need("net_worth");
        const range = readRange(params, today);
        const [data, planning] = await Promise.all([own(null), store.netWorth(userId)]);
        const currency = money(data.currency);
        return { ...currency, ...range, days: await dailyNetWorth(data, planning, range, today, currency.currency, ctx.rates) };
      }
      case "/v1/accounts": {
        // Programs that add transactions need the ids; the balances have their own permission.
        const balances = scopes.includes("accounts");
        if (!balances) need("transactions");
        const data = await own(balances ? null : { from: today, to: today });
        return {
          ...(balances ? { as_of: today } : {}),
          accounts: data.accounts.map((a) => ({
            id: a.id,
            name: a.name,
            type: a.type,
            ...money(a.currency ?? data.currency),
            ...(balances ? { balance: accountBalanceAsOf(a, data.transactions, today) } : {}),
            off_budget: a.off_budget === true,
            is_loan: a.is_loan === true,
          })),
        };
      }
      case "/v1/categories": {
        need("transactions");
        const data = await own({ from: today, to: today });
        return {
          // A household's own categories can't be used on a personal account through the API.
          categories: data.categories
            .filter((c) => !c.household_owned)
            .map((c) => ({ id: c.id, name: c.name }))
            .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
        };
      }
      case "/v1/transactions": {
        need("transactions");
        const range = readRange(params, today);
        const asked = params.get("limit");
        const limit = asked === null ? DEFAULT_PAGE : Number(asked);
        if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE) throw bad(`limit must be from 1 to ${MAX_PAGE}.`);
        const after = decodeCursor(params.get("cursor"));
        // One extra row says whether there is another page.
        const [rows, data] = await Promise.all([
          store.transactions(userId, range, after, limit + 1),
          own({ from: today, to: today }),
        ]);
        const page = rows.slice(0, limit);
        const names = new Map(data.categories.map((c) => [c.id, c.name]));
        return {
          ...range,
          transactions: page.map((row) => transactionBody(row, names)),
          next_cursor: rows.length > limit ? encodeCursor(page[page.length - 1]) : null,
        };
      }
      default:
        throw new ApiError(404, "not_found", "There is nothing at this address.");
    }
  }
}

const ONE_TRANSACTION = "/v1/transactions/";
const allowedMethods = (path: string): string[] =>
  path === "/v1/transactions" ? ["GET", "POST"] : path.startsWith(ONE_TRANSACTION) ? ["PATCH"] : ["GET"];

export interface ApiRequest {
  method: string;
  /** From the version on, like "/v1/days". */
  path: string;
  params: URLSearchParams;
  authorization: string | null;
  /** Only read once the key is known to be allowed to write. */
  body?: () => Promise<string>;
}

export async function handleApiRequest(request: ApiRequest, ctx: ApiContext): Promise<ApiReply> {
  const methods = allowedMethods(request.path);
  if (!methods.includes(request.method))
    return apiErrorReply(405, "method_not_allowed", `Use ${methods.join(" or ")} at this address.`, { Allow: methods.join(", ") });
  try {
    return await answer(request, ctx);
  } catch (e) {
    if (e instanceof ApiError) return apiErrorReply(e.status, e.code, e.message, e.headers);
    throw e;
  }
}
