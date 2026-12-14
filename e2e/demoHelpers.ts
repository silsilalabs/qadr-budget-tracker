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
