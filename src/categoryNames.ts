import type { Category } from "./domain.ts";
import { accountNameKey } from "./accountNames.ts";

type NamedCategory = Pick<Category, "id" | "name"> & {
  user_id?: string | null;
  household_owned?: boolean;
};

/**
 * Would saving this personal category clash with another of the viewer's own?
 * Mirrors the server rule (20261218001100): household-owned categories and
 * other people's are a separate scope, and an existing duplicate can still be
 * edited as long as its name doesn't move onto another one.
 */
export function hasCategoryNameConflict(
  categories: readonly NamedCategory[],
  name: string,
  options: { viewerId?: string; categoryId?: string } = {},
): boolean {
  const { viewerId, categoryId } = options;
  const key = accountNameKey(name);
  if (!key) return false;
  const current = categoryId ? categories.find((c) => c.id === categoryId) : undefined;
  if (current?.household_owned) return false;
  if (current && accountNameKey(current.name) === key) return false;
  // A category is checked against its owner's names: a household editor
  // renaming another member's shared category clashes only with that member's.
  const ownerId = current ? current.user_id ?? viewerId : viewerId;
  const mine = (c: NamedCategory) =>
    !c.household_owned && (!c.user_id || !ownerId || c.user_id === ownerId);
  return categories.some((c) => c.id !== categoryId && mine(c) && accountNameKey(c.name) === key);
}

/** "Food", then "Food (2)", "Food (3)"… — the first name not in `taken`. */
export function uniqueCategoryName(name: string, taken: ReadonlySet<string>): string {
  const base = name.trim();
  if (!taken.has(accountNameKey(base))) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base} (${n})`;
    if (!taken.has(accountNameKey(candidate))) return candidate;
  }
}
