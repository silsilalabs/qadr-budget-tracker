import { expect, test } from "@playwright/test";
import { enterDemo, topDialog } from "./demoHelpers";

async function openCategoryList(page: import("@playwright/test").Page, kind: "Expense" | "Income") {
  await page
    .locator(".page-heading")
    .getByRole("button", { name: "Add transaction", exact: true })
    .click();
  const dialog = topDialog(page);
  await expect(dialog.locator('input[name="amount"]')).toBeVisible();
  await dialog.getByText(kind, { exact: true }).first().click();
  await dialog.locator('.sifr-select[data-select-label="Category"] input').click();
  return dialog;
}

test("income and expense category lists both open under section headings", async ({ page }) => {
  await enterDemo(page);
  for (const kind of ["Expense", "Income"] as const) {
    await openCategoryList(page, kind);
    const list = page.locator(".sifr-search-select-popover");
    await expect(list).toBeVisible();
    await expect(list.locator(".sl-listbox-section__header").first()).toHaveText("Personal categories");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
});

test("the category list opens against the screen and stays open", async ({ page }) => {
  await enterDemo(page);
  const dialog = await openCategoryList(page, "Income");
  // A transform left on the open dialog makes the list's fixed layer measure
  // from the dialog, so the list spills out, adds scrollbars and closes.
  await expect(dialog).toHaveCSS("transform", "none");
  const before = await dialog.evaluate((d) => d.scrollHeight - d.clientHeight);
  await page.waitForTimeout(400);
  await expect(page.locator(".sifr-search-select-popover")).toBeVisible();
  expect(await dialog.evaluate((d) => d.scrollHeight - d.clientHeight)).toBe(before);
});
