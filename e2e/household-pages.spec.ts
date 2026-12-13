import { expect, test, type Page } from "@playwright/test";
import { enterDemo, navTo, topDialog } from "./demoHelpers";
import { openHouseholdTab } from "./householdTabs";

// The demo's sample household (src/household.ts demoSampleHousehold): "Our flat",
// you and a made-up partner (sam@example.com), split evenly between members.
const HOME = "Our flat";
const PARTNER = "sam@example.com";

/** Opens the web demo and adds the sample household from the Members tab. */
async function startSampleHousehold(page: Page) {
  await enterDemo(page);
  await openHouseholdTab(page, "Members");
  await page.getByRole("button", { name: "Try a sample household" }).click();
  await expect(
    page.getByText("Added a sample household. Everything in it is made up."),
  ).toBeVisible();
}

/** The Month close part of the Shared expenses tab. */
function monthClosePanel(page: Page) {
  return page
    .locator(".shared-expenses")
    .filter({ has: page.getByText("Month close", { exact: true }) });
}

/** The balances and settle-up part of the Shared expenses tab. */
function sharedExpensesPanel(page: Page) {
  return page
    .locator(".shared-expenses")
    .filter({ hasNot: page.getByText("Month close", { exact: true }) });
}

test("every Household tab renders for the sample household without errors", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await startSampleHousehold(page);

  const tabs: { tab: string; check: () => Promise<void> }[] = [
    {
      tab: "Shared expenses",
      check: async () => {
        await expect(
          sharedExpensesPanel(page).getByText(
            new RegExp(`^${PARTNER.replace(/\./g, "\\.")} owe\\(s\\) you `),
          ),
        ).toBeVisible();
        await expect(monthClosePanel(page)).toBeVisible();
      },
    },
    {
      tab: "Joint accounts",
      check: async () => {
        await expect(
          page.getByRole("button", { name: "Create household account" }),
        ).toBeVisible();
        await expect(
          page.getByRole("checkbox", { name: "Everyday account", exact: true }),
        ).toBeVisible();
      },
    },
    {
      tab: "Shared budgets",
      check: async () => {
        await expect(page.getByText("Your budgets the household can see")).toBeVisible();
        await expect(
          page.getByRole("checkbox", { name: "Groceries", exact: true }),
        ).toBeVisible();
      },
    },
    {
      tab: "Shared categories",
      check: async () => {
        await expect(
          page.getByText(/remain owned by the member who shared them/),
        ).toBeVisible();
        await expect(
          page.getByRole("checkbox", { name: "Transport", exact: true }),
        ).toBeVisible();
      },
    },
    {
      tab: "Members",
      check: async () => {
        await expect(
          page.getByRole("combobox", { name: `Role for ${PARTNER}` }),
        ).toBeVisible();
        await expect(page.getByRole("button", { name: "Generate invite code" })).toBeVisible();
        // The sample is only offered while there is no household.
        await expect(page.getByRole("button", { name: "Try a sample household" })).toHaveCount(0);
      },
    },
  ];

  const sections = page.getByRole("navigation", { name: "Household sections" });
  for (const { tab, check } of tabs) {
    await openHouseholdTab(page, tab);
    await expect(
      sections.getByRole("button", { name: tab, exact: true }),
    ).toHaveAttribute("aria-current", "page");
    await expect(
      page.locator(".household-card-title").getByText(HOME, { exact: true }),
    ).toBeVisible();
    await check();
    await expect(page.locator(".household-page [role=alert]")).toHaveCount(0);
  }
  expect(pageErrors).toEqual([]);
});

