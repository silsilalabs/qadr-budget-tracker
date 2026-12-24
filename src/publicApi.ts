// The read-only API behind people's own API keys (docs/api.md). The `api` Edge Function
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

export const MAX_RANGE_DAYS = 366;
export const DEFAULT_PAGE = 100;
export const MAX_PAGE = 500;

export interface OpenKey {
  status: "ok" | "unknown" | "expired" | "limited";
  user_id?: string;
  name?: string;
  scopes?: string[];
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

/** Every read takes the key owner's id; the database functions keep to that person. */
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

async function answer(request: ApiRequest, ctx: ApiContext): Promise<Record<string, unknown>> {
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

  switch (request.path) {
    case "/v1/me": {
      const data = await own({ from: today, to: today });
      return {
        key: { name: opened.name ?? "", permissions: scopes, expires_at: opened.expires_at ?? null },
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
      need("accounts");
      const data = await own(null);
      return {
        as_of: today,
        accounts: data.accounts.map((a) => ({
          id: a.id,
          name: a.name,
          type: a.type,
          ...money(a.currency ?? data.currency),
          balance: accountBalanceAsOf(a, data.transactions, today),
          off_budget: a.off_budget === true,
          is_loan: a.is_loan === true,
        })),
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

export interface ApiRequest {
  method: string;
  /** From the version on, like "/v1/days". */
  path: string;
  params: URLSearchParams;
  authorization: string | null;
}

export async function handleApiRequest(request: ApiRequest, ctx: ApiContext): Promise<ApiReply> {
  if (request.method !== "GET")
    return apiErrorReply(405, "method_not_allowed", "This API is read-only. Use GET.", { Allow: "GET" });
  try {
    return { status: 200, body: await answer(request, ctx) };
  } catch (e) {
    if (e instanceof ApiError) return apiErrorReply(e.status, e.code, e.message, e.headers);
    throw e;
  }
}
