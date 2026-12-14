import { expect, test } from "@playwright/test";
import { openHouseholdTab } from "./householdTabs";

test("the demo starts with a household, its shared expenses and a joint account", async ({ page }) => {
  await page.goto("/?login=1");
  await page.getByRole("button", { name: /explore the demo/i }).click();
  const workspace = page.getByRole("navigation", { name: "Workspace navigation" });

  // The household is there from the start; the sample button is for an empty demo.
  await openHouseholdTab(page, "Members");
  await expect(page.getByText("sam@example.com").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Try a sample household" })).toHaveCount(0);

  await openHouseholdTab(page, "Shared expenses");
  await expect(page.getByText("Weekly groceries").first()).toBeVisible();
  await expect(page.getByText("Electricity and water").first()).toBeVisible();
  await expect(page.getByText("Home internet").first()).toBeVisible();

  await openHouseholdTab(page, "Joint accounts");
  await expect(page.getByText("Joint household account").first()).toBeVisible();
});
