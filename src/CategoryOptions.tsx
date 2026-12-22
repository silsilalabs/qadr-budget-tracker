import { useMemo } from "react";
import type { SelectOption } from "@silsilalabs/ui";
import type { Category } from "./domain";
import type { CategoryPickerGroup } from "./householdWorkspaces";
import { translateText as uiText, useLocale } from "./i18n";
import {
  buildCategoryChoiceGroups,
  categoryOptionLabel,
  sortPickerGroups,
} from "./categoryOptions";

interface CategoryChoiceSource {
  /** Groups from buildCategoryPickerGroups / buildBulkCategoryGroups. */
  groups?: readonly CategoryPickerGroup[];
  /** Or a plain list, grouped here by workspace. */
  categories?: readonly Category[];
  households?: readonly { id: string; name: string }[];
  /** With `categories`: list household-owned ones under their home (default true). */
  includeOwned?: boolean;
  /** Category ids to leave out (e.g. the one being deleted). */
  exclude?: readonly string[];
}

/** The grouped, sorted categories that every category picker shows. */
function useSortedCategoryGroups({
  groups,
  categories,
  households,
  includeOwned = true,
  exclude,
}: CategoryChoiceSource): CategoryPickerGroup[] {
  const { locale } = useLocale();
  return useMemo(() => {
    const base =
      groups ??
      buildCategoryChoiceGroups({
        categories: categories ?? [],
        households,
        includeOwned,
        translate: uiText,
      });
    const skip = new Set(exclude ?? []);
    const filtered = skip.size
      ? base
          .map((g) => ({ ...g, categories: g.categories.filter((c) => !skip.has(c.id)) }))
          .filter((g) => g.categories.length)
      : base;
    return sortPickerGroups(filtered, undefined, locale);
  }, [groups, categories, households, includeOwned, exclude, locale]);
}

/**
 * The same choices as `CategoryOptions`, as library options for an
 * `InlineCombobox` or `Select`: each option's workspace section becomes its
 * description when there is more than one section.
 */
export function useCategoryChoiceOptions(source: CategoryChoiceSource): SelectOption[] {
  const sorted = useSortedCategoryGroups(source);
  return useMemo(
    () =>
      sorted.flatMap((group) =>
        group.categories.map((c) => ({
          value: c.id,
          label: categoryOptionLabel(c),
          ...(sorted.length > 1 ? { description: group.label } : {}),
        })),
      ),
    [sorted],
  );
}

/**
 * The options of every category `<select>`: one label (emoji and name), one
 * grouping (workspace sections as `<optgroup>`, a plain list when there is
 * only one) and one order (the Categories page's). Render the empty choice
 * yourself before it, worded from CATEGORY_EMPTY_LABELS.
 */
export function CategoryOptions(source: CategoryChoiceSource) {
  const sorted = useSortedCategoryGroups(source);
  const option = (c: Category) => (
    <option key={c.id} value={c.id}>
      {categoryOptionLabel(c)}
    </option>
  );
  if (sorted.length === 1) return <>{sorted[0].categories.map(option)}</>;
  return (
    <>
      {sorted.map((group) => (
        <optgroup key={group.id} label={group.label}>
          {group.categories.map(option)}
        </optgroup>
      ))}
    </>
  );
}
