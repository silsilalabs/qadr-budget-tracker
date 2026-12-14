import type { Page } from "@playwright/test";

/** Opens the Household page from the sidebar, then one of its tabs. */
export async function openHouseholdTab(page: Page, tab: string) {
  await page
    .getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("button", { name: "Household", exact: true })
    .click();
  await page
    .getByRole("navigation", { name: "Household sections" })
    .getByRole("button", { name: tab, exact: true })
    .click();
}
