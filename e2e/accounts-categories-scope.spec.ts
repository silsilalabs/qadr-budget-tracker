import { expect, test, type Page } from "@playwright/test";

async function openFixture(page: Page, native = false) {
  const monthStart = new Date().toISOString().slice(0, 7) + "-01";

  await page.route("**/src/client.ts*", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/export const backend = [\s\S]*?;\n/, `
      export const backend = {
        kind: "supabase", url: "https://synthetic.invalid",
        getSession: async () => ({ token: "synthetic", user: { id: "fixture-owner", email: "owner@example.test", verified: true } }),
        subscribe: () => () => {}, probeCollection: async () => true, list: async () => [],
        loadCapturedAlerts: async () => ({ alerts: [], supported: true }),
        loadHouseholds: async () => ({ supported: true, households: [{ id: "home", name: "Test Home", owner_id: "fixture-owner" }], members: [] }),
        load: async () => ({
          accounts: [
            { id: "private-account", name: "Private checking", type: "current", currency: "AED", opening_balance: 10000, opening_date: "2026-01-01", color: "#555555", user_id: "fixture-owner" },
            { id: "home-account", name: "Joint checking", type: "current", currency: "AED", opening_balance: 10000, opening_date: "2026-01-01", color: "#555555", user_id: "fixture-owner", household_id: "home", household_owned: true },
          ],
          categories: [
            { id: "private-category", name: "Personal groceries", description: "", color: "#555555", user_id: "fixture-owner" },
            { id: "home-category", name: "Shared groceries", description: "", color: "#555555", user_id: "fixture-owner", household_id: "home" },
          ],
          net_worth_items: [
            { id: "private-asset", name: "Private collection", kind: "asset", category: "other_asset", current_value: 5000, as_of_date: "2026-01-01", color: "#555555", notes: "" },
          ],
          transactions: [
            { id: "transfer", type: "transfer", amount: 2500, account_id: "private-account", to_account_id: "home-account", date: "${monthStart}", payee: "Household money", notes: "", category_id: null },
            ${native ? '{ id: "private-activity", type: "expense", amount: 1000, account_id: "private-account", date: "' + monthStart + '", payee: "Private coffee", notes: "Private note", category_id: "private-category" },' : ""}
          ],
        }),
      };\n`);
    await route.fulfill({ response, body });
  });
  await page.goto("http://127.0.0.1:4184/" + (native ? "?apk=1" : ""));
  await expect(page.getByRole("group", { name: "Show money for" })).toBeVisible();
}

test("scoped accounts retain the full transfer legs and editor choices", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openFixture(page);
  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  const scope = page.getByRole("group", { name: "Show money for" });
  await scope.getByRole("button", { name: "Test Home" }).click();
  const homePreview = page.getByRole("region", { name: /your accounts/i });
  await expect(homePreview.getByText("Joint checking", { exact: true })).toBeVisible();
  await expect(homePreview.getByText("Private checking", { exact: true })).toHaveCount(0);
  await homePreview.getByRole("button", { name: "Add account" }).click();
  await expect(page.locator(".record-editor-modal")).toContainText("Test Home");
  await page.getByRole("button", { name: "Close dialog" }).click();

  const summary = page.locator(".accounts-summary");
  await nav.getByRole("button", { name: "Accounts", exact: true }).click();

  await scope.getByRole("button", { name: "Me", exact: true }).click();
  await expect(summary).toContainText(/AED\s*75\.00/);
  await expect(page.getByText("Private checking", { exact: true })).toBeVisible();
  await expect(page.locator(".compact-name").filter({ hasText: "Joint checking" })).toHaveCount(0);

  await scope.getByRole("button", { name: "Test Home" }).click();
  await expect(summary).toContainText(/AED\s*125\.00/);
  await expect(page.getByText("Private checking", { exact: true })).toHaveCount(0);
  await expect(page.locator(".compact-name").filter({ hasText: "Joint checking" })).toBeVisible();
  await page.locator(".page-heading").getByRole("button", { name: "Add account" }).click();
  await expect(page.locator(".record-editor-modal")).toContainText("Test Home");
  await page.getByRole("button", { name: "Close dialog" }).click();

  await nav.getByRole("button", { name: "Activity", exact: true }).click();
  await page.locator(".page-heading").getByRole("button", { name: "Add transaction" }).click();
  const editor = page.locator(".record-editor-modal");
  await editor.getByRole("button", { name: /^transfer$/i }).click();
  await expect(editor.locator('select[name="account_id"] option[value="private-account"]')).toHaveCount(1);
  await expect(editor.locator('select[name="to_account_id"] option[value="home-account"]')).toHaveCount(1);
});

