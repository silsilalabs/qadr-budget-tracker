import { mainCurrency } from "./currency.ts";
import type {
  HouseholdExpense,
  HouseholdExpenseShare,
  HouseholdSettlement,
} from "./domain.ts";

const text = (v: unknown) => (typeof v === "string" ? v : "");
const textOrNull = (v: unknown) => (typeof v === "string" && v ? v : null);
const int = (v: unknown) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? n : 0;
};

export function normalizeHouseholdExpense(
  raw: HouseholdExpense,
): HouseholdExpense {
  return {
    id: String(raw.id),
    household_id: String(raw.household_id),
    paid_by: textOrNull(raw.paid_by),
    transaction_id: textOrNull(raw.transaction_id),
    date: text(raw.date).slice(0, 10),
    payee: text(raw.payee),
    amount: int(raw.amount),
    currency: text(raw.currency) || mainCurrency(),
    category_id: textOrNull(raw.category_id),
    note: text(raw.note),
    paid_from_account_id: textOrNull(raw.paid_from_account_id),
    paid_from_label: textOrNull(raw.paid_from_label),
    status: raw.status === "void" ? "void" : "open",
  };
}

export function normalizeHouseholdSettlement(
  raw: HouseholdSettlement,
): HouseholdSettlement {
  return {
    id: String(raw.id),
    household_id: String(raw.household_id),
    created_by: textOrNull(raw.created_by),
    from_user: textOrNull(raw.from_user),
    to_user: textOrNull(raw.to_user),
    for_account_id: textOrNull(raw.for_account_id),
    amount: int(raw.amount),
    currency: text(raw.currency) || mainCurrency(),
    date: text(raw.date).slice(0, 10),
    transaction_id: textOrNull(raw.transaction_id),
    note: text(raw.note),
    linked_transfer: raw.linked_transfer === true,
  };
}

/** A row of qadr_household_expense_shares. */
export interface HouseholdExpenseShareRow {
  expense_id: string;
  user_id: string | null;
  amount: number;
}

/**
 * Puts each expense's saved parts on it. Expenses without rows keep no
 * `shares`, so the split falls back to today's members for them.
 */
export function attachShares(
  expenses: readonly HouseholdExpense[],
  rows: readonly HouseholdExpenseShareRow[],
): HouseholdExpense[] {
  const byExpense = new Map<string, HouseholdExpenseShare[]>();
  for (const r of rows) {
    const amount = int(r.amount);
    if (amount <= 0) continue;
    const id = String(r.expense_id);
    const list = byExpense.get(id) ?? [];
    list.push({ user_id: textOrNull(r.user_id), amount });
    byExpense.set(id, list);
  }
  return expenses.map((e) => {
    const shares = byExpense.get(e.id);
    return shares ? { ...e, shares } : e;
  });
}

/** Part of what the household owes a member, by the account that paid. */
export interface AccountPart {
  /** null: accounts whose name isn't shared ("Personal account"). */
  accountId: string | null;
  label: string | null;
  amount: number;
}

/** Reimburse mode: what the household owes one member in one currency. */
export interface ReimburseBalance {
  userId: string;
  currency: string;
  /** Positive: the household owes them. Negative: they were paid back too much. */
  amount: number;
  /** How the amount splits by paying account (only when it is positive). */
  byAccount: AccountPart[];
}

const byDate = <T extends { date: string; id: string }>(a: T, b: T) =>
  a.date.localeCompare(b.date) || a.id.localeCompare(b.id);

/**
 * Reimburse mode: each member is owed the shared expenses they paid, minus
 * what the household has paid them back. A settle-up for one account comes
 * off that account's part; any other settle-up pays off the oldest parts first.
 */
