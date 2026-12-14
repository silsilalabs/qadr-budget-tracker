import { expect, test } from "@playwright/test";

for (const scenario of [
  { name: "desktop English light", locale: "en", theme: "light", width: 1440, height: 1000 },
  { name: "phone Arabic dark", locale: "ar", theme: "dark", width: 390, height: 844 },
] as const) {
  test(`report category opens and clears an exact transaction slice (${scenario.name})`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto("/?login=1");
    await page.getByRole("button", { name: /explore the demo/i }).click();
    if (scenario.locale === "ar") {
      await page.getByRole("button", { name: "Switch language" }).click();
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    }
    await page.evaluate((theme) => { document.documentElement.dataset.theme = theme; }, scenario.theme);
    await page.locator('[data-tour="nav-reports"]').click();
    await page.setViewportSize({ width: scenario.width, height: scenario.height });

    const category = page.locator(".reports-category-button").first();
    await expect(category).toBeVisible();
    const categoryName = await category.locator("b").innerText();
    await category.click();

    const filter = page.locator(".tx-drill-filter");
    await expect(filter).toContainText(categoryName);
    await expect(filter).toContainText("Filtered from Insights");
    await expect(page.locator(".tx-table tbody tr, .tx-card").first()).toBeVisible();
    await filter.getByRole("button", { name: "Clear filters" }).click();
    await expect(filter).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
