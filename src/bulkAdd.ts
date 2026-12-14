import { budgetsOverlap } from "./budgets.ts";
import { parseCurrencyMinor } from "./currency.ts";
import type { Budget, Category, Ledger } from "./domain.ts";
import { searchEmojis } from "./emojiData.ts";
import {
  normalizeCategoryName,
  RECOMMENDED_CATEGORY_PALETTE,
} from "./recommendedCategories.ts";

/**
 * Bulk add: type one category (or budget) per line and Qadr fills in a
 * colour and an emoji for each. Budgets take an amount at the end of the
 * line ("Groceries 1500"); a line without one uses the default amount.
 */
export type BulkAddKind = "categories" | "budgets";

export const MAX_BULK_LINES = 200;
const MAX_NAME = 80;

const LEADING_EMOJI =
  /^((?:\p{Extended_Pictographic}|\p{Regional_Indicator})(?:️|‍(?:\p{Extended_Pictographic})|\p{Emoji_Modifier}|\p{Regional_Indicator})*)\s*/u;
const BULLET = /^(?:[-*•·–—]+|\d{1,3}[.)])\s+/;
const TRAILING_AMOUNT = /^(.*?)(?:\s*[:=,;|\t]\s*|\s+[-–]\s+|\s+)(\d[\d,]*(?:\.\d+)?)\s*$/;

export interface ParsedLine {
  line: number;
  name: string;
  emoji?: string;
  amountText?: string;
}

/** Splits the text into lines, dropping bullets, blank lines and # comments. */
export function parseBulkLines(text: string, withAmounts: boolean): ParsedLine[] {
  const out: ParsedLine[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    let rest = raw.trim();
    if (!rest || rest.startsWith("#")) return;
    rest = rest.replace(BULLET, "");
    let emoji: string | undefined;
    const m = LEADING_EMOJI.exec(rest);
    if (m) {
      emoji = m[1];
      rest = rest.slice(m[0].length);
    }
    let amountText: string | undefined;
    if (withAmounts) {
      const a = TRAILING_AMOUNT.exec(rest);
      if (a && a[1].trim()) {
        rest = a[1];
        amountText = a[2];
      }
    }
    const name = rest.replace(/\s+/g, " ").trim().slice(0, MAX_NAME);
    if (!name && !emoji) return;
    out.push({ line: i + 1, name, emoji, amountText });
  });
  return out;
}

/** An emoji that fits the name, if the emoji list knows one. */
export function guessEmoji(name: string): string | undefined {
  const lower = name.toLowerCase();
  const tries = [lower];
  const words = lower
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 2)
    .sort((a, b) => b.length - a.length);
  for (const w of words) {
    tries.push(w);
    if (w.endsWith("ies")) tries.push(w.slice(0, -3) + "y");
    if (w.endsWith("es")) tries.push(w.slice(0, -2));
    if (w.endsWith("s")) tries.push(w.slice(0, -1));
  }
  for (const q of tries) {
    const hit = searchEmojis(q, 1)[0];
    if (hit) return hit;
  }
  return undefined;
}

/** The colour for the nth new category, carrying on from the existing ones. */
export function bulkColor(existingCount: number, index: number): string {
  const palette = RECOMMENDED_CATEGORY_PALETTE;
  return palette[(existingCount + index) % palette.length];
}

export type BulkRowStatus = "new" | "exists" | "repeat" | "invalid" | "clash";

export interface BulkRow {
  line: number;
  name: string;
  emoji?: string;
  color: string;
  status: BulkRowStatus;
  /** For budgets: the amount in minor units. */
  amount?: number;
  /** For budgets on an existing category. */
  category_id?: string;
  /** For budgets: whether a new category is made for it. */
  createsCategory?: boolean;
  note?: string;
}

export interface BulkAddPlan {
  categories: Omit<Category, "id">[];
  budgets: {
    /** An existing category, or empty when the category is new in this plan. */
    category_id: string;
    /** normalizeCategoryName() of the category name. */
    categoryKey: string;
    amount: number;
    start_month: string;
    end_month: string | null;
  }[];
}

