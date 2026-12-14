import type { Category } from "./domain.ts";
import type { CategoryPickerGroup } from "./householdWorkspaces.ts";
import { loadCategorySort, sortCategories, type CategorySort } from "./categorySort.ts";

/**
 * One way to show and order categories in every picker, so a dropdown reads
 * the same on every screen: emoji then name, grouped by workspace, in the
 * order the Categories page uses.
 */

/** Group labels shared by the pickers and the Categories page. */
export const CATEGORY_GROUP_LABELS = {
  personal: "Personal categories",
  owned: "Owned by this household",
  sharedIn: "Shared from a personal workspace",
  current: "Current category",
} as const;

/** The empty choices a category picker can offer, worded once. */
export const CATEGORY_EMPTY_LABELS = {
  /** Saves the row with no category. */
  none: "Uncategorized",
  /** Nothing chosen yet; the user has to pick one. */
  choose: "Choose a category…",
  /** Bulk edit: leave each row's own category. */
  keep: "Keep each category",
  /** Rules: leave the category alone. */
  dontChange: "Don't change",
} as const;

export function categoryOptionLabel(category: Pick<Category, "name" | "emoji">): string {
  const emoji = category.emoji?.trim();
  return emoji ? `${emoji} ${category.name}` : category.name;
}

/**
 * Pickers follow the Categories page: "Your own order" keeps the drag order,
 * every other choice there lists names A to Z (a picker has no counts or
 * descriptions to sort by).
 */
export function pickerSortFrom(pageSort: CategorySort): CategorySort {
  return pageSort.key === "custom" ? pageSort : { key: "name", dir: "asc" };
}

export function sortForPicker(
  list: readonly Category[],
  pageSort: CategorySort = loadCategorySort(),
  locale?: string,
): Category[] {
  return sortCategories(list, pickerSortFrom(pageSort), new Map(), locale);
}

export function sortPickerGroups(
  groups: readonly CategoryPickerGroup[],
  pageSort: CategorySort = loadCategorySort(),
  locale?: string,
): CategoryPickerGroup[] {
  return groups.map((group) => ({
    ...group,
    categories: sortForPicker(group.categories, pageSort, locale),
  }));
}

/**
 * Groups for pickers that are not tied to one account (rules, budgets,
 * recurring items, goals, imports, filters, the inbox). Personal categories
 * come first, then each household's own categories when the caller may offer
 * them (filters), then categories shared from a personal workspace. A single
 * group shows as a plain list.
 */
export function buildCategoryChoiceGroups({
  categories,
  households = [],
  includeOwned = true,
  translate = (s) => s,
}: {
  categories: readonly Category[];
  households?: readonly { id: string; name: string }[];
  /** List household-owned categories the caller passed, grouped under their home (default). Set false to leave them out. */
  includeOwned?: boolean;
  translate?: (s: string) => string;
}): CategoryPickerGroup[] {
  const groups: CategoryPickerGroup[] = [];
  const personal = categories.filter((c) => !c.household_owned && !c.household_id);
  if (personal.length)
    groups.push({
      id: "personal",
      label: translate(CATEGORY_GROUP_LABELS.personal),
      householdId: null,
      owned: false,
      categories: personal,
    });
  if (includeOwned) {
    const owned = categories.filter((c) => c.household_owned && c.household_id);
    const homeIds = [...new Set(owned.map((c) => c.household_id as string))];
    // Homes in the order the household list gives, unknown ones last.
    homeIds.sort((a, b) => {
      const ia = households.findIndex((h) => h.id === a);
      const ib = households.findIndex((h) => h.id === b);
      return (ia < 0 ? Infinity : ia) - (ib < 0 ? Infinity : ib);
    });
    for (const homeId of homeIds) {
      const homeName = households.find((h) => h.id === homeId)?.name ?? translate("Household");
      groups.push({
        id: `owned:${homeId}`,
        label: `${homeName} · ${translate(CATEGORY_GROUP_LABELS.owned)}`,
        householdId: homeId,
        owned: true,
        categories: owned.filter((c) => c.household_id === homeId),
      });
    }
  }
  const sharedIn = categories.filter((c) => !c.household_owned && !!c.household_id);
  if (sharedIn.length)
    groups.push({
      id: "shared-in",
      label: translate(CATEGORY_GROUP_LABELS.sharedIn),
      householdId: null,
      owned: false,
      categories: sharedIn,
    });
  return groups;
}

/** Every category in the groups, in picker order (for chip rows and key lookups). */
export function flattenPickerGroups(groups: readonly CategoryPickerGroup[]): Category[] {
  return groups.flatMap((g) => g.categories);
}
