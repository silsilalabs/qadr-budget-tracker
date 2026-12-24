import type { Category } from "./domain.ts";

export type CategorySortKey = "name" | "description" | "count" | "custom";
export interface CategorySort {
  key: CategorySortKey;
  dir: "asc" | "desc";
}

export const DEFAULT_CATEGORY_SORT: CategorySort = { key: "name", dir: "asc" };
const STORAGE_KEY = "qadr-category-sort";
const KEYS: readonly CategorySortKey[] = ["name", "description", "count", "custom"];

export function loadCategorySort(): CategorySort {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (parsed && typeof parsed === "object") {
      const { key, dir } = parsed as Record<string, unknown>;
      if (KEYS.includes(key as CategorySortKey) && (dir === "asc" || dir === "desc"))
        return { key: key as CategorySortKey, dir };
    }
  } catch {
    // Storage can be blocked; the default order still works.
  }
  return DEFAULT_CATEGORY_SORT;
}

export function saveCategorySort(sort: CategorySort) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sort));
  } catch {
    // Not saved; the choice still holds for this visit.
  }
}

/** What a click on a column heading does: a new column starts ascending, the same column flips. */
export function nextCategorySort(current: CategorySort, key: Exclude<CategorySortKey, "custom">): CategorySort {
  if (current.key !== key) return { key, dir: key === "count" ? "desc" : "asc" };
  return { key, dir: current.dir === "asc" ? "desc" : "asc" };
}

/**
 * Sorts a copy of the list. "custom" keeps the saved drag order. Names compare
 * with the reader's locale and numbers in order ("Item 2" before "Item 10");
 * empty descriptions go last either way, and ties fall back to the name.
 */
export function sortCategories(
  list: readonly Category[],
  sort: CategorySort,
  counts: ReadonlyMap<string, number>,
  locale?: string,
): Category[] {
  if (sort.key === "custom") return [...list];
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: "base" });
  const sign = sort.dir === "asc" ? 1 : -1;
  const byName = (a: Category, b: Category) =>
    collator.compare(a.name.trim(), b.name.trim()) || a.id.localeCompare(b.id);
  return [...list].sort((a, b) => {
    if (sort.key === "description") {
      const da = (a.description ?? "").trim();
      const db = (b.description ?? "").trim();
      if (!da !== !db) return da ? -1 : 1;
      return sign * collator.compare(da, db) || byName(a, b);
    }
    if (sort.key === "count") {
      const diff = (counts.get(a.id) ?? 0) - (counts.get(b.id) ?? 0);
      return sign * diff || byName(a, b);
    }
    return sign * byName(a, b);
  });
}
