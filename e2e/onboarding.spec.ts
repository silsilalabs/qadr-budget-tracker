import { expect, test, type Page } from "@playwright/test";
import { BRAND } from "./brand";

async function enterDemoWeb(page: Page, url = "/?onboarding=new") {
  await page.goto(url);
  await expect(async () => {
    const banner = page.getByText(/exploring a sample workspace/i);
    if (!(await banner.isVisible())) {
      await page.getByRole("button", { name: /explore the demo/i }).click();
    }
    await expect(banner).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
}

async function enterDemoApk(page: Page, url = "http://127.0.0.1:4184/?apk=1&onboarding=new") {
  await page.goto(url);
  await expect(async () => {
    const nav = page.getByRole("navigation", { name: "Primary navigation" });
    if (!(await nav.isVisible())) {
      await page.getByRole("button", { name: /explore the demo/i }).click();
    }
    await expect(nav).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
}

test.describe("Onboarding walkthrough, recommended categories, and Help", () => {
  test("desktop: full setup, Budgets highlight, pause & reload resume, and Help Show me", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await enterDemoWeb(page, "/?onboarding=new");

    // 1. Welcome card appears automatically for brand-new demo ledger
    const welcome = page.getByRole("dialog", { name: `Welcome to ${BRAND.name}` });
    await expect(welcome).toBeVisible();
    await welcome.getByRole("button", { name: "Start", exact: true }).click();

    // 2. Chapter 1: Basics
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Set your basics" })).toBeVisible();
    await dialog.getByRole("button", { name: /Save & continue/i }).click();

    // 3. Chapter 2: Accounts (current account + credit card)
    await expect(dialog.getByRole("heading", { name: "Add your accounts" })).toBeVisible();
    await dialog.getByRole("button", { name: "Credit card", exact: true }).click();
    const nameInputs = dialog.getByLabel("Account name");
    await nameInputs.nth(0).fill("Sample Bank current account");
    await nameInputs.nth(1).fill("Sample Bank credit card");
    const balInputs = dialog.getByLabel(/Opening balance/i);
    await balInputs.nth(0).fill("5000");
    await balInputs.nth(1).fill("-1200");
    await dialog.getByLabel(/Statement day/i).fill("20");
    await dialog.getByLabel(/Payment due day/i).fill("10");
    await dialog.getByRole("button", { name: /Create accounts & continue/i }).click();

    // 4. Chapter 3a: Categories (use recommended categories)
    await expect(dialog.getByRole("heading", { name: "Choose your categories" })).toBeVisible();
    await dialog.getByRole("button", { name: /Use recommended categories/i }).click();
    await expect(dialog.getByText("Food & dining", { exact: true })).toBeVisible();
    await expect(dialog.getByText("Groceries", { exact: true })).toBeVisible();
    await dialog.getByRole("button", { name: /Create 12 categories/i }).click();

    // 5. Chapter 3b: Budgets (set two budgets)
    await expect(dialog.getByRole("heading", { name: "Set monthly budgets" })).toBeVisible();
    await dialog.getByLabel(/Food & dining/i).fill("1500");
    await dialog.getByLabel(/Groceries/i).fill("2000");
    await dialog.getByRole("button", { name: /Save budgets & continue/i }).click();

    // 6. Advance through tour steps until the Budgets spotlight step
    for (let i = 0; i < 12; i++) {
      const stepId = await page.locator("[data-tour-step]").getAttribute("data-tour-step");
      if (stepId === "everyday-budgets-nav") break;
      await dialog.getByRole("button", { name: "Next", exact: true }).click();
    }
    await expect(page.locator('[data-tour-step="everyday-budgets-nav"]')).toBeVisible();
    await expect(page.locator('[data-tour="nav-budgets"]')).toBeVisible();
    await expect(page.locator(".tour-spotlight-ring")).toBeVisible();

    // Verify spotlight actually wraps nav-budgets (wait for 200ms ring transition to settle)
    await expect
      .poll(async () => {
        const targetBox = await page.locator('[data-tour="nav-budgets"]').boundingBox();
        const ringBox = await page.locator(".tour-spotlight-ring").boundingBox();
        if (!targetBox || !ringBox) return false;
        return ringBox.x <= targetBox.x + 2 && ringBox.y <= targetBox.y + 2;
      })
      .toBe(true);

    // 7. Pause and reload -> resumes at the exact same step
    await dialog.getByRole("button", { name: "Walkthrough options" }).click();
    await page.getByRole("menuitem", { name: "Pause" }).click();
    await expect(dialog).toBeHidden();

    await page.reload();
    await expect(page.getByText(/exploring a sample workspace/i)).toBeVisible();
    await page.locator("aside nav").getByRole("button", { name: "Home", exact: true }).click();
    const pauseChip = page.getByRole("button", { name: /Continue setup \(3 of 3 done\)/i });
    await expect(pauseChip).toBeVisible();
    await pauseChip.click();
    await expect(page.locator('[data-tour-step="everyday-budgets-nav"]')).toBeVisible();

    // Exit walkthrough to test Help -> "Show me" for Budgets
    await page.getByRole("dialog").getByRole("button", { name: "Walkthrough options" }).click();
    await page.getByRole("menuitem", { name: "Exit walkthrough" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();

    // 8. Open Help from Sidebar and click "Show me" on Budgets
    await page.locator("aside").getByRole("button", { name: "Help", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Help" })).toBeVisible();
    const budgetsCard = page.locator('[data-help-article="budgets"]');
    await expect(budgetsCard).toBeVisible();
    await budgetsCard.getByRole("button", { name: "Show me" }).click();
    await expect(page.locator('[data-tour-step="everyday-budgets-nav"]')).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Next", exact: true }).click();
    await expect(page.locator('[data-tour-step="everyday-budgets-view"]')).toBeVisible();
    await expect(page.locator('[data-tour="budgets-summary"]')).toBeVisible();
  });

  test("desktop: skip setup hides walkthrough and shows empty-state card", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await enterDemoWeb(page, "/?onboarding=new");

    const welcome = page.getByRole("dialog", { name: `Welcome to ${BRAND.name}` });
    await expect(welcome).toBeVisible();
    await welcome.getByRole("button", { name: "Skip setup" }).click();
    await expect(welcome).toBeHidden();

    await expect(page.getByRole("heading", { name: "Ready when you are" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Add an account", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Start walkthrough", exact: true }),
    ).toBeVisible();

    // Reload keeps walkthrough hidden
    await page.reload();
    await expect(page.getByRole("dialog", { name: `Welcome to ${BRAND.name}` })).toBeHidden();
    await expect(page.getByRole("heading", { name: "Ready when you are" })).toBeVisible();
  });

  test("phone APK mode (?apk=1): setup, Budgets highlight, pause/reload, and Help Show me", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enterDemoApk(page, "http://127.0.0.1:4184/?apk=1&onboarding=new");

    const welcome = page.getByRole("dialog", { name: `Welcome to ${BRAND.name}` });
    await expect(welcome).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await welcome.getByRole("button", { name: "Start", exact: true }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Set your basics" })).toBeVisible();
    await dialog.getByRole("button", { name: /Save & continue/i }).click();

    // Create current account + credit card
    await dialog.getByRole("button", { name: "Credit card", exact: true }).click();
    const nameInputs = dialog.getByLabel("Account name");
    await nameInputs.nth(0).fill("Sample Bank current account");
    await nameInputs.nth(1).fill("Sample Bank credit card");
    await dialog.getByRole("button", { name: /Create accounts & continue/i }).click();

    // Recommended categories
    await dialog.getByRole("button", { name: /Use recommended categories/i }).click();
    await dialog.getByRole("button", { name: /Create 12 categories/i }).click();

    // Two budgets
    await dialog.getByLabel(/Food & dining/i).fill("1000");
    await dialog.getByLabel(/Groceries/i).fill("1500");
    await dialog.getByRole("button", { name: /Save budgets & continue/i }).click();

    // Step through to Budgets on APK (More -> Budgets, then Budgets tab)
    for (let i = 0; i < 14; i++) {
      const stepId = await page.locator("[data-tour-step]").getAttribute("data-tour-step");
      if (stepId === "everyday-budgets-nav") break;
      await dialog.getByRole("button", { name: "Next", exact: true }).click();
    }
    await expect(page.locator('[data-tour-step="everyday-budgets-nav"]')).toBeVisible();
    await expect(page.locator('[data-tour="apk-more-budgets"]')).toBeVisible();
    await expect(page.locator(".tour-spotlight-ring")).toBeVisible();

    // Pause + reload resumes at the same step
    await dialog.getByRole("button", { name: "Walkthrough options" }).click();
    await page.getByRole("menuitem", { name: "Pause" }).click();
    await expect(dialog).toBeHidden();

    await page.reload();
    await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("button", { name: "Home", exact: true }).click();
    const chip = page.getByRole("button", { name: /Continue setup \(3 of 3 done\)/i });
    await expect(chip).toBeVisible();
    await chip.click();
    await expect(page.locator('[data-tour-step="everyday-budgets-nav"]')).toBeVisible();

    // Advance to Budgets view on APK
    await page.getByRole("dialog").getByRole("button", { name: "Next", exact: true }).click();
    await expect(page.locator('[data-tour-step="everyday-budgets-view"]')).toBeVisible();
    await expect(page.locator('[data-tour="apk-budgets-tab"]')).toBeVisible();

    // Exit and launch from More -> Help -> Show me Budgets
    await page.getByRole("dialog").getByRole("button", { name: "Walkthrough options" }).click();
    await page.getByRole("menuitem", { name: "Exit walkthrough" }).click();
    await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("button", { name: "More", exact: true }).click();
    await page.locator('[data-tour="apk-more-help"]').click();
    await expect(page.getByRole("heading", { level: 1, name: "Help" })).toBeVisible();
    await page.locator('[data-help-article="budgets"]').getByRole("button", { name: "Show me" }).click();
    await expect(page.locator('[data-tour-step="everyday-budgets-nav"]')).toBeVisible();
  });
});
