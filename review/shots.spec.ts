import { test, type Page } from "@playwright/test";
import { enterDemo, navTo } from "../e2e/demoHelpers";

const OUT = "review-shots";
const PAGES = ["Home", "Activity", "Accounts", "Insights", /^Inbox/, "FX review", "Budgets", "Recurring", "Goals", "Net Worth", "Categories", "Household"];

async function shot(page: Page, name: string, fullPage = true) {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage });
}

async function allPages(page: Page, prefix: string) {
  for (const name of PAGES) {
    try {
      if (typeof name === "string") await navTo(page, name);
      else await page.locator("aside nav").getByRole("button", { name }).click();
      await page.waitForTimeout(800);
      await shot(page, `${prefix}-${String(name).replace(/[^a-zA-Z]+/g, "-").toLowerCase()}`);
    } catch (e) {
      console.log(`skip ${prefix} ${name}: ${e}`);
    }
  }
}

test("desktop light", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await enterDemo(page);
  await allPages(page, "d");
  await page.locator("aside").getByRole("button", { name: "Help", exact: true }).click().catch(() => {});
  await shot(page, "d-help");
  // Sidebar in a short window, scrolled.
  await page.setViewportSize({ width: 1440, height: 560 });
  await navTo(page, "Home");
  await page.locator("aside nav").evaluate((el) => el.scrollTo(0, 9999));
  await shot(page, "d-sidebar-short-scrolled", false);
  await page.setViewportSize({ width: 1440, height: 900 });
  // Hide amounts from the top bar.
  await page.getByRole("button", { name: "Hide amounts" }).click();
  await shot(page, "d-home-hidden", false);
  await navTo(page, "Activity");
  await shot(page, "d-activity-hidden", false);
  await page.getByRole("button", { name: "Show amounts" }).click();
  // Activity filters open.
  await page.getByRole("combobox", { name: "Filter account" }).click();
  await shot(page, "d-activity-account-open", false);
  await page.getByRole("combobox", { name: "Filter account" }).fill("cash");
  await shot(page, "d-activity-account-typed", false);
  await page.keyboard.press("Escape");
  await page.getByRole("combobox", { name: "Filter category" }).click();
  await shot(page, "d-activity-category-open", false);
  await page.keyboard.press("Escape");
  await page.locator("aside").getByRole("button", { name: /Settings/ }).first().click().catch(() => {});
  await shot(page, "d-settings", false);
});

test("desktop dark", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await enterDemo(page);
  await page.getByRole("button", { name: /switch to dark mode/i }).click();
  await allPages(page, "dark");
});

test("laptop 1100", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await enterDemo(page);
  await navTo(page, "Home");
  await shot(page, "m1100-home");
  await navTo(page, "Activity");
  await shot(page, "m1100-activity");
});

test("tablet 900", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 800 });
  await enterDemo(page);
  await shot(page, "t900-home");
  await navTo(page, "Activity").catch(() => {});
  await shot(page, "t900-activity");
});

test("arabic", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await enterDemo(page);
  await page.getByRole("button", { name: "Switch language" }).click();
  await page.waitForTimeout(500);
  await shot(page, "ar-home");
  await page.locator("aside nav button").nth(1).click();
  await shot(page, "ar-activity");
});

test("phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enterDemo(page);
  await shot(page, "p-home");
  for (const name of ["Activity", "Insights", "Accounts"]) {
    try {
      await page.locator(".mobile-bottom-nav").getByRole("button", { name }).click();
      await shot(page, `p-${name.toLowerCase()}`);
    } catch (e) {
      console.log(`skip phone ${name}: ${e}`);
    }
  }
});
