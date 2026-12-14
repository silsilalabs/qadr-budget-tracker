import type { HouseholdSection } from "./HouseholdSettings";

/**
 * The tabs of the one Household page. Each tab keeps its own page name, so
 * links, the scope switch and the header title still work per tab.
 */
export const HOUSEHOLD_PAGES: { name: string; section: HouseholdSection }[] = [
  { name: "Household", section: "expenses" },
  { name: "Household accounts", section: "accounts" },
  { name: "Household budgets", section: "budgets" },
  { name: "Household categories", section: "categories" },
  { name: "Household members", section: "members" },
];

export function householdSectionFor(
  page: string,
): HouseholdSection | undefined {
  return HOUSEHOLD_PAGES.find((p) => p.name === page)?.section;
}

/** Whether a page is one of the Household page's tabs. */
export function isHouseholdPage(page: string): boolean {
  return householdSectionFor(page) !== undefined;
}
