import { expect, test } from "@playwright/test";

const fixture = "http://127.0.0.1:4184/e2e/fixtures/household-category-rows.html";

test("personal expenses filed under a household category show its name, not Uncategorized", async ({ page }) => {
  await page.goto(fixture);
  const rows = page.locator(".transaction-row");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0)).toContainText("Food · Card");
  await expect(rows.nth(2)).toContainText("Food · Card");
  await expect(page.locator(".transaction-list")).not.toContainText("Uncategorized");
});