test("phone web categories group ownership links and reset bulk selection when switching scope", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openFixture(page);
  await page.getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("button", { name: "Categories", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  const scope = page.getByRole("group", { name: "Show money for" });
  await expect(page.getByRole("region", { name: "Personal categories" })).toContainText("Personal groceries");
  await expect(page.getByRole("region", { name: "Shared from a personal workspace" })).toContainText("Shared groceries");
  await page.getByRole("checkbox", { name: "Select Personal groceries" }).check();

  await scope.getByRole("button", { name: "Test Home" }).click();
  await expect(page.getByText("Personal groceries")).toHaveCount(0);
  await expect(page.getByText("Shared groceries")).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete selected" })).toBeDisabled();
  await scope.getByRole("button", { name: "Me", exact: true }).click();
  await expect(page.getByText("Shared groceries")).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: "Select Personal groceries" })).not.toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});


test("native shell scopes account totals and activity but preserves cross-scope transfer choices", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openFixture(page, true);
  const dock = page.getByRole("navigation", { name: "Primary navigation" });
  const scope = page.getByRole("group", { name: "Show money for" });
  await scope.getByRole("button", { name: "Test Home" }).click();
  const homePreview = page.getByRole("region", { name: "Accounts", exact: true });
  await expect(homePreview.getByText("Joint checking", { exact: true })).toBeVisible();
  await expect(homePreview.getByText("Private checking", { exact: true })).toHaveCount(0);
  await homePreview.getByRole("button", { name: "Add account" }).click();
  await expect(page.locator(".record-editor-modal")).toContainText("Test Home");
  await page.getByRole("button", { name: "Close dialog" }).click();
  await dock.getByRole("button", { name: "Accounts" }).click();
  await expect(scope.getByRole("button", { name: "Test Home" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".m-page-head")).toContainText(/AED\s*125\.00/);
  await expect(page.getByText("Joint checking", { exact: true })).toBeVisible();
  await expect(page.getByText("Private checking", { exact: true })).toHaveCount(0);

  await dock.getByRole("button", { name: "Activity" }).click();
  await expect(page.getByText("Household money", { exact: true })).toBeVisible();
  await expect(page.getByText("Private coffee", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Add transaction" }).click();
  const editor = page.getByRole("dialog", { name: "Add transaction" });
  await editor.getByRole("tab", { name: "Transfer", exact: true }).click();
  await editor.getByRole("button", { name: "Private checking", exact: true }).first().click();
  await editor.getByRole("button", { name: "Joint checking", exact: true }).last().click();
  await expect(editor.getByRole("button", { name: "Private checking", exact: true }).first()).toHaveAttribute("aria-pressed", "true");
  await expect(editor.getByRole("button", { name: "Joint checking", exact: true }).last()).toHaveAttribute("aria-pressed", "true");
  await editor.getByRole("button", { name: "Close" }).click();
  await scope.getByRole("button", { name: "Me", exact: true }).click();
  await expect(page.getByText("Private coffee", { exact: true })).toBeVisible();
});

test("native household scope covers insights and category subpages without touching global tools", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openFixture(page, true);
  const dock = page.getByRole("navigation", { name: "Primary navigation" });
  const scope = page.getByRole("group", { name: "Show money for" });
  await scope.getByRole("button", { name: "Test Home" }).click();

  await dock.getByRole("button", { name: "Insights" }).click();
  await expect(scope).toBeVisible();
  await dock.getByRole("button", { name: "More" }).click();
  await expect(scope).toHaveCount(0);
  await page.getByRole("button", { name: /Categories/ }).click();
  await expect(scope).toBeVisible();
  await expect(page.getByText("Shared groceries", { exact: true })).toBeVisible();
  await expect(page.getByText("Personal groceries", { exact: true })).toHaveCount(0);

  await dock.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: "Net Worth & Assets" }).click();
  await expect(scope).toBeVisible();
  await expect(page.getByText("Private collection", { exact: true })).toHaveCount(0);
  await scope.getByRole("button", { name: "Me", exact: true }).click();
  await expect(page.getByText("Private collection", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
