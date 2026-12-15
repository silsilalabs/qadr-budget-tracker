// What moving personal categories into a household would take along, as
// returned by the qadr_preview_category_move RPC.

import { mainCurrency } from "./currency.ts";

export type CategoryMoveLinks = {
  id: string;
  name: string;
  moving_transactions: number;
  staying_transactions: number;
  staying_splits: number;
  budgets: number;
  recurring: number;
  rules: number;
  alerts: number;
  examples: number;
  staying_household_expenses: number;
  sharing: boolean;
  /** Something private still needs a personal category after the move. */
  keeps_copy: boolean;
  /** The destination already has a category of this name; the two join. */
  merge_into?: { id: string; name: string };
};

export type CategoryMoveTransaction = {
  id: string;
  date: string;
  payee: string;
  amount: number;
  type: string;
  currency: string;
  account_name: string;
  category_id: string;
  category_name: string;
};

export type CategoryMovePreview = {
  categories: CategoryMoveLinks[];
  moving_transactions: number;
  staying_transactions: number;
  /** The newest moving transactions, at most 500. */
  transactions: CategoryMoveTransaction[];
};

const count = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
};

export function normalizeCategoryMovePreview(raw: unknown): CategoryMovePreview {
  const data = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const categories = Array.isArray(data.categories) ? data.categories : [];
  const transactions = Array.isArray(data.transactions) ? data.transactions : [];
  return {
    categories: categories.map((row) => {
      const c = (row ?? {}) as Record<string, unknown>;
      const merge = (c.merge_into ?? null) as Record<string, unknown> | null;
      const links = {
        id: String(c.id ?? ""),
        name: String(c.name ?? ""),
        moving_transactions: count(c.moving_transactions),
        staying_transactions: count(c.staying_transactions),
        staying_splits: count(c.staying_splits),
        budgets: count(c.budgets),
        recurring: count(c.recurring),
        rules: count(c.rules),
        alerts: count(c.alerts),
        examples: count(c.examples),
        staying_household_expenses: count(c.staying_household_expenses),
        sharing: c.sharing === true,
      };
      return {
        ...links,
        // Servers before the keeps_copy field kept a copy for any link.
        keeps_copy: typeof c.keeps_copy === "boolean"
          ? c.keeps_copy
          : links.sharing || stayingLinkCount({ ...links, keeps_copy: false }) > 0,
        ...(merge && typeof merge === "object" && merge.id
          ? { merge_into: { id: String(merge.id), name: String(merge.name ?? "") } }
          : {}),
      };
    }),
    moving_transactions: count(data.moving_transactions),
    staying_transactions: count(data.staying_transactions),
    transactions: transactions.map((row) => {
      const t = (row ?? {}) as Record<string, unknown>;
      return {
        id: String(t.id ?? ""),
        date: String(t.date ?? "").slice(0, 10),
        payee: String(t.payee ?? ""),
        amount: Number(t.amount) || 0,
        type: String(t.type ?? "expense"),
        currency: String(t.currency ?? mainCurrency()),
        account_name: String(t.account_name ?? ""),
        category_id: String(t.category_id ?? ""),
        category_name: String(t.category_name ?? ""),
      };
    }),
  };
}

/** Records that keep pointing at a personal copy of a category. */
export function stayingLinkCount(c: CategoryMoveLinks): number {
  return c.staying_transactions + c.staying_splits + c.budgets + c.recurring +
    c.rules + c.alerts + c.examples + c.staying_household_expenses;
}

/** Categories that keep a personal side because something private uses them. */
export function categoriesWithCopies(preview: CategoryMovePreview): CategoryMoveLinks[] {
  return preview.categories.filter((c) => c.keeps_copy);
}

/** Categories that join a same-named category in the destination. */
export function mergingCategories(preview: CategoryMovePreview): CategoryMoveLinks[] {
  return preview.categories.filter((c) => c.merge_into);
}

export type ClearedPart = "recurring items" | "rules" | "message suggestions" | "learning examples";

/**
 * Links a household category can't hold. Without a personal side to stay on,
 * they lose their category.
 */
export function clearedSummary(preview: CategoryMovePreview): Array<{ part: ClearedPart; count: number }> {
  const gone = preview.categories.filter((c) => !c.keeps_copy);
  const sum = (pick: (c: CategoryMoveLinks) => number) =>
    gone.reduce((total, c) => total + pick(c), 0);
  const parts: Array<{ part: ClearedPart; count: number }> = [
    { part: "recurring items", count: sum((c) => c.recurring) },
    { part: "rules", count: sum((c) => c.rules) },
    { part: "message suggestions", count: sum((c) => c.alerts) },
    { part: "learning examples", count: sum((c) => c.examples) },
  ];
  return parts.filter((p) => p.count > 0);
}

/** True when the move needs the person to confirm what goes along. */
export function moveNeedsConfirmation(preview: CategoryMovePreview): boolean {
  return preview.moving_transactions > 0 || categoriesWithCopies(preview).length > 0 ||
    mergingCategories(preview).length > 0 || clearedSummary(preview).length > 0;
}

export type StayingPart =
  | "transactions"
  | "split lines"
  | "budgets"
  | "recurring items"
  | "rules"
  | "message suggestions"
  | "learning examples"
  | "shared expenses in other households"
  | "sharing setting";

/** What stays on the personal side, in a fixed order, zeros left out. */
export function stayingSummary(preview: CategoryMovePreview): Array<{ part: StayingPart; count: number }> {
  const kept = categoriesWithCopies(preview);
  const sum = (pick: (c: CategoryMoveLinks) => number) =>
    kept.reduce((total, c) => total + pick(c), 0);
  const parts: Array<{ part: StayingPart; count: number }> = [
    { part: "transactions", count: sum((c) => c.staying_transactions) },
    { part: "split lines", count: sum((c) => c.staying_splits) },
    { part: "budgets", count: sum((c) => c.budgets) },
    { part: "recurring items", count: sum((c) => c.recurring) },
    { part: "rules", count: sum((c) => c.rules) },
    { part: "message suggestions", count: sum((c) => c.alerts) },
    { part: "learning examples", count: sum((c) => c.examples) },
    { part: "shared expenses in other households", count: sum((c) => c.staying_household_expenses) },
    { part: "sharing setting", count: sum((c) => (c.sharing ? 1 : 0)) },
  ];
  return parts.filter((p) => p.count > 0);
}
