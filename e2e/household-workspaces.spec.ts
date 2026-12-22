import { expect, test, type Page } from "@playwright/test";
import { openFullEditor } from "./demoHelpers";

type RoleMode = "owner" | "viewer";

async function mountHouseholdWorkspaceApp(
  page: Page,
  options: {
    role?: RoleMode;
    initialAttributed?: boolean;
    lang?: "en" | "ar";
    theme?: "light" | "dark";
  } = {},
) {
  const role = options.role ?? "owner";
  const initialAttributed = options.initialAttributed ?? false;
  const lang = options.lang ?? "en";
  const theme = options.theme ?? "light";
  const month = new Date().toISOString().slice(0, 7);
  const txDate = `${month}-08`;

  await page.addInitScript(
    ({ l, th }) => {
      try {
        window.localStorage.setItem("qadr.locale", l);
        window.localStorage.setItem("qadr.theme", th);
      } catch {
        // Ignore storage errors.
      }
    },
    { l: lang, th: theme },
  );

  await page.route("**/src/client.ts*", async (route) => {
    const response = await route.fetch();
    const mockScript = `
      const ROLE = ${JSON.stringify(role)};
      const TX_DATE = ${JSON.stringify(txDate)};
      const MONTH = ${JSON.stringify(month)};
      const INITIAL_ATTRIBUTED = ${JSON.stringify(initialAttributed)};
      const USER_A = "user-a";
      const USER_B = "user-b";
      const CURRENT_USER = ROLE === "owner" ? USER_A : USER_B;
      const HOME_1 = "home-1";
      const HOME_2 = "home-2";

      let nextId = 100;
      const ownedCategoriesByHome = {
        [HOME_1]: [
          { id: "cat-owned-groceries", name: "Groceries", description: "", color: "#54245F", emoji: "🛒", household_id: HOME_1, household_owned: true },
          { id: "cat-owned-utilities", name: "Utilities", description: "", color: "#696198", emoji: "💡", household_id: HOME_1, household_owned: true },
        ],
        [HOME_2]: [],
      };
      const ownedBudgetsByHome = {
        [HOME_1]: [
          { id: "budget-owned-groceries", category_id: "cat-owned-groceries", amount: 50000, start_month: MONTH, end_month: null, household_id: HOME_1, household_owned: true },
        ],
        [HOME_2]: [],
      };
      const accounts = ROLE === "owner"
        ? [
            { id: "card-personal", name: "Everyday Card", type: "credit_card", currency: "AED", opening_balance: 0, opening_date: "2026-01-01", color: "#1d5b48", user_id: USER_A, share_name_with_household: false },
            { id: "acc-home-owned", name: "Home Joint Account", type: "current", currency: "AED", opening_balance: 100000, opening_date: "2026-01-01", color: "#54245F", user_id: USER_A, household_id: HOME_1, household_owned: true },
            { id: "acc-home-shared", name: "Member Shared Wallet", type: "current", currency: "AED", opening_balance: 25000, opening_date: "2026-01-01", color: "#619a92", user_id: USER_A, household_id: HOME_1, household_owned: false },
            { id: "acc-home-2", name: "Cabin Account", type: "current", currency: "AED", opening_balance: 40000, opening_date: "2026-01-01", color: "#768db1", user_id: USER_A, household_id: HOME_2, household_owned: false },
          ]
        : [
            { id: "acc-home-owned", name: "Home Joint Account", type: "current", currency: "AED", opening_balance: 100000, opening_date: "2026-01-01", color: "#54245F", user_id: USER_A, household_id: HOME_1, household_owned: true },
          ];
      const categories = ROLE === "owner"
        ? [
            { id: "cat-personal-groceries", name: "Groceries", description: "", color: "#1d5b48", emoji: "🥑", user_id: USER_A },
            { id: "cat-shared-dining", name: "Dining", description: "", color: "#b08448", emoji: "🍽️", user_id: USER_A, household_id: HOME_1, household_owned: false },
          ]
        : [
            { id: "cat-viewer-personal", name: "Viewer Personal", description: "", color: "#1d5b48", user_id: USER_B },
            { id: "cat-shared-dining", name: "Dining", description: "", color: "#b08448", emoji: "🍽️", user_id: USER_A, household_id: HOME_1, household_owned: false },
          ];
      const transactions = ROLE === "owner"
        ? [
            { id: "tx-coffee", type: "expense", amount: 3000, account_id: "card-personal", to_account_id: null, category_id: "cat-personal-groceries", date: TX_DATE, payee: "Local Cafe", notes: "Private coffee note" },
            ...(INITIAL_ATTRIBUTED
              ? [{ id: "tx-market", type: "expense", amount: 12000, account_id: "card-personal", to_account_id: null, category_id: "cat-owned-groceries", date: TX_DATE, payee: "Fresh Market", notes: "Private card receipt", share_household_id: HOME_1, share_amount: 12000 }]
              : []),
          ]
        : [];
      let sharedExpenses = INITIAL_ATTRIBUTED
        ? [
            { id: "hx-tx-market", household_id: HOME_1, transaction_id: "tx-market", paid_by: USER_A, paid_from_account_id: null, paid_from_label: "", date: TX_DATE, payee: "Fresh Market", amount: 12000, currency: "AED", category_id: "cat-owned-groceries", status: "open" },
          ]
        : [];

      function syncProjection(tx) {
        sharedExpenses = sharedExpenses.filter((e) => e.transaction_id !== tx.id);
        if (tx.share_household_id && tx.type === "expense") {
          sharedExpenses.push({
            id: "hx-" + tx.id,
            household_id: tx.share_household_id,
            transaction_id: tx.id,
            paid_by: CURRENT_USER,
            paid_from_account_id: null,
            paid_from_label: "",
            date: tx.date,
            payee: tx.payee || "",
            amount: tx.share_amount ?? tx.amount,
            currency: "AED",
            category_id: tx.category_id,
            status: "open",
          });
        }
      }

      export const backend = {
        kind: "supabase",
        url: "https://synthetic.invalid",
        getSession: async () => ({
          token: "synthetic",
          user: { id: CURRENT_USER, email: ROLE === "owner" ? "owner@example.test" : "viewer@example.test", verified: true },
        }),
        subscribe: () => () => {},
        probeCollection: async () => true,
        list: async () => [],
        loadCapturedAlerts: async () => ({ alerts: [], supported: true }),
        loadHouseholds: async () => ({
          supported: true,
          households: ROLE === "owner"
            ? [
                { id: HOME_1, name: "Home", owner_id: USER_A, settle_mode: "split" },
                { id: HOME_2, name: "Second Home", owner_id: USER_A, settle_mode: "split" },
              ]
            : [{ id: HOME_1, name: "Home", owner_id: USER_A, settle_mode: "split" }],
          members: [
            { id: "m-owner", household_id: HOME_1, user_id: USER_A, member_email: "owner@example.test", role: "owner", status: "active" },
            { id: "m-viewer", household_id: HOME_1, user_id: USER_B, member_email: "viewer@example.test", role: "viewer", status: "active" },
            ...(ROLE === "owner"
              ? [{ id: "m-owner-2", household_id: HOME_2, user_id: USER_A, member_email: "owner@example.test", role: "owner", status: "active" }]
              : []),
          ],
        }),
        loadOwnedCategories: async (homeId) => {
          const isHome1 = homeId === HOME_1;
          const canWrite = isHome1 && ROLE === "owner";
          return {
            enabled: isHome1,
            can_write: canWrite,
            can_assign_expenses: canWrite,
            can_attribute_personal_expenses: canWrite,
            categories: isHome1 ? [...ownedCategoriesByHome[HOME_1]] : [],
          };
        },
        saveOwnedCategory: async (homeId, name, id) => {
          if (ROLE !== "owner" || homeId !== HOME_1) throw new Error("Household editor role required.");
          if (id) {
            const idx = ownedCategoriesByHome[HOME_1].findIndex((c) => c.id === id);
            if (idx < 0) throw new Error("Not found");
            const updated = { ...ownedCategoriesByHome[HOME_1][idx], name };
            ownedCategoriesByHome[HOME_1][idx] = updated;
            return updated;
          }
          const created = { id: "cat-owned-" + (++nextId), name, description: "", color: "#54245F", household_id: HOME_1, household_owned: true };
          ownedCategoriesByHome[HOME_1].push(created);
          return created;
        },
        loadOwnedBudgets: async (homeId) => {
          const isHome1 = homeId === HOME_1;
          return {
            enabled: isHome1,
            can_write: isHome1 && ROLE === "owner",
            categories: isHome1 ? [...ownedCategoriesByHome[HOME_1]] : [],
            budgets: isHome1 ? [...ownedBudgetsByHome[HOME_1]] : [],
          };
        },
        loadSharedExpenses: async () => ({
          supported: true,
          expenses: [...sharedExpenses],
          settlements: [],
        }),
        createPersonalAttributedExpense: async (input) => {
          if (ROLE !== "owner" || input.householdId !== HOME_1) throw new Error("Household editor role required.");
          const tx = {
            id: "tx-attr-" + (++nextId),
            type: "expense",
            amount: input.amount,
            account_id: input.accountId,
            to_account_id: null,
            category_id: input.categoryId,
            date: input.date,
            payee: input.payee || "",
            notes: input.notes || "",
            share_household_id: input.householdId,
            share_amount: input.shareAmount ?? input.amount,
            share_opt_out: false,
            splits: [],
          };
          transactions.push(tx);
          syncProjection(tx);
          return tx;
        },
        attributePersonalExpense: async (transactionId, householdId, categoryId, shareAmount) => {
          const idx = transactions.findIndex((t) => t.id === transactionId);
          if (idx < 0) throw new Error("Transaction not found");
          const updated = {
            ...transactions[idx],
            category_id: categoryId,
            share_household_id: householdId,
            share_amount: householdId ? (shareAmount ?? transactions[idx].amount) : null,
            share_opt_out: false,
          };
          transactions[idx] = updated;
          syncProjection(updated);
          return updated;
        },
        saveTransactionWithReceipt: async (body, id) => {
          if (id) {
            const idx = transactions.findIndex((t) => t.id === id);
            const updated = { ...transactions[idx], ...body, id };
            transactions[idx] = updated;
            syncProjection(updated);
            return updated;
          }
          const created = { ...body, id: "tx-" + (++nextId) };
          transactions.push(created);
          syncProjection(created);
          return created;
        },
        load: async () => ({
          accounts: [...accounts],
          categories: [...categories],
          transactions: [...transactions],
          budgets: [],
          user_settings: { reporting_currency: "AED" },
        }),
      };\n`;
    const body = (await response.text()).replace(
      /export const backend = [\s\S]*?;\n/,
      mockScript,
    );
    await route.fulfill({ response, body });
  });

  await page.goto("http://127.0.0.1:4184/");
  await expect(page.getByRole("radiogroup", { name: /Show money for|عرض الأموال/ })).toBeVisible();
}

