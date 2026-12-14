import { expect, type Page } from "@playwright/test";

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

/** The demo's sample household (src/demoHousehold.ts). */
export const SAMPLE_HOUSEHOLD = "Our flat";

/**
 * The demo starts with a sample household. Deletes it from the open Household
 * page, so a test starts like an account with no household: none of its
 * accounts, categories or budgets are left.
 */
export async function deleteSampleHousehold(page: Page) {
  await page.getByRole("button", { name: "Delete household", exact: true }).first().click();
  const panel = page.getByRole("group", { name: "Delete household" });
  await panel.getByLabel("Type the household's name to confirm").fill(SAMPLE_HOUSEHOLD);
  await panel.getByRole("button", { name: "Delete household", exact: true }).click();
  await expect(page.getByLabel("New household name", { exact: true })).toBeVisible();
}

/** Opens the web demo's Household page and deletes the sample household there. */
export async function startWithoutSampleHousehold(page: Page) {
  await openHouseholdTab(page, "Members");
  await deleteSampleHousehold(page);
}