test("Shared budgets: sharing a budget shows it as shared in Budgets and in the month close, and unsharing takes it back", async ({ page }) => {
  await startSampleHousehold(page);
  await openHouseholdTab(page, "Shared budgets");

  const groceries = page.getByRole("checkbox", { name: "Groceries", exact: true });
  const row = page.locator(".household-share-item").filter({ has: groceries });
  await expect(groceries).not.toBeChecked();
  await expect(row.getByText("Shared", { exact: true })).toHaveCount(0);

  await groceries.check();
  await expect(groceries).toBeChecked();
  await expect(row.getByText("Shared", { exact: true })).toBeVisible();

  // The month close lists the household's shared budgets.
  await openHouseholdTab(page, "Shared expenses");
  const close = monthClosePanel(page);
  await expect(close.getByText("Shared budgets", { exact: true })).toBeVisible();
  await expect(close.getByText("Groceries", { exact: true })).toBeVisible();

  // The Budgets page marks it as shared in.
  await navTo(page, "Budgets");
  await expect(page.getByText("Shared-in", { exact: true }).first()).toBeVisible();

  // Unsharing takes it back out everywhere.
  await openHouseholdTab(page, "Shared budgets");
  await expect(groceries).toBeChecked();
  await groceries.uncheck();
  await expect(groceries).not.toBeChecked();
  await expect(row.getByText("Shared", { exact: true })).toHaveCount(0);

  await openHouseholdTab(page, "Shared expenses");
  await expect(monthClosePanel(page).getByText("Shared budgets", { exact: true })).toHaveCount(0);

  await navTo(page, "Budgets");
  await expect(page.getByText("Shared-in", { exact: true })).toHaveCount(0);
});

test("Shared budgets: editing a shared budget's limit keeps it shared with the household", async ({ page }) => {
  // Known demo bug: saveBudget builds the edited budget from the form fields
  // only, so household_id is dropped (src/main.tsx:2164). Remove this line once fixed.
  test.fail(true, "demo budget edit drops household_id");

  await startSampleHousehold(page);
  await openHouseholdTab(page, "Shared budgets");
  const groceries = page.getByRole("checkbox", { name: "Groceries", exact: true });
  await groceries.check();
  await expect(groceries).toBeChecked();

  await navTo(page, "Budgets");
  await page.getByRole("button", { name: /^Edit Groceries budget / }).first().click();
  const dialog = topDialog(page);
  await expect(dialog.getByRole("heading", { name: "Edit budget" })).toBeVisible();
  await dialog.locator('input[name="amount"]').fill("1234");
  await dialog.getByRole("button", { name: "Save budget" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/1,234\.00/).first()).toBeVisible();

  await openHouseholdTab(page, "Shared budgets");
  await expect(groceries).toBeChecked();
});

test.fixme("Settle up: opening it and recording a settlement lists the settle-up", async ({ page }) => {
  // Not reachable in the demo yet: the sample household splits between
  // members and the demo user is owed money, while Settle up is offered only
  // to the member who owes (src/SharedExpensesPanel.tsx:409), and the demo
  // cannot switch to "Household pays back" (onSetSettleMode is server-only in
  // src/HouseholdPage.tsx:269). Enable once the sample has a debt the user owes.
  await startSampleHousehold(page);
  await openHouseholdTab(page, "Shared expenses");
  const panel = sharedExpensesPanel(page);

  await panel.getByRole("button", { name: "Settle up", exact: true }).click();
  const form = panel.locator(".household-leave-panel");
  await expect(form.getByRole("button", { name: "Record settle-up" })).toBeVisible();
  await form.getByLabel("Amount (AED)").fill("5");
  await form.getByRole("combobox").selectOption({ label: PARTNER });
  await form.getByRole("button", { name: "Record settle-up" }).click();

  await expect(form).toHaveCount(0);
  await expect(panel.getByText(`You paid ${PARTNER}`, { exact: true })).toBeVisible();
});

test("Month close: the current month is open, and an earlier month with nothing owed is marked settled", async ({ page }) => {
  await startSampleHousehold(page);
  await openHouseholdTab(page, "Shared expenses");

  const close = monthClosePanel(page);
  const monthLabel = close.locator("strong").first();
  await expect(monthLabel).toHaveText(/^\d{4}-\d{2}$/);
  const current = (await monthLabel.textContent())!;
  const next = close.getByRole("button", { name: "Next month" });
  const previous = close.getByRole("button", { name: "Previous month" });

  // Every sample expense is dated on or before today, so the current month
  // still has the partner's open balance.
  await expect(close.getByText("Open", { exact: true })).toBeVisible();
  await expect(close.getByText("Settled", { exact: true })).toHaveCount(0);
  await expect(close.getByText(`${PARTNER} owes you`, { exact: true })).toBeVisible();
  await expect(next).toBeDisabled();

  // Sample items are at most 12 days old, so two months back has none.
  await previous.click();
  await previous.click();
  await expect(monthLabel).not.toHaveText(current);
  await expect(close.getByText("Settled", { exact: true })).toBeVisible();
  await expect(close.getByText("Open", { exact: true })).toHaveCount(0);
  await expect(close.getByText("No shared expenses this month.")).toBeVisible();
  await expect(close.getByText("All settled up.")).toBeVisible();
  await expect(next).toBeEnabled();

  await next.click();
  await next.click();
  await expect(monthLabel).toHaveText(current);
  await expect(close.getByText("Open", { exact: true })).toBeVisible();
  await expect(next).toBeDisabled();
});