export function planBulkCategories(
  text: string,
  ledger: Pick<Ledger, "categories">,
): { rows: BulkRow[]; plan: BulkAddPlan } {
  const existing = new Map(
    ledger.categories.map((c) => [normalizeCategoryName(c.name), c]),
  );
  const seen = new Set<string>();
  const rows: BulkRow[] = [];
  const categories: Omit<Category, "id">[] = [];
  for (const p of parseBulkLines(text, false).slice(0, MAX_BULK_LINES)) {
    const key = normalizeCategoryName(p.name);
    const color = bulkColor(ledger.categories.length, categories.length);
    const emoji = p.emoji ?? guessEmoji(p.name);
    if (!key) {
      rows.push({ line: p.line, name: p.name, emoji, color, status: "invalid", note: "No name" });
      continue;
    }
    const had = existing.get(key);
    if (had) {
      rows.push({
        line: p.line,
        name: had.name,
        emoji: had.emoji,
        color: had.color,
        status: "exists",
        note: "Already a category",
      });
      continue;
    }
    if (seen.has(key)) {
      rows.push({ line: p.line, name: p.name, emoji, color, status: "repeat", note: "Listed twice" });
      continue;
    }
    seen.add(key);
    rows.push({ line: p.line, name: p.name, emoji, color, status: "new" });
    categories.push({
      name: p.name,
      description: "",
      color,
      ...(emoji ? { emoji } : {}),
    });
  }
  return { rows, plan: { categories, budgets: [] } };
}

export function planBulkBudgets(
  text: string,
  ledger: Pick<Ledger, "categories" | "budgets">,
  options: {
    currency: string;
    defaultAmountText: string;
    startMonth: string;
    endMonth: string | null;
    createMissing: boolean;
  },
): { rows: BulkRow[]; plan: BulkAddPlan } {
  const existing = new Map(
    ledger.categories.map((c) => [normalizeCategoryName(c.name), c]),
  );
  const seen = new Set<string>();
  const rows: BulkRow[] = [];
  const plan: BulkAddPlan = { categories: [], budgets: [] };
  const parseAmount = (t: string | undefined) => {
    if (!t?.trim()) return undefined;
    try {
      const v = parseCurrencyMinor(t, options.currency, { allowUnknownCode: true });
      return v >= 0 ? v : undefined;
    } catch {
      return undefined;
    }
  };
  const fallback = parseAmount(options.defaultAmountText);
  const period = { start_month: options.startMonth, end_month: options.endMonth };
  for (const p of parseBulkLines(text, true).slice(0, MAX_BULK_LINES)) {
    const key = normalizeCategoryName(p.name);
    const cat = existing.get(key);
    const color = cat?.color ?? bulkColor(ledger.categories.length, plan.categories.length);
    const emoji = cat?.emoji ?? p.emoji ?? guessEmoji(p.name);
    const base = { line: p.line, name: cat?.name ?? p.name, emoji, color };
    const amount = p.amountText ? parseAmount(p.amountText) : fallback;
    if (!key) {
      rows.push({ ...base, status: "invalid", note: "No name" });
      continue;
    }
    if (amount === undefined) {
      rows.push({
        ...base,
        status: "invalid",
        note: p.amountText ? "Amount not understood" : "No amount (add one or set a default)",
      });
      continue;
    }
    if (seen.has(key)) {
      rows.push({ ...base, amount, status: "repeat", note: "Listed twice" });
      continue;
    }
    if (cat) {
      const clash = (ledger.budgets ?? []).find(
        (b: Budget) => b.category_id === cat.id && budgetsOverlap(b, period),
      );
      if (clash) {
        rows.push({ ...base, amount, category_id: cat.id, status: "clash", note: "Already has a budget then" });
        continue;
      }
      seen.add(key);
      rows.push({ ...base, amount, category_id: cat.id, status: "new" });
      plan.budgets.push({ category_id: cat.id, categoryKey: key, amount, ...period });
      continue;
    }
    if (!options.createMissing) {
      rows.push({ ...base, amount, status: "invalid", note: "No category with this name" });
      continue;
    }
    seen.add(key);
    rows.push({ ...base, amount, status: "new", createsCategory: true });
    plan.categories.push({
      name: p.name,
      description: "",
      color,
      ...(emoji ? { emoji } : {}),
    });
    plan.budgets.push({ category_id: "", categoryKey: key, amount, ...period });
  }
  return { rows, plan };
}