test("full household workspace flow: ownership separation, personal-card attribution, no double-count, card breakdown & drill-down, reclassify & remove", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await mountHouseholdWorkspaceApp(page, { role: "owner", initialAttributed: false });

  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  const scopeGroup = page.getByRole("radiogroup", { name: "Show money for" });
  await expect(page.locator(".workspace-switch-label")).toHaveText("Workspace");
  await expect(scopeGroup.getByRole("radio", { name: "Me", exact: true })).toBeVisible();
  await expect(scopeGroup.getByRole("radio", { name: "Home", exact: true })).toBeVisible();
  await expect(scopeGroup.getByRole("radio", { name: "Second Home", exact: true })).toBeVisible();
  await expect(scopeGroup.getByRole("radio", { name: "Everything", exact: true })).toBeVisible();

  // 1. Home workspace Accounts: owned primary + shared-from-personal secondary.
  await nav.getByRole("button", { name: "Accounts", exact: true }).click();
  await scopeGroup.getByRole("radio", { name: "Home", exact: true }).click();
  await expect(page.getByRole("region", { name: "Owned by this household" })).toContainText("Home Joint Account");
  await expect(page.getByRole("region", { name: "Shared from a personal workspace" })).toContainText("Member Shared Wallet");

  // 2. Home workspace Categories: owned default + create & rename + secondary shared-in.
  await nav.getByRole("button", { name: "Categories", exact: true }).click();
  const ownedSection = page.getByRole("region", { name: "Owned by this household" });
  await expect(ownedSection.getByText("Groceries", { exact: true })).toBeVisible();
  await expect(ownedSection.getByText("Utilities", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Shared from a personal workspace" })).toContainText("Dining");

  await ownedSection.getByRole("button", { name: "Add household category" }).click();
  await ownedSection.getByLabel("Category name").fill("Home Supplies");
  await ownedSection.getByRole("button", { name: "Save category" }).click();
  await expect(ownedSection.getByText("Home Supplies", { exact: true })).toBeVisible();

  await ownedSection.getByRole("button", { name: "Rename household category: Home Supplies" }).click();
  await ownedSection.getByLabel("Category name").fill("Household Supplies");
  await ownedSection.getByRole("button", { name: "Save category" }).click();
  await expect(ownedSection.getByText("Household Supplies", { exact: true })).toBeVisible();

  // 3. Record a personal-card expense attributed to Home's owned "Groceries" category.
  await nav.getByRole("button", { name: "Activity", exact: true }).click();
  await scopeGroup.getByRole("radio", { name: "Me", exact: true }).click();
  const editor = await openFullEditor(page);
  await editor.locator('select[name="account_id"]').selectOption("card-personal");
  await editor.getByLabel("Amount (AED)").fill("120");
  await editor.getByLabel("Payee / description").fill("Fresh Market");

  // Workspace-grouped picker includes Personal Groceries and Home Groceries, and NOT Second Home (pilot off).
  const categorySelect = editor.locator('select[name="category_id"]');
  await expect(categorySelect.locator('option[value="cat-personal-groceries"]')).toHaveCount(1);
  await expect(categorySelect.locator('option[value="cat-owned-groceries"]')).toHaveCount(1);
  await editor.locator('.sifr-select:has(select[name="category_id"]) button').click();
  const listbox = page.getByRole("listbox");
  const groups = listbox.getByRole("group");
  await expect(
    listbox.getByRole("group", { name: "Personal categories", exact: true })
      .getByRole("option").filter({ hasText: "Groceries" }),
  ).toHaveCount(1);
  const headed = (text: string | RegExp) =>
    groups.filter({ has: page.locator(".sl-listbox-section__header", { hasText: text }) });
  const homeGroceries = headed(/Home/).getByRole("option").filter({ hasText: "Groceries" });
  await expect(homeGroceries).not.toHaveCount(0);
  await expect(headed("Second Home")).toHaveCount(0);
  await homeGroceries.first().click();
  await expect(categorySelect).toHaveValue("cat-owned-groceries");

  // Pre-save sharing preview is clearly shown, and split button is disabled with an honest note.
  const preview = editor.locator(".attribution-preview");
  await expect(preview).toBeVisible();
  await expect(preview).toContainText("Shared with Home");
  await expect(preview).toContainText("Groceries");
  await expect(preview).toContainText(/stay private/i);
  await expect(editor.getByRole("button", { name: /Split/i })).toBeDisabled();

  await editor.getByRole("button", { name: "Add transaction", exact: true }).click();
  await expect(editor).toHaveCount(0);

  // 4. Verify no double count across Me / Home / Second Home / Everything.
  await nav.getByRole("button", { name: "Home", exact: true }).click();
  const spentCard = page.locator("article").filter({ hasText: "Expenses" }).first();

  await scopeGroup.getByRole("radio", { name: "Me", exact: true }).click();
  await expect(spentCard).toContainText(/AED\s*30\.00/);

  await scopeGroup.getByRole("radio", { name: "Home", exact: true }).click();
  await expect(spentCard).toContainText(/AED\s*120\.00/);

  await scopeGroup.getByRole("radio", { name: "Second Home", exact: true }).click();
  await expect(spentCard).toContainText(/AED\s*0\.00/);

  await scopeGroup.getByRole("radio", { name: "Everything", exact: true }).click();
  await expect(spentCard).toContainText(/AED\s*150\.00/);

  // 5. Home Budgets counts the personal-card expense once under Home's Groceries budget.
  await nav.getByRole("button", { name: "Budgets", exact: true }).click();
  await scopeGroup.getByRole("radio", { name: "Home", exact: true }).click();
  const ownedBudgets = page.getByRole("region", { name: "Home household-owned budgets" });
  await expect(ownedBudgets).toContainText("AED 120.00 of AED 500.00");

  // 6. Personal card detail/settings screen shows Personal / Household / Total + drill-down.
  await nav.getByRole("button", { name: "Accounts", exact: true }).click();
  await scopeGroup.getByRole("radio", { name: "Me", exact: true }).click();
  await page.getByRole("button", { name: "Edit Everyday Card" }).click();
  const accModal = page.locator(".record-editor-modal");
  const breakdown = accModal.locator(".account-spending-breakdown");
  await expect(breakdown).toBeVisible();
  await expect(breakdown).toContainText("AED 30.00");
  await expect(breakdown).toContainText("AED 120.00");
  await expect(breakdown).toContainText("AED 150.00");

  // Drill down into Household expenses on Everyday Card.
  await breakdown.getByRole("button", { name: /Household/i }).click();
  await expect(accModal).toHaveCount(0);
  await expect(page.locator(".account-attribution-bar")).toBeVisible();
  await expect(page.getByText("Fresh Market")).toBeVisible();
  await expect(page.getByText("Local Cafe")).toHaveCount(0);

  // 7. Reclassify Fresh Market from Home Groceries -> Home Utilities without duplicating.
  await page.getByRole("button", { name: "Edit Fresh Market" }).click();
  const editTx = page.locator(".record-editor-modal");
  await editTx.locator('select[name="category_id"]').selectOption("cat-owned-utilities");
  await editTx.getByRole("button", { name: /Save/i }).click();
  await expect(editTx).toHaveCount(0);

  await nav.getByRole("button", { name: "Budgets", exact: true }).click();
  await scopeGroup.getByRole("radio", { name: "Home", exact: true }).click();
  await expect(ownedBudgets).toContainText("AED 0.00 of AED 500.00");
  await expect(ownedBudgets).toContainText("AED 120.00 unbudgeted");

  // 8. Remove household attribution back to personal workspace without duplicating.
  await nav.getByRole("button", { name: "Activity", exact: true }).click();
  await scopeGroup.getByRole("radio", { name: "Everything", exact: true }).click();
  await page.getByRole("button", { name: "Edit Fresh Market" }).click();
  const removeModal = page.locator(".record-editor-modal");
  await removeModal.locator('select[name="category_id"]').selectOption("cat-personal-groceries");
  await expect(removeModal.locator(".attribution-preview")).toContainText("Moving back to your personal workspace");
  await removeModal.getByRole("button", { name: /Save/i }).click();
  await expect(removeModal).toHaveCount(0);

  // Verify Home spending is back to 0, Me is 150, Everything is still 150, and still only 2 rows.
  await nav.getByRole("button", { name: "Home", exact: true }).click();
  await scopeGroup.getByRole("radio", { name: "Home", exact: true }).click();
  await expect(spentCard).toContainText(/AED\s*0\.00/);
  await scopeGroup.getByRole("radio", { name: "Me", exact: true }).click();
  await expect(spentCard).toContainText(/AED\s*150\.00/);
  await scopeGroup.getByRole("radio", { name: "Everything", exact: true }).click();
  await expect(spentCard).toContainText(/AED\s*150\.00/);
});

test("viewer member sees shared Home expense and budget but never personal card, private notes, or write actions", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await mountHouseholdWorkspaceApp(page, { role: "viewer", initialAttributed: true });

  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  const scopeGroup = page.getByRole("radiogroup", { name: "Show money for" });

  await scopeGroup.getByRole("radio", { name: "Home", exact: true }).click();
  // Viewer sees AED 120 in Home Overview and Home Budgets.
  await expect(page.locator("article").filter({ hasText: "Expenses" }).first()).toContainText(/AED\s*120\.00/);
  // Never sees personal card or private transactions.
  await expect(page.getByText("Everyday Card")).toHaveCount(0);
  await expect(page.getByText("Local Cafe")).toHaveCount(0);
  await expect(page.getByText("Private card receipt")).toHaveCount(0);

  await nav.getByRole("button", { name: "Budgets", exact: true }).click();
  const ownedBudgets = page.getByRole("region", { name: "Home household-owned budgets" });
  await expect(ownedBudgets).toContainText("AED 120.00 of AED 500.00");
  await expect(ownedBudgets.getByRole("button", { name: /Add household budget|Edit period|End budget/i })).toHaveCount(0);

  await nav.getByRole("button", { name: "Categories", exact: true }).click();
  const ownedCategories = page.getByRole("region", { name: "Owned by this household" });
  await expect(ownedCategories).toContainText("Groceries");
  await expect(ownedCategories.getByRole("button", { name: /Add household category|Create household category|Rename/i })).toHaveCount(0);
});

