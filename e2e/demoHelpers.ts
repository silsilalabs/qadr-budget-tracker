import { expect, type Page } from "@playwright/test";

/** Opens the web demo with sample data. */
export async function enterDemo(page: Page, url = "/") {
  await page.goto(url);
  await expect(async () => {
    const banner = page.getByText(/exploring a sample workspace/i);
    if (!(await banner.isVisible())) {
      await page.getByRole("button", { name: /explore the demo/i }).click();
    }
    await expect(banner).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
}

/** Clicks a page in the web sidebar. */
export async function navTo(page: Page, name: string) {
  await page
    .locator("aside nav")
    .getByRole("button", { name, exact: true })
    .click();
}

/** The open modal dialog (there is only ever one on top). */
export function topDialog(page: Page) {
  return page.getByRole("dialog").last();
}

/**
 * Opens the full transaction editor for a new transaction: the page header's
 * Add transaction opens Quick add, and More details hands over to the editor.
 */
export async function openFullEditor(page: Page) {
  await page
    .locator(".page-heading")
    .getByRole("button", { name: "Add transaction", exact: true })
    .click();
  const quickAdd = page.getByRole("dialog", { name: "Add transaction" });
  await expect(quickAdd.locator('input[name="amount"]')).toBeVisible();
  await quickAdd.getByRole("button", { name: "More details", exact: true }).click();
  const editor = page.locator(".record-editor-modal");
  await expect(editor).toBeVisible();
  return editor;
}
