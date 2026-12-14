import { expect, test } from "@playwright/test";
import { openHouseholdTab } from "./householdTabs";

test("the demo offers a sample household with shared expenses and a joint account", async ({ page }) => {
  await page.goto("/?login=1");
  await page.getByRole("button", { name: /explore the demo/i }).click();
  const workspace = page.getByRole("navigation", { name: "Workspace navigation" });

  await openHouseholdTab(page, "Members");
  await page.getByRole("button", { name: "Try a sample household" }).click();
  await expect(page.getByText("Added a sample household. Everything in it is made up.")).toBeVisible();

  await openHouseholdTab(page, "Shared expenses");
  await expect(page.getByText("Weekly groceries")).toBeVisible();
  await expect(page.getByText("Electricity and water")).toBeVisible();

  await openHouseholdTab(page, "Joint accounts");
  await expect(page.getByText("Joint household account").first()).toBeVisible();
});