export function reimburseBalances(
  householdId: string,
  expenses: readonly HouseholdExpense[],
  settlements: readonly HouseholdSettlement[],
): ReimburseBalance[] {
  const groups = new Map<
    string,
    {
      userId: string;
      currency: string;
      open: HouseholdExpense[];
      paid: HouseholdSettlement[];
    }
  >();
  const group = (userId: string, currency: string) => {
    const key = `${userId}|${currency}`;
    let g = groups.get(key);
    if (!g) {
      g = { userId, currency, open: [], paid: [] };
      groups.set(key, g);
    }
    return g;
  };
  for (const e of expenses) {
    if (e.household_id !== householdId || e.status !== "open" || !e.paid_by)
      continue;
    group(e.paid_by, e.currency).open.push(e);
  }
  for (const s of settlements) {
    if (s.household_id !== householdId || s.from_user || !s.to_user) continue;
    group(s.to_user, s.currency).paid.push(s);
  }
  const out: ReimburseBalance[] = [];
  for (const g of groups.values()) {
    const buckets = new Map<string, AccountPart & { first: string }>();
    for (const e of [...g.open].sort(byDate)) {
      const key = e.paid_from_account_id ?? "";
      const b = buckets.get(key);
      if (b) {
        b.amount += e.amount;
        if (e.paid_from_label) b.label = e.paid_from_label;
      } else {
        buckets.set(key, {
          accountId: e.paid_from_account_id,
          label: e.paid_from_account_id ? e.paid_from_label : null,
          amount: e.amount,
          first: e.date,
        });
      }
    }
    let pool = 0;
    for (const s of g.paid) {
      const b = s.for_account_id ? buckets.get(s.for_account_id) : undefined;
      if (b) {
        const used = Math.min(b.amount, s.amount);
        b.amount -= used;
        pool += s.amount - used;
      } else {
        pool += s.amount;
      }
    }
    const ordered = [...buckets.values()].sort((a, b) =>
      a.first.localeCompare(b.first),
    );
    for (const b of ordered) {
      const used = Math.min(b.amount, pool);
      b.amount -= used;
      pool -= used;
    }
    const remaining = ordered.reduce((sum, b) => sum + b.amount, 0);
    const amount = remaining - pool;
    out.push({
      userId: g.userId,
      currency: g.currency,
      amount,
      byAccount:
        amount > 0
          ? ordered
              .filter((b) => b.amount > 0)
              .map(({ accountId, label, amount: a }) => ({
                accountId,
                label,
                amount: a,
              }))
          : [],
    });
  }
  return out.filter((b) => b.amount !== 0).sort((a, b) => b.amount - a.amount);
}

/** Split mode: one member owes another. */
export interface Debt {
  from: string;
  to: string;
  currency: string;
  amount: number;
}

/**
 * Split mode: each shared expense is split between the people it was split
 * between when it was shared (its `shares`); settle-ups move money between
 * two members. Returns the fewest payments that clear the balances.
 *
 * Former members stay in the balances once any expense carries its parts,
 * so leaving doesn't wipe out what someone owes or is owed. Expenses without
 * parts (a server without per-expense shares) fall back to the old rule:
 * split between `memberIds` by `weights` (equal when none are set), and only
 * members count.
 */
export function splitDebts(
  householdId: string,
  memberIds: readonly string[],
  expenses: readonly HouseholdExpense[],
  settlements: readonly HouseholdSettlement[],
  weights: Record<string, number> = {},
): Debt[] {
  const mine = expenses.filter(
    (e) => e.household_id === householdId && e.status === "open" && !!e.paid_by,
  );
  const snapshots = mine.some((e) => !!e.shares?.length);
  if (!memberIds.length && !snapshots) return [];
  const custom = memberIds.some((id) => Number(weights[id]) > 0);
  const w = (id: string) => {
    if (!custom) return 1;
    const v = Number(weights[id]);
    return Number.isFinite(v) && v > 0 ? v : 0;
  };
  const total = memberIds.reduce((sum, id) => sum + w(id), 0);
  const nets = new Map<string, Map<string, number>>();
  const add = (currency: string, user: string | null, delta: number) => {
    if (!user) return;
    let m = nets.get(currency);
    if (!m) {
      m = new Map(memberIds.map((id) => [id, 0]));
      nets.set(currency, m);
    }
    if (snapshots || m.has(user)) m.set(user, (m.get(user) ?? 0) + delta);
  };
  for (const e of mine) {
    if (e.shares?.length) {
      add(e.currency, e.paid_by, e.amount);
      for (const part of e.shares) add(e.currency, part.user_id, -part.amount);
      continue;
    }
    if (!memberIds.includes(e.paid_by!) || !total) continue;
    add(e.currency, e.paid_by, e.amount);
    for (const id of memberIds)
      add(e.currency, id, (-e.amount * w(id)) / total);
  }
  for (const s of settlements) {
    if (s.household_id !== householdId || !s.from_user || !s.to_user) continue;
    add(s.currency, s.from_user, s.amount);
    add(s.currency, s.to_user, -s.amount);
  }
  const debts: Debt[] = [];
  for (const [currency, m] of nets) {
    const creditors = [...m]
      .filter(([, v]) => v >= 0.5)
      .sort((a, b) => b[1] - a[1]);
    const debtors = [...m]
      .filter(([, v]) => v <= -0.5)
      .sort((a, b) => a[1] - b[1]);
    let i = 0;
    let j = 0;
    while (i < debtors.length && j < creditors.length) {
      const pay = Math.min(-debtors[i][1], creditors[j][1]);
      const amount = Math.round(pay);
      if (amount > 0) {
        debts.push({
          from: debtors[i][0],
          to: creditors[j][0],
          currency,
          amount,
        });
      }
      debtors[i][1] += pay;
      creditors[j][1] -= pay;
      if (debtors[i][1] > -0.5) i++;
      if (creditors[j][1] < 0.5) j++;
    }
  }
  return debts;
}

