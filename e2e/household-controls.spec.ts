import { expect, test } from "@playwright/test";
import { deleteSampleHousehold, openHouseholdTab } from "./householdTabs";

test("Household panels keep a top inset and sharing controls have matching tap targets", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/?login=1");
  await page.getByRole("button", { name: /explore the demo/i }).click();
  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  await openHouseholdTab(page, "Members");
  await deleteSampleHousehold(page);
  await page.getByRole("textbox", { name: "New household name" }).fill("Test Home");
  await page.getByRole("button", { name: "Create household", exact: true }).click();
  await openHouseholdTab(page, "Joint accounts");

  const body = page.locator(".household-page > .panel-body");
  const [top, inline] = await body.evaluate((el) => {
    const style = getComputedStyle(el);
    return [parseFloat(style.paddingBlockStart), parseFloat(style.paddingInlineStart)];
  });
  expect(top).toBeGreaterThanOrEqual(12);
  expect(top).toBe(inline);

  const checkboxLabel = body.locator(".household-share-item .sl-choice").first();
  const checkbox = checkboxLabel.getByRole("checkbox");
  expect((await checkboxLabel.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await checkboxLabel.locator(".sl-choice__text").click();
  await expect(checkbox).toBeChecked();

  await openHouseholdTab(page, "Shared categories");
  const categoryLabel = body.locator("label.household-share-item").first();
  expect((await categoryLabel.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const inputRect = (await categoryLabel.getByRole("checkbox").boundingBox())!;
  const labelRect = (await categoryLabel.locator("span").boundingBox())!;
  expect(labelRect.x - (inputRect.x + inputRect.width)).toBeLessThan(16);

  await openHouseholdTab(page, "Members");
  await page.setViewportSize({ width: 390, height: 844 });
  const role = body.locator(".household-role-select").first();
  await expect(role).toBeVisible();
  expect((await role.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await role.evaluate((el) => getComputedStyle(el).appearance)).toBe("none");
});
