import { expect, test } from "@playwright/test";
import { deleteSampleHousehold, openHouseholdTab } from "./householdTabs";

test("an account name can be reused in another ownership scope but not the same scope", async ({ page }) => {
  await page.goto("/?login=1");
  await page.getByRole("button", { name: /explore the demo/i }).click();
  const workspace = page.getByRole("navigation", { name: "Workspace navigation" });
  const editor = page.getByRole("dialog");
  const duplicateError = "An account in this space already has that name.";

  await workspace.getByRole("button", { name: "Accounts", exact: true }).click();
  await page.getByRole("button", { name: "Add account", exact: true }).first().click();
  await editor.getByLabel("Account name").fill("  cash WALLET ");
  await editor.getByRole("button", { name: "Add account", exact: true }).click();
  await expect(editor.getByRole("alert")).toHaveText(duplicateError);
  await editor.getByRole("button", { name: "Close dialog" }).click();

  await openHouseholdTab(page, "Members");
  await deleteSampleHousehold(page);
  await page.getByRole("textbox", { name: "New household name" }).fill("Test home");
  await page.getByRole("button", { name: "Create household", exact: true }).click();
  await openHouseholdTab(page, "Joint accounts");
  const addJoint = page.getByRole("button", { name: "Create household account" });
  await addJoint.click();
  await editor.getByLabel("Account name").fill("Cash wallet");
  await editor.getByRole("button", { name: "Add account", exact: true }).click();
  await expect(editor).toHaveCount(0);

  await addJoint.click();
  await editor.getByLabel("Account name").fill(" cash WALLET ");
  await editor.getByRole("button", { name: "Add account", exact: true }).click();
  await expect(editor.getByRole("alert")).toHaveText(duplicateError);
});
