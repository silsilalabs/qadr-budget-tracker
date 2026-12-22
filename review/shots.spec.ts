import { expect, test, type Page } from "@playwright/test";
import { enterDemo, navTo } from "../e2e/demoHelpers";

const OUT = "review-shots";
async function shot(page: Page, name: string) {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/${name}.png` });
}
async function quickAdd(page: Page) {
  await page.locator(".page-heading").getByRole("button", { name: "Add transaction", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add transaction" });
  await expect(dialog.locator('input[name="amount"]')).toBeVisible();
  return dialog;
}

for (const [label, width, height] of [["d", 1440, 900], ["p", 390, 844]] as const) {
  test(`dialogs ${label}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await enterDemo(page);
    if (label === "p") {
      await page.locator(".quick-add-fab").click().catch(() => {});
    } else {
      await navTo(page, "Activity");
    }
    const dialog = label === "p" ? page.getByRole("dialog").last() : await quickAdd(page);
    await shot(page, `${label}-quick-expense`);
    await dialog.getByRole("combobox", { name: "Category" }).click().catch((e) => console.log(`skip cat ${e}`));
    await shot(page, `${label}-quick-category-open`);
    await page.keyboard.press("Escape");
    await dialog.getByRole("combobox", { name: "Account" }).click().catch((e) => console.log(`skip acc ${e}`));
    await shot(page, `${label}-quick-account-open`);
    await page.keyboard.press("Escape");
    await dialog.getByRole("button", { name: /Transfer/ }).first().click().catch((e) => console.log(`skip transfer ${e}`));
    await shot(page, `${label}-quick-transfer`);
    await dialog.getByRole("button", { name: "More details", exact: true }).click().catch((e) => console.log(`skip more ${e}`));
    await shot(page, `${label}-full-editor`);
    await page.mouse.wheel(0, 600);
    await shot(page, `${label}-full-editor-scrolled`);
  });
}

test("other pickers", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await enterDemo(page);
  await navTo(page, "Recurring");
  await page.locator(".page-heading").getByRole("button", { name: "Add recurring" }).click().catch(() => {});
  await shot(page, "d-recurring-add");
  await page.keyboard.press("Escape");
  await navTo(page, "Budgets");
  await page.locator(".page-heading").getByRole("button", { name: "Add budget" }).click().catch(() => {});
  await shot(page, "d-budget-add");
  await page.keyboard.press("Escape");
  await navTo(page, "Inbox");
  await shot(page, "d-inbox");
});
