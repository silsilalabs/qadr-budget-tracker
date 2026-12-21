import { expect, test, type Page } from "@playwright/test";
import { selectField } from "./selectField";

async function navigate(page: Page, name: string) {
  await page.getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("button", { name, exact: true }).first().click();
}

test("valuation and balance reminders persist preferences, open editors, and fit both languages and themes", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await page.clock.setFixedTime(new Date("2026-04-01T08:00:00Z"));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/?login=1");
  await page.getByRole("button", { name: /explore the demo/i }).click();
  await navigate(page, "Net Worth");
  await page.getByRole("button", { name: "Add asset or liability", exact: true }).click();
  const add = page.getByRole("dialog", { name: "Add asset or liability" });
  await add.getByRole("textbox", { name: /^Name\b/ }).fill("Demo review asset");
  await add.getByLabel("Current value (AED)").fill("5000");
  await add.getByLabel("As of date").fill("2026-01-01");
  await add.getByRole("button", { name: "Add item", exact: true }).click();
  await expect(add).toBeHidden();
  const asset = page.locator(".nw-card").filter({ hasText: "Demo review asset" });
  await expect(asset.locator(".nw-valuation-age")).toContainText("90 days ago");
  await selectField(page, "Remind me after").selectOption("180");
  await expect(asset.locator(".nw-valuation-age")).toHaveCount(0);
  await selectField(page, "Remind me after").selectOption("30");
  await asset.getByRole("button", { name: "Update valuation", exact: true }).click();
  const valuation = page.getByRole("dialog", { name: "Update valuation for Demo review asset" });
  await expect(valuation).toBeVisible();
  await valuation.getByRole("button", { name: "Cancel", exact: true }).click();

  await navigate(page, "Recurring");
  await page.getByRole("button", { name: /add recurring|add schedule/i }).first().click();
  const schedule = page.getByRole("dialog");
  await schedule.locator('input[name="name"]').fill("Demo forecast bill");
  await schedule.locator('input[name="amount"]').fill("1000000");
  await schedule.locator('select[name="amount_type"]').selectOption("variable");
  await schedule.locator('select[name="account_id"]').selectOption("current");
  await schedule.locator('input[name="start_date"]').fill("2026-04-02");
  await schedule.locator("button.sl-button--primary").click();
  await expect(schedule).toBeHidden();
  await page.getByRole("tab", { name: /^Insights/ }).click();
  const outlook = page.getByRole("region", { name: "Low-balance outlook" });
  await expect(outlook).toContainText("Variable amounts are estimates, not guaranteed outcomes.");
  await outlook.getByRole("button", { name: /Review schedule: Demo forecast bill/ }).first().click();
  await expect(schedule.locator('input[name="name"]')).toHaveValue("Demo forecast bill");
  await schedule.getByRole("button", { name: "Close dialog" }).click();
  await outlook.getByLabel("Balance buffer").fill("-1");
  await outlook.getByRole("button", { name: "Save buffer" }).click();
  await expect(outlook.getByRole("alert")).toBeVisible();
  await outlook.getByLabel("Balance buffer").fill("500.25");
  await outlook.getByRole("button", { name: "Save buffer" }).click();
  await expect(outlook.getByRole("alert")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("qadr.recurring.lowBalanceBuffers.v1"))).toBe('{"AED":50025}');
  await selectField(outlook, "Forecast horizon").selectOption("90");

  // Audit both new sections in the complete app, including actual Arabic copy.
  for (const screen of ["Recurring", "Net Worth"]) {
    await navigate(page, screen);
    if (screen === "Recurring") {
      await page.getByRole("tab", { name: /^Insights/ }).click();
      await expect(page.getByLabel("Balance buffer")).toHaveValue("500.25");
    } else {
      await expect(selectField(page, "Remind me after")).toHaveValue("30");
    }
    for (const locale of ["en", "ar"]) {
      if (locale === "ar") await page.getByRole("button", { name: "Switch language" }).first().click();
      await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
      for (const theme of ["light", "dark"]) {
        await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
        for (const width of [1440, 390]) {
          await page.setViewportSize({ width, height: 1000 });
          const section = page.locator(screen === "Net Worth" ? ".nw-reminder-controls" : ".recurring-balance-controls");
          await section.scrollIntoViewIfNeeded();
          const issues = await section.evaluate((element) => {
            const errors: string[] = [];
            for (const control of element.querySelectorAll("input, select, button")) {
              const rect = control.getBoundingClientRect();
              if (rect.left < 0 || rect.right > innerWidth) errors.push("Control overflows viewport");
              if (control.tagName === "SELECT" && getComputedStyle(control).appearance !== "none") errors.push("Native select");
            }
            const panel = element.closest(".panel")!;
            const bounds = panel.getBoundingClientRect();
            for (const child of panel.children) {
              const rect = child.getBoundingClientRect();
              const style = getComputedStyle(child);
              if (rect.left + parseFloat(style.paddingLeft) - bounds.left < 12 || bounds.right - rect.right + parseFloat(style.paddingRight) < 12) errors.push("Missing panel inset");
            }
            return errors;
          });
          expect(issues).toEqual([]);
          await page.screenshot({ path: testInfo.outputPath(`${screen}-${locale}-${theme}-${width}.png`) });
        }
      }
      await page.setViewportSize({ width: 1440, height: 1000 });
      if (locale === "ar") await page.locator(".lang-toggle").first().click();
    }
  }
});
