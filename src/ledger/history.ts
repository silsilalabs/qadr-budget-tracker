/* Category suggestions from the user's own past transactions.

   If Noon has gone to Food the last ten times, the next Noon should go to Food too, whatever the base model
   thinks of Noon. The lookup is built in the browser (or the phone) from transactions that are already loaded,
   so nothing new is stored or sent anywhere, and it needs no learning consent. */
import type { Transaction } from "../domain.ts";

/** How many of the newest transactions per payee decide the category. */
const RECENT = 8;
/** Only this far back (by date) counts, so an old habit fades once it changes. */
const MAX_AGE_DAYS = 548;
/** Word prefixes shorter than this never match on their own ("THE", "AL"). */
const MIN_PREFIX_LENGTH = 4;

export interface HistoryEntry {
  category_id: string;
  /** Share of the recent transactions that used this category (0..1). */
  share: number;
  /** How many recent transactions the share is based on. */
  count: number;
  /** The payee as the user last wrote it. */
  payee: string;
}

export type HistoryLookup = Map<string, HistoryEntry>;

/**
 * Key for matching payees: letters in any script (so Arabic payees work too), upper case, single spaces.
 * Digits and punctuation go, because bank text adds card numbers, branch ids and "*" separators.
 */
export function historyKey(payee: string | null | undefined): string {
  return String(payee ?? "")
    .normalize("NFKC")
    .toUpperCase()
    .replace(/[^\p{L}& ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

function daysBetween(a: string, b: string): number {
  const ta = Date.parse(a.slice(0, 10));
  const tb = Date.parse(b.slice(0, 10));
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return 0;
  return Math.abs(ta - tb) / 86_400_000;
}

/**
 * Build the payee -> category lookup from past expenses. Transfers, income, uncategorised rows and split
 * transactions (no single category) are skipped, as are categories that no longer exist.
 */
export function buildHistoryLookup(
  transactions: ReadonlyArray<
    Pick<Transaction, "type" | "payee" | "category_id" | "date"> & {
      splits?: unknown[];
    }
  >,
  categoryIds: ReadonlySet<string>,
  today = new Date().toISOString().slice(0, 10),
): HistoryLookup {
  const groups = new Map<
    string,
    { category_id: string; date: string; payee: string }[]
  >();
  for (const t of transactions) {
    if (t.type !== "expense") continue;
    if (!t.category_id || !categoryIds.has(t.category_id)) continue;
    if (t.splits && t.splits.length) continue;
    if (daysBetween(t.date, today) > MAX_AGE_DAYS) continue;
    const key = historyKey(t.payee);
    if (!key) continue;
    const list = groups.get(key) ?? [];
    list.push({ category_id: t.category_id, date: t.date, payee: t.payee });
    groups.set(key, list);
  }
  const lookup: HistoryLookup = new Map();
  for (const [key, list] of groups) {
    list.sort((a, b) => b.date.localeCompare(a.date));
    const recent = list.slice(0, RECENT);
    const counts = new Map<string, number>();
    for (const r of recent)
      counts.set(r.category_id, (counts.get(r.category_id) ?? 0) + 1);
    // Ties go to the category used most recently.
    let best = recent[0].category_id;
    for (const [id, n] of counts)
      if (n > (counts.get(best) ?? 0)) best = id;
    const last = recent.find((r) => r.category_id === best)!;
    lookup.set(key, {
      category_id: best,
      share: (counts.get(best) ?? 0) / recent.length,
      count: recent.length,
      payee: last.payee.trim(),
    });
  }
  return lookup;
}

/**
 * Find the history entry for a merchant or payee. Bank text often adds words after the name ("NOON COM DUBAI"
 * for a payee saved as "Noon"), so after the exact text it tries shorter and shorter word prefixes.
 */
export function findInHistory(
  lookup: HistoryLookup | null | undefined,
  ...names: (string | null | undefined)[]
): HistoryEntry | null {
  if (!lookup || !lookup.size) return null;
  for (const name of names) {
    const key = historyKey(name);
    if (!key) continue;
    const exact = lookup.get(key);
    if (exact) return exact;
  }
  for (const name of names) {
    const words = historyKey(name).split(" ").filter(Boolean);
    for (let n = words.length - 1; n >= 1; n--) {
      const prefix = words.slice(0, n).join(" ");
      if (prefix.length < MIN_PREFIX_LENGTH) break;
      const hit = lookup.get(prefix);
      if (hit) return hit;
    }
  }
  return null;
}

/**
 * How sure a history match is: one past transaction is a hint (below the default review threshold of 0.6
 * only when the habit is mixed), three or more that agree are near certain.
 */
export function historyConfidence(entry: HistoryEntry): number {
  const weight = entry.count >= 3 ? 0.96 : entry.count === 2 ? 0.9 : 0.75;
  return entry.share * weight;
}

/** The lookup as plain rows, for contexts that cross to native code as JSON (Maps don't survive JSON). */
export type HistoryRow = [key: string, category_id: string, share: number, count: number, payee: string];

/** Most-used payees first, capped so the Android engine context stays well under its size limit. */
export function historyToRows(lookup: HistoryLookup, max = 3000): HistoryRow[] {
  return [...lookup]
    .sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([key, e]) => [key, e.category_id, Math.round(e.share * 1000) / 1000, e.count, e.payee]);
}

export function historyFromRows(rows: unknown): HistoryLookup {
  const lookup: HistoryLookup = new Map();
  if (!Array.isArray(rows)) return lookup;
  for (const r of rows) {
    if (!Array.isArray(r) || typeof r[0] !== "string" || typeof r[1] !== "string") continue;
    const share = Number(r[2]);
    const count = Number(r[3]);
    if (!(share > 0) || !(count > 0)) continue;
    lookup.set(r[0], {
      category_id: r[1],
      share: Math.min(1, share),
      count: Math.floor(count),
      payee: typeof r[4] === "string" ? r[4] : "",
    });
  }
  return lookup;
}

/**
 * Lookup straight from a loaded ledger, for screens that save without asking (captures, imports). Household
 * categories are left out: sharing an expense with a household automatically takes a rule you saved, while
 * history only suggests it in Quick Add and the editor.
 */
export function historyFromLedger(ledger: {
  transactions: ReadonlyArray<Pick<Transaction, "type" | "payee" | "category_id" | "date" | "splits">>;
  categories: ReadonlyArray<{ id: string; household_owned?: boolean }>;
}): HistoryLookup {
  return buildHistoryLookup(
    ledger.transactions,
    new Set(ledger.categories.filter((c) => !c.household_owned).map((c) => c.id)),
  );
}