/** The household's open shared expenses, newest first. */
export function openExpenses(
  householdId: string,
  expenses: readonly HouseholdExpense[],
): HouseholdExpense[] {
  return expenses
    .filter((e) => e.household_id === householdId && e.status === "open")
    .sort((a, b) => byDate(b, a));
}

/** How much of an expense is shared: all of it, half, or a typed amount. */
export type SharePart = "all" | "half" | "custom";

export function initialSharePart(
  tx?: {
    amount: number;
    share_household_id?: string | null;
    share_amount?: number | null;
  } | null,
): SharePart {
  if (
    !tx?.share_household_id ||
    !tx.share_amount ||
    tx.share_amount === tx.amount
  ) {
    return "all";
  }
  return tx.share_amount === Math.round(tx.amount / 2) ? "half" : "custom";
}

/** A category's automatic share for an account, if it has one. */
export function categoryShareFor(
  category:
    | {
        share_mode?: string;
        share_household_id?: string | null;
        share_percent?: number;
        share_account_ids?: string[];
      }
    | undefined,
  accountId: string,
): { householdId: string; percent: number } | null {
  if (
    !category ||
    category.share_mode !== "always" ||
    !category.share_household_id
  ) {
    return null;
  }
  const only = category.share_account_ids ?? [];
  if (only.length && !only.includes(accountId)) return null;
  const pct = Math.trunc(Number(category.share_percent));
  return {
    householdId: category.share_household_id,
    percent: pct >= 1 && pct <= 100 ? pct : 100,
  };
}

/**
 * The share fields to save on a transaction. Nothing is sent for an
 * unshared expense that never was shared, so saving keeps working on a
 * server without shared expenses.
 */
export function shareFields(
  householdId: string,
  part: SharePart,
  amount: number,
  customAmount: () => number,
  wasShared: boolean,
  /** "Just me" on an expense its category would share: tell the server not to. */
  optOut = false,
  wasOptOut = false,
): {
  share_household_id?: string | null;
  share_amount?: number | null;
  share_opt_out?: boolean;
} {
  if (!householdId) {
    return {
      ...(wasShared ? { share_household_id: null, share_amount: null } : {}),
      ...(optOut || wasOptOut ? { share_opt_out: optOut } : {}),
    };
  }
  const share =
    part === "all"
      ? amount
      : part === "half"
        ? Math.round(amount / 2)
        : customAmount();
  if (!Number.isFinite(share) || share <= 0) {
    throw new Error("Enter the shared amount.");
  }
  if (share > amount) {
    throw new Error("The shared part can't be more than the expense.");
  }
  return {
    share_household_id: householdId,
    share_amount: share,
    ...(wasOptOut ? { share_opt_out: false } : {}),
  };
}

