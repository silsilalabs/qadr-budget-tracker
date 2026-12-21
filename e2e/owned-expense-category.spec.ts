import { expect, test, type Page } from "@playwright/test";
import { selectField } from "./selectField";

async function openActivity(page: Page, mode: "off" | "viewer" | "editor") {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const date = new Date().toISOString().slice(0, 7) + "-01";
  await page.route("**/src/client.ts*", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/export const backend = [\s\S]*?;\n/, `
      const account = (id, name, isOwned, home = null) => ({
        id, name, type: "current", currency: "AED", opening_balance: 10000,
        opening_date: "2026-01-01", color: "#555555", user_id: "fixture-member",
        household_owned: isOwned, household_id: home,
      });
      const category = (id, name, home) => ({
        id, name, description: "", color: "#555555", household_owned: !!home, household_id: home,
      });
      const expense = (id, payee, account_id, extra = {}) => ({
        id, payee, account_id, type: "expense", amount: 1500, date: "${date}", category_id: null,
        to_account_id: null, notes: "", splits: [], ...extra,
      });
      const categories = [category("owned-cat", "Home groceries", "home"),
        category("other-cat", "Other home groceries", "other"), category("personal-cat", "Personal groceries", null)];
      const transactions = [expense("joint-expense", "Joint market", "joint"),
        expense("personal-expense", "Private market", "personal"),
        expense("shared-expense", "Shared-in market", "shared-in"),
        expense("split-expense", "Split market", "joint", { splits: [{ amount: 1500, category_id: "personal-cat" }] }),
        expense("transfer", "Joint transfer", "joint", { type: "transfer", to_account_id: "personal" })];
      window.assignmentCalls = [];
      window.directEdits = [];
      window.capabilityCalls = [];
      export const backend = {
        kind: "supabase", url: "https://synthetic.invalid",
        getSession: async () => ({ token: "synthetic", user: { id: "fixture-member", email: "member@example.test", verified: true } }),
        subscribe: () => () => {}, probeCollection: async () => true, list: async () => [],
        loadCapturedAlerts: async () => ({ alerts: [], supported: true }),
        loadHouseholds: async () => ({
          supported: true, households: [{ id: "home", name: "Test Home", owner_id: "fixture-owner" }],
          members: [{ id: "membership", user_id: "fixture-member", household_id: "home", status: "active", role: ${JSON.stringify(mode === "viewer" ? "viewer" : "editor")} }],
        }),
        load: async () => ({
          accounts: [account("joint", "Joint checking", true, "home"), account("personal", "Private checking", false),
            account("shared-in", "Shared-in checking", false, "home")],
          categories, transactions,
        }),
        loadOwnedCategories: async (home) => {
          window.capabilityCalls.push(home);
          return { enabled: true, can_assign_expenses: ${mode !== "off"}, categories };
        },
        assignOwnedExpenseCategory: async (home, id, categoryId) => {
          window.assignmentCalls.push([home, id, categoryId]);
          return { ...transactions.find((tx) => tx.id === id), category_id: categoryId };
        },
        saveTransactionWithReceipt: async (body, id) => {
          window.directEdits.push([id, body.category_id]);
          return { ...body, id };
        },
      };\n`);
    await route.fulfill({ response, body });
  });
  await page.goto("http://127.0.0.1:4184/");
  await page.getByRole("navigation", { name: "Workspace navigation" }).getByRole("button", { name: "Activity", exact: true }).click();
  await expect(page.getByText("Joint market", { exact: true })).toBeVisible();
}

test("off capability and viewer show no household assignment; regular personal edit stays available", async ({ page }) => {
  await openActivity(page, "off");
  await expect.poll(() => page.evaluate(() => Reflect.get(window, "capabilityCalls"))).toContain("home");
  await expect(page.getByRole("button", { name: /Change household category/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Edit Private market" }).click();
  const editor = page.locator(".record-editor-modal");
  await expect(editor.locator('select[name="category_id"] option[value="owned-cat"]')).toHaveCount(0);
  await editor.locator('select[name="category_id"]').selectOption("personal-cat");
  await editor.getByRole("button", { name: "Save changes" }).click();
  await expect.poll(() => page.evaluate(() => Reflect.get(window, "directEdits"))).toEqual([["personal-expense", "personal-cat"]]);
  await page.unrouteAll({ behavior: "wait" });
  await openActivity(page, "viewer");
  await expect(page.getByRole("button", { name: /Change household category/ })).toHaveCount(0);
  expect(await page.evaluate(() => Reflect.get(window, "capabilityCalls"))).toEqual([]);
  expect(await page.evaluate(() => Reflect.get(window, "assignmentCalls"))).toEqual([]);
});

test("editor assigns and unlinks only an eligible expense using the scoped method", async ({ page }) => {
  await openActivity(page, "editor");
  const action = page.getByRole("button", { name: "Change household category: Joint market" });
  await expect(page.getByRole("button", { name: /Change household category/ })).toHaveCount(1);
  await action.click();
  const dialog = page.getByRole("dialog", { name: "Household category" });
  const select = selectField(dialog, "Choose a household category");
  // Two choices plus the blank option the hidden select adds.
  await expect(select.locator("option")).toHaveCount(3);
  await select.selectOption("owned-cat");
  await dialog.getByRole("button", { name: "Save category" }).click();
  await expect(action).toHaveText("Home groceries");
  await action.click();
  await expect(select).toHaveValue("owned-cat");
  await select.selectOption("");
  await dialog.getByRole("button", { name: "Save category" }).click();
  await expect(action).toHaveText("Choose household category");
  expect(await page.evaluate(() => Reflect.get(window, "assignmentCalls"))).toEqual([
    ["home", "joint-expense", "owned-cat"], ["home", "joint-expense", null],
  ]);
  expect(await page.evaluate(() => Reflect.get(window, "directEdits"))).toEqual([]);
});
