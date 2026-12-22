import { expect, test } from "@playwright/test";
import { deleteSampleHousehold, openHouseholdTab } from "./householdTabs";

test("transfer account menus distinguish a personal, joint and shared account", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/?login=1");
  await page.getByRole("button", { name: /explore the demo/i }).click();
  const workspace = page.getByRole("navigation", {
    name: "Workspace navigation",
  });
  await openHouseholdTab(page, "Members");
  await deleteSampleHousehold(page);
  await page
    .getByRole("textbox", { name: "New household name" })
    .fill("Test home");
  await page
    .getByRole("button", { name: "Create household", exact: true })
    .click();
  await openHouseholdTab(page, "Joint accounts");
  await page.getByRole("checkbox", { name: /USD Travel/ }).check();
  await page.getByRole("button", { name: "Create household account" }).click();

  const editor = page.locator(".record-editor-modal");
  await editor.locator('input[name="name"]').fill("Cash wallet");
  await editor
    .getByRole("button", { name: "Add account", exact: true })
    .click();
  await expect(editor).toHaveCount(0);

  await workspace
    .getByRole("button", { name: "Activity", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Edit Spinneys", exact: true })
    .click();
  await editor.getByRole("radio", { name: /^transfer$/i }).click();
  const source = editor.locator('select[name="account_id"]');
  const destination = editor.locator('select[name="to_account_id"]');
  await expect(source).toHaveValue("card");
  // The dropdown lists accounts under their group's heading, so two
  // "Cash wallet" accounts stay distinguishable.
  const destinationTrigger = editor.locator(
    '.sifr-select:has(select[name="to_account_id"]) button',
  );
  await destinationTrigger.click();
  const group = (name: string) =>
    page.getByRole("listbox").getByRole("group", { name, exact: true });
  await expect(
    group("Shared personal accounts").getByRole("option").filter({ hasText: "USD Travel & Savings" }),
  ).toHaveCount(1);
  const personal = group("Personal accounts")
    .getByRole("option")
    .filter({ hasText: "Cash wallet (AED)" });
  const joint = group("Joint accounts")
    .getByRole("option")
    .filter({ hasText: "Cash wallet (AED)" });
  await expect(personal).toHaveCount(1);
  await expect(joint).toHaveCount(1);
  await joint.click();
  const jointId = await destination.inputValue();
  expect(jointId).toBeTruthy();
  expect(jointId).not.toBe("cash");
  await expect(destination).toHaveValue(jointId!);
  await expect(source).toHaveValue("card");

  await editor.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Switch language" }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page
    .getByRole("button", { name: "Edit Spinneys", exact: true })
    .click();
  await editor.getByRole("radio", { name: /^transfer$/i }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await destinationTrigger.click();
  await expect(
    choices.filter({ hasText: "Cash wallet" }).filter({ hasText: "الحسابات الشخصية" }),
  ).not.toHaveCount(0);
  await expect(
    choices.filter({ hasText: "Cash wallet" }).filter({ hasText: "الحسابات المشتركة" }),
  ).toHaveCount(1);
  await expect(
    choices.filter({ hasText: "الحسابات الشخصية التي تمت مشاركتها" }),
  ).not.toHaveCount(0);
});
