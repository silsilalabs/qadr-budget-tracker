import { expect, test } from "@playwright/test";
const fixture = "http://127.0.0.1:4184/e2e/fixtures/household-budget-ui.html";

test("owned and same-name personal budgets count split parts once and keep closed periods", async ({ page }) => {
  await page.goto(fixture + "?mode=editor");
  const owned = page.getByRole("region", { name: "Home household-owned budgets", exact: true });
  await expect(owned.getByText("AED 20 of AED 100").first()).toBeVisible();
  const summary = page.locator("[data-tour=budgets-summary]");
  await expect(summary).toContainText("AED 21");
  await expect(summary).toContainText("AED 80 unbudgeted"); // Shared-in and cross-home are not owned spending.
  await expect(owned.getByText("Groceries", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("AED 20 of AED 120").first()).toBeVisible();
  await expect(page.getByText("Shared-in", { exact: true }).first()).toBeVisible();

  // Home uses the same layout as Me: summary tiles, this month's budgets and All budgets.
  await expect(owned.getByText("Spent against budgets")).toBeVisible();
  await expect(owned.getByText("Left to spend")).toBeVisible();
  await expect(owned.getByRole("heading", { name: "All budgets" })).toBeVisible();
  await expect(owned.getByRole("button", { name: /^Edit Groceries budget/ }).first()).toBeVisible();

  await owned.getByRole("button", { name: "End budget: Groceries", exact: true }).first().click();
  const close = page.getByRole("dialog", { name: "End household budget" });
  await expect(close.getByText(/Earlier months and transaction history stay in place/)).toBeVisible();
  await close.getByLabel("Final month").fill("2027-01");
  await close.getByRole("button", { name: "End budget", exact: true }).click();
  await expect(close).toHaveCount(0);
  await expect(owned.getByText("Closed", { exact: true })).toBeVisible();
  await expect(owned.getByText("No budgets for February 2027")).toBeVisible();
  await expect(owned).toContainText("AED 20 unbudgeted");
  await expect(owned.getByRole("button", { name: "End budget: Groceries" })).toHaveCount(0);

  // "Set budget" on the not-budgeted row opens the household form for that category.
  await owned.getByRole("button", { name: /Set budget/ }).click();
  const add = page.getByRole("dialog", { name: "Add household budget" });
  // The hidden select behind the dropdown adds a blank first option.
  await expect(add.locator("select option")).toHaveCount(2);
  await add.locator("input[name=amount]").fill("80");
  await add.getByRole("button", { name: "Save budget" }).click();
  await expect(add).toHaveCount(0);
  await expect(owned.getByText("AED 20 of AED 80").first()).toBeVisible();

  // Everything keeps a way to add a household budget even when the month already has some.
  await owned.getByRole("button", { name: "Add budget", exact: true }).first().click();
  await expect(add).toBeVisible();
  await add.getByRole("button", { name: "Cancel" }).click();
  await expect(add).toHaveCount(0);

  await owned.getByRole("button", { name: "Delete Groceries budget Every month from Feb 2027" }).first().click();
  const confirm = page.getByRole("alertdialog", { name: "Delete this budget?" });
  await confirm.getByRole("button", { name: "Delete budget" }).click();
  await expect(owned.getByText("AED 20 of AED 80")).toHaveCount(0);
});

test("Me and Home keep distinct scopes, viewer is read-only, and flag off keeps legacy output", async ({ page }) => {
  await page.goto(fixture + "?mode=viewer");
  const owned = page.getByRole("region", { name: "Home household-owned budgets", exact: true });
  await expect(owned).toBeVisible();
  await expect(owned.getByRole("button", { name: /End budget|^Edit |^Delete |Set budget|Add budget|^Move/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Me", exact: true }).click();
  await expect(owned).toHaveCount(0);
  await expect(page.getByText("AED 15 of AED 120").first()).toBeVisible();
  await page.getByRole("button", { name: "Home", exact: true }).click();
  await expect(owned.getByText("AED 20 of AED 100").first()).toBeVisible();
  await expect(page.getByText("AED 20 of AED 120")).toHaveCount(0);
  await expect(page.getByText("AED 1 of AED 8").first()).toBeVisible();
  await page.goto(fixture + "?mode=off");
  await expect(page.getByText("AED 20 of AED 120").first()).toBeVisible();
  await expect(owned).toHaveCount(0);
  await expect(page.locator("[data-tour=budgets-summary]")).toContainText("AED 100 unbudgeted");
});

test("the add form opens only when asked, not again on switching back to Home", async ({ page }) => {
  await page.goto(fixture + "?mode=editor");
  await page.getByRole("button", { name: "Home", exact: true }).click();
  const owned = page.getByRole("region", { name: "Home household-owned budgets", exact: true });
  await expect(owned.getByText("AED 20 of AED 100").first()).toBeVisible();
  const add = page.getByRole("dialog", { name: "Add household budget" });
  await expect(add).toHaveCount(0);

  await page.getByRole("button", { name: "Header add" }).click();
  await expect(add).toBeVisible();
  await add.getByRole("button", { name: "Cancel" }).click();
  await expect(add).toHaveCount(0);

  await page.getByRole("button", { name: "Me", exact: true }).click();
  await page.getByRole("button", { name: "Home", exact: true }).click();
  await expect(owned.getByText("AED 20 of AED 100").first()).toBeVisible();
  await expect(add).toHaveCount(0);
  await page.getByRole("button", { name: "Everything", exact: true }).click();
  await page.getByRole("button", { name: "Home", exact: true }).click();
  await expect(owned.getByText("AED 20 of AED 100").first()).toBeVisible();
  await expect(add).toHaveCount(0);
});