test("visual layout check: narrow phone & desktop, light & dark, English & Arabic/RTL have zero horizontal overflow", async ({
  page,
}) => {
  const screenshotDir = process.env.QADR_SCREENSHOT_DIR;

  // Desktop Light (English) — Home Budgets & Attributed expense preview.
  await page.setViewportSize({ width: 1440, height: 1000 });
  await mountHouseholdWorkspaceApp(page, { role: "owner", initialAttributed: true, lang: "en", theme: "light" });
  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  const scopeGroup = page.getByRole("radiogroup", { name: "Show money for" });
  await nav.getByRole("button", { name: "Budgets", exact: true }).click();
  await scopeGroup.getByRole("radio", { name: "Home", exact: true }).click();
  await expect(page.getByRole("region", { name: "Home household-owned budgets" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
  if (screenshotDir) {
    await page.screenshot({ path: `${screenshotDir}/desktop-light-home-budgets.png` });
  }

  // Open attribution preview on Desktop Light.
  await nav.getByRole("button", { name: "Activity", exact: true }).click();
  await scopeGroup.getByRole("radio", { name: "Everything", exact: true }).click();
  await page.getByRole("button", { name: "Edit Fresh Market" }).click();
  await expect(page.locator(".attribution-preview")).toBeVisible();
  if (screenshotDir) {
    await page.screenshot({ path: `${screenshotDir}/desktop-light-attribution-preview.png` });
  }
  await page.getByRole("button", { name: "Close dialog" }).click();

  // Desktop Dark — toggle dark mode and open Card breakdown modal.
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await nav.getByRole("button", { name: "Accounts", exact: true }).click();
  await scopeGroup.getByRole("radio", { name: "Me", exact: true }).click();
  await page.getByRole("button", { name: "Edit Everyday Card" }).click();
  await expect(page.locator(".account-spending-breakdown")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
  if (screenshotDir) {
    await page.screenshot({ path: `${screenshotDir}/desktop-dark-card-breakdown.png` });
  }
  await page.getByRole("button", { name: "Close dialog" }).click();

  // Narrow Phone Dark (390x844) — stays in dark mode on Home overview.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Home", exact: true }).first().click();
  await page.getByRole("radiogroup", { name: "Show money for" }).getByRole("radio", { name: "Home", exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  if (screenshotDir) {
    await page.screenshot({ path: `${screenshotDir}/phone-dark-home-overview.png` });
  }

  // Switch back to light mode for Arabic / RTL checks.
  await page.getByRole("button", { name: "Switch to light mode" }).click();

  // Narrow Phone Arabic / RTL (390x844, light theme).
  await mountHouseholdWorkspaceApp(page, { role: "owner", initialAttributed: true, lang: "ar", theme: "light" });
  expect(await page.evaluate(() => document.documentElement.dir)).toBe("rtl");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  if (screenshotDir) {
    await page.screenshot({ path: `${screenshotDir}/phone-ar-rtl-overview.png` });
  }

  // Desktop Arabic / RTL (1440x1000, light theme).
  await page.setViewportSize({ width: 1440, height: 1000 });
  await mountHouseholdWorkspaceApp(page, { role: "owner", initialAttributed: true, lang: "ar", theme: "light" });
  expect(await page.evaluate(() => document.documentElement.dir)).toBe("rtl");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
  if (screenshotDir) {
    await page.screenshot({ path: `${screenshotDir}/desktop-ar-rtl-overview.png` });
  }
});