/** One person in the server's balance answer (qadr_household_balances). */
export interface HouseholdBalancePerson {
  userId: string;
  /** false: no longer a member, but still owed or owing. */
  active: boolean;
  /** In the household currency, minor units. Positive: owed to them. */
  total: number;
  /** Currencies with no stored exchange rate, left out of `total`. */
  missing: string[];
  /** Per currency, minor units of each. */
  byCurrency: Record<string, number>;
}

/** The server's balances for one household, in its currency. */
export interface HouseholdBalances {
  householdId: string;
  currency: string;
  mode: "reimburse" | "split";
  people: HouseholdBalancePerson[];
  /** Split mode: the fewest payments, in `currency`, that settle everyone. */
  debts: Debt[];
}

const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export function normalizeHouseholdBalances(raw: unknown): HouseholdBalances {
  const r = record(raw);
  const currency = text(r.currency) || mainCurrency();
  return {
    householdId: text(r.household_id),
    currency,
    mode: r.mode === "split" ? "split" : "reimburse",
    people: list(r.people)
      .map(record)
      .filter((p) => text(p.user_id))
      .map((p) => ({
        userId: text(p.user_id),
        active: p.active !== false,
        total: int(p.total),
        missing: list(p.missing).map(text).filter(Boolean),
        byCurrency: Object.fromEntries(
          Object.entries(record(p.by_currency)).map(([k, v]) => [k, int(v)]),
        ),
      })),
    debts: list(r.debts)
      .map(record)
      .filter((d) => text(d.from) && text(d.to) && int(d.amount) > 0)
      .map((d) => ({
        from: text(d.from),
        to: text(d.to),
        currency: text(d.currency) || currency,
        amount: int(d.amount),
      })),
  };
}

/**
 * Whether the converted totals add anything to the per-currency balances:
 * only when more than one currency is involved or a rate is missing.
 */
export function needsConvertedTotal(b: HouseholdBalances | null): boolean {
  if (!b) return false;
  const currencies = new Set<string>();
  for (const p of b.people) {
    for (const c of Object.keys(p.byCurrency)) currencies.add(c);
    if (p.missing.length) return true;
  }
  return currencies.size > 1 || (currencies.size === 1 && !currencies.has(b.currency));
}

/** One person's row in the "who shares this expense" editor. */
export interface ShareChoice {
  userId: string;
  included: boolean;
  /** Fixed part in minor units, used when splitting by exact amounts. */
  amount: number | null;
}

export type SharesRequest =
  | { ok: true; shares: { people: string[] } | { amounts: Record<string, number> } }
  | { ok: false; reason: "nobody" | "amount" | "sum"; sum?: number };

/**
 * Turns the editor's rows into what the server takes, or says why it can't
 * be saved: nobody chosen, a missing or negative amount, or exact amounts
 * that don't add up to the expense.
 */
export function sharesRequest(
  total: number,
  choices: readonly ShareChoice[],
  exact: boolean,
): SharesRequest {
  const chosen = choices.filter((c) => c.included);
  if (!chosen.length) return { ok: false, reason: "nobody" };
  if (!exact) {
    return { ok: true, shares: { people: [...new Set(chosen.map((c) => c.userId))] } };
  }
  const amounts: Record<string, number> = {};
  let sum = 0;
  for (const c of chosen) {
    const a = c.amount;
    if (a === null || !Number.isInteger(a) || a < 0) return { ok: false, reason: "amount" };
    amounts[c.userId] = (amounts[c.userId] ?? 0) + a;
    sum += a;
  }
  if (sum !== total) return { ok: false, reason: "sum", sum };
  if (!Object.values(amounts).some((a) => a > 0)) return { ok: false, reason: "nobody" };
  return { ok: true, shares: { amounts } };
}

/**
 * True when an expense's saved parts are not the plain even split between
 * the household's current members, so the list should say who shares it.
 */
export function hasCustomShares(
  expense: HouseholdExpense,
  memberIds: readonly string[],
): boolean {
  const parts = expense.shares ?? [];
  if (!parts.length) return false;
  const people = new Set(parts.map((p) => p.user_id ?? ""));
  if (people.size !== new Set(memberIds).size || memberIds.some((id) => !people.has(id))) {
    return true;
  }
  const amounts = parts.map((p) => p.amount);
  return Math.max(...amounts) - Math.min(...amounts) > 1;
}
