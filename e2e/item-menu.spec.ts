import { expect, test, type Page } from "@playwright/test";
import { deleteSampleHousehold, openHouseholdTab, startWithoutSampleHousehold } from "./householdTabs";

/** Long-press / right-click menus, drag to reorder and bulk add (demo mode). */

async function openDemo(page: Page) {
  await page.goto("/?login=1");
  await page.getByRole("button", { name: /explore the demo/i }).click();
  await expect(page.getByRole("heading", { name: "Home", exact: true })).toBeVisible();
}

async function goTo(page: Page, name: string) {
  await page.locator("aside").getByRole("button", { name, exact: true }).first().click();
  await expect(page.getByRole("heading", { name, exact: true }).first()).toBeVisible();
  // Pages load their code on first visit; wait until the page itself is drawn.
  await expect(page.locator(".loading-inline")).toHaveCount(0);
}

// The demo uses the compact layout: one row per category.
const categoryRows = (page: Page) => page.locator(".compact-row.categories");
const categoryNames = (page: Page) =>
  categoryRows(page).locator(".compact-name b").allTextContents();

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openDemo(page);
});

test("right-click a category opens its menu and Duplicate fills the editor", async ({ page }) => {
  await goTo(page, "Categories");
  const first = categoryRows(page).first();
  const name = (await first.locator(".compact-name b").textContent())!.trim();
  await first.locator(".compact-name b").click({ button: "right" });
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Edit" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Delete category" })).toBeVisible();
  await menu.getByRole("menuitem", { name: "Duplicate" }).click();
  await expect(page.getByRole("heading", { name: /add category/i })).toBeVisible();
  await expect(page.locator(".record-editor-modal input[name='name']")).toHaveValue(`${name} copy`);
});

test("categories sort A to Z, and a column heading flips the order", async ({ page }) => {
  // Household-owned categories are listed in their own group, so sort only your own.
  await startWithoutSampleHousehold(page);
  await goTo(page, "Categories");
  const names = await categoryNames(page);
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  expect(names).toEqual([...names].sort(collator.compare));
  await expect(categoryRows(page).first().locator(".reorder-handle")).toHaveCount(0);
  await page.locator(".compact-head.categories").first().getByRole("button", { name: /Category/ }).click();
  await expect.poll(() => categoryNames(page)).toEqual([...names].reverse());
  await expect(page.locator(".category-sort select")).toHaveValue("name:desc");
});

test("Move down and dragging reorder categories", async ({ page }) => {
  await goTo(page, "Categories");
  // Reordering works in your own order, not in a sorted view.
  await page.locator(".category-sort select").selectOption("custom:asc");
  const before = await categoryNames(page);
  await categoryRows(page).first().locator(".compact-name b").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move down" }).click();
  await expect.poll(() => categoryNames(page)).toEqual([before[1], before[0], ...before.slice(2)]);

  // Drag the third row onto the top half of the first one.
  const handle = categoryRows(page).nth(2).locator(".reorder-handle");
  const target = await categoryRows(page).first().boundingBox();
  const h = await handle.boundingBox();
  await page.mouse.move(h!.x + h!.width / 2, h!.y + h!.height / 2);
  await page.mouse.down();
  await page.mouse.move(target!.x + 200, target!.y + 6, { steps: 8 });
  await page.mouse.up();
  await expect
    .poll(() => categoryNames(page))
    .toEqual([before[2], before[1], before[0], ...before.slice(3)]);
});

test("bulk add categories from a list", async ({ page }) => {
  await goTo(page, "Categories");
  await page.getByRole("button", { name: "Add several" }).click();
  await page.locator(".bulk-add-input").fill("Gym\nPets\n🎁 Gifts\nGym");
  await expect(page.locator(".bulk-add-row")).toHaveCount(4);
  await page.getByRole("button", { name: /add 3 categories/i }).click();
  await expect(page.locator(".bulk-add-modal")).toHaveCount(0);
  const names = await categoryNames(page);
  expect(names).toEqual(expect.arrayContaining(["Gym", "Pets", "Gifts"]));
});

test("bulk add budgets creates missing categories", async ({ page }) => {
  await goTo(page, "Budgets");
  await page.getByRole("button", { name: "Add several" }).click();
  await page.locator(".bulk-add-input").fill("Snacks 120\nBooks 80");
  await page.getByRole("button", { name: /add 2 budgets/i }).click();
  await expect(page.locator(".bulk-add-modal")).toHaveCount(0);
  await expect(page.locator(".budget-row", { hasText: "Snacks" })).toBeVisible();
  await expect(page.locator(".budget-row", { hasText: "Books" })).toBeVisible();
});

test("right-click a transaction offers edit, duplicate and delete", async ({ page }) => {
  await goTo(page, "Activity");
  const row = page.locator("[data-reorder-id]").first();
  await row.click({ button: "right", position: { x: 200, y: 10 } });
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem", { name: "Duplicate" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Delete transaction" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
});

test("edit an expense into a same-currency joint account transfer", async ({ page }) => {
  const workspace = page.getByRole("navigation", { name: "Workspace navigation" });
  await openHouseholdTab(page, "Members");
  await deleteSampleHousehold(page);
  await page.getByRole("textbox", { name: "New household name" }).fill("Test home");
  await page.getByRole("button", { name: "Create household", exact: true }).click();
  await openHouseholdTab(page, "Joint accounts");
  await page.getByRole("button", { name: "Create household account" }).click();
  const editor = page.locator(".record-editor-modal");
  await editor.locator('input[name="name"]').fill("Test joint account");
  await editor.getByRole("button", { name: "Add account", exact: true }).click();
  await expect(editor).toHaveCount(0);

  await goTo(page, "Activity");
  const expense = page.locator("[data-reorder-id]").filter({ hasText: "Spinneys" });
  await expense.click({ button: "right", position: { x: 200, y: 10 } });
  await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
  await editor.getByRole("radio", { name: /^transfer$/i }).click();
  await editor.locator('select[name="to_account_id"]').selectOption({ label: "Test joint account (AED)" });
  await expect(editor.locator('input[name="to_amount"]')).toHaveCount(0);
  await editor.getByRole("button", { name: "Save changes" }).click();
  await expect(editor).toHaveCount(0);
  const transferRows = page.locator('[data-reorder-id="t3"].is-transfer');
  await expect(transferRows).toHaveCount(2);
  const credit = transferRows.filter({ has: page.getByRole("cell", { name: "Test joint account", exact: true }) });
  await expect(credit.getByRole("cell", { name: "AED 286.75", exact: true })).toBeVisible();
});