test.fixme("Me / Home / Everything changes what Activity lists after trying the sample household", async ({ page }) => {
  // Not reachable in the demo yet: the demo passes no households to the
  // switch (src/main.tsx:4303) and resolves the scope with none
  // (src/main.tsx:2553-2559), so the switch never renders there.
  await startSampleHousehold(page);
  await navTo(page, "Activity");

  // Show every date so the check doesn't depend on today's date.
  await page.getByRole("button", { name: /Date range:.*Change/ }).click();
  await page
    .getByRole("group", { name: "Length" })
    .getByRole("button", { name: "All", exact: true })
    .click();

  const scope = page.getByRole("group", { name: "Show money for" });
  const personal = page.getByText("Spinneys", { exact: true });
  const joint = page.getByText("Monthly rent", { exact: true });

  await scope.getByRole("button", { name: "Me", exact: true }).click();
  await expect(personal.first()).toBeVisible();
  await expect(joint).toHaveCount(0);

  await scope.getByRole("button", { name: HOME, exact: true }).click();
  await expect(joint.first()).toBeVisible();
  await expect(personal).toHaveCount(0);

  await scope.getByRole("button", { name: "Everything", exact: true }).click();
  await expect(personal.first()).toBeVisible();
  await expect(joint.first()).toBeVisible();
});

test("Add transaction lists category groups as personal, then the home's own, then shared in", async ({ page }) => {
  await startSampleHousehold(page);

  // Share one personal category so the "shared in" group has something in it.
  await openHouseholdTab(page, "Shared categories");
  const transport = page.getByRole("checkbox", { name: "Transport", exact: true });
  await transport.check();
  await expect(transport).toBeChecked();

  // "N" opens the quick add dialog (its button only shows at phone width).
  await navTo(page, "Activity");
  await page.keyboard.press("n");
  const dialog = topDialog(page);
  await expect(dialog.getByRole("heading", { name: "Add transaction" })).toBeVisible();
  await expect(dialog.getByText(/QUICK ADD/)).toBeVisible();

  // A personal account offers every group (src/householdWorkspaces.ts buildCategoryPickerGroups).
  await dialog
    .locator('select[name="account_id"]')
    .selectOption({ label: "Everyday account (AED)" });

  const category = dialog.locator('select[name="category_id"]');
  const order = [
    "Personal categories",
    `${HOME} · Owned by this household`,
    "Shared from a personal workspace",
  ];
  const groups = category.locator("optgroup");
  await expect(groups.first()).toHaveAttribute("label", order[0]);
  const labels = await groups.evaluateAll((els) =>
    els.map((el) => el.getAttribute("label") ?? ""),
  );
  for (const label of labels) expect(order).toContain(label);
  const positions = labels.map((label) => order.indexOf(label));
  expect(positions).toEqual([...new Set(positions)].sort((a, b) => a - b));
  expect(labels).toContain("Shared from a personal workspace");

  // Only groups with categories are listed.
  for (const label of labels) {
    expect(
      await category.locator(`optgroup[label="${label}"] option`).count(),
    ).toBeGreaterThan(0);
  }
  await expect(
    category.locator('optgroup[label="Shared from a personal workspace"] option', {
      hasText: "Transport",
    }),
  ).toHaveCount(1);
  await expect(
    category.locator('optgroup[label="Personal categories"] option', {
      hasText: "Transport",
    }),
  ).toHaveCount(0);
});
