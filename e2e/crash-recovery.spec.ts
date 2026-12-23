import { expect, test } from "@playwright/test";
import { enterDemo } from "./demoHelpers";

// The service worker would answer from its cache and hide the failed download.
test.use({ serviceWorkers: "block" });

test.describe("Crash recovery", () => {
  test("a page that fails to load shows a recovery screen, and Try again opens it", async ({
    page,
  }) => {
    await enterDemo(page);

    let failHelp = true;
    await page.route(/\/assets\/HelpPage-[^/]+\.js$/, (route) =>
      failHelp ? route.abort("internetdisconnected") : route.fallback(),
    );

    const sidebar = page.locator("aside");
    await sidebar.getByRole("button", { name: "Help", exact: true }).click();

    const alert = page.getByRole("alert").filter({ hasText: "This part of the app couldn't load" });
    await expect(alert).toBeVisible();
    // Only the page is replaced: the sidebar still works.
    await expect(sidebar.getByRole("button", { name: "Help", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Go to Home" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Reload app" })).toBeVisible();

    failHelp = false;
    await alert.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Help" })).toBeVisible();
    await expect(alert).toHaveCount(0);
  });

  test("Go to Home leaves a page that failed to load", async ({ page }) => {
    await enterDemo(page);
    await page.route(/\/assets\/HelpPage-[^/]+\.js$/, (route) => route.abort("failed"));

    await page.locator("aside").getByRole("button", { name: "Help", exact: true }).click();
    await page.getByRole("button", { name: "Go to Home" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "couldn't load" })).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: "Help" })).toHaveCount(0);
  });
});
