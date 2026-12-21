import { expect, test, type Page } from "@playwright/test";
import { enterDemo, navTo, topDialog } from "./demoHelpers";
import { openHouseholdTab } from "./householdTabs";
import { nthSelect, selectField } from "./selectField";

// The demo's household (src/demoHousehold.ts demoSampleHousehold): "Our flat",
// you and a made-up partner (sam@example.com), split between members. It is
// there as soon as the demo opens. This month you owe Sam; last month is settled.
const HOME = "Our flat";
const PARTNER = "sam@example.com";

/** Opens the web demo, which starts with the sample household. */
async function startSampleHousehold(page: Page) {
  await enterDemo(page);
  await openHouseholdTab(page, "Members");
  await expect(
    page.locator(".household-card-title").getByText(HOME, { exact: true }),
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
            new RegExp(`^You owe ${PARTNER.replace(/\./g, "\\.")} `),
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
          selectField(page, `Role for ${PARTNER}`),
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

  // The household's own budgets are already marked as shared in on Budgets.
  await navTo(page, "Budgets");
  await expect(page.getByRole("button", { name: /^Edit Groceries budget / }).first()).toBeVisible();
  const sharedIn = page.getByText("Shared-in", { exact: true });
  const ownedCount = await sharedIn.count();
  await openHouseholdTab(page, "Shared budgets");

  await groceries.check();
  await expect(groceries).toBeChecked();
  await expect(row.getByText("Shared", { exact: true })).toBeVisible();

  // The month close lists the household's shared budgets.
  await openHouseholdTab(page, "Shared expenses");
  const close = monthClosePanel(page);
  // Section labels are hidden on wide screens; the label is still there for narrow ones.
  await expect(close.getByText("Shared budgets", { exact: true })).toBeAttached();
  await expect(close.getByText("Groceries", { exact: true })).toBeVisible();

  // The Budgets page marks it as shared in.
  await navTo(page, "Budgets");
  await expect(sharedIn).toHaveCount(ownedCount + 1);

  // Unsharing takes it back out everywhere.
  await openHouseholdTab(page, "Shared budgets");
  await expect(groceries).toBeChecked();
  await groceries.uncheck();
  await expect(groceries).not.toBeChecked();
  await expect(row.getByText("Shared", { exact: true })).toHaveCount(0);

  // The household's own budgets stay in the month close; Groceries leaves it.
  await openHouseholdTab(page, "Shared expenses");
  await expect(monthClosePanel(page).getByText("Home groceries", { exact: true })).toBeVisible();
  await expect(monthClosePanel(page).getByText("Groceries", { exact: true })).toHaveCount(0);

  await navTo(page, "Budgets");
  await expect(sharedIn).toHaveCount(ownedCount);
});

test("Shared budgets: editing a shared budget's limit keeps it shared with the household", async ({ page }) => {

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

test("Settle up: opening it and recording a settlement lists the settle-up", async ({ page }) => {
  // This month the demo user owes the partner, so Settle up is offered.
  await startSampleHousehold(page);
  await openHouseholdTab(page, "Shared expenses");
  const panel = sharedExpensesPanel(page);
  const paid = panel.getByText(`You paid ${PARTNER}`, { exact: true });
  await expect(paid).toHaveCount(1);

  await panel.getByRole("button", { name: "Settle up", exact: true }).click();
  const form = panel.locator(".household-leave-panel");
  await expect(form.getByRole("button", { name: "Record settle-up" })).toBeVisible();
  await form.getByLabel("Amount (AED)").fill("5");
  await nthSelect(form).selectOption({ label: PARTNER });
  await form.getByRole("button", { name: "Record settle-up" }).click();

  await expect(form).toHaveCount(0);
  await expect(paid).toHaveCount(2);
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

  // This month you still owe the partner.
  await expect(close.getByText("Open", { exact: true })).toBeVisible();
  await expect(close.getByText("Settled", { exact: true })).toHaveCount(0);
  await expect(close.getByText(`You owe ${PARTNER}`, { exact: true })).toBeVisible();
  await expect(next).toBeDisabled();

  // Last month has shared expenses and was settled up.
  await previous.click();
  await expect(close.getByText("Settled", { exact: true })).toBeVisible();
  await expect(close.getByText("No shared expenses this month.")).toHaveCount(0);

  // The sample goes back one month, so two months back has nothing.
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

test("Me / Home / Everything changes what Activity lists in the demo", async ({ page }) => {
  await enterDemo(page);
  await navTo(page, "Activity");

  // Show every date so the check doesn't depend on today's date.
  await page.getByRole("button", { name: /Date range:.*Change/ }).click();
  await page
    .getByRole("group", { name: "Length" })
    .getByRole("button", { name: "All", exact: true })
    .click();

  const scope = page.getByRole("radiogroup", { name: "Show money for" });
  const personal = page.getByText("Spinneys", { exact: true });
  const joint = page.getByText("Monthly rent", { exact: true });

  await scope.getByRole("radio", { name: "Me", exact: true }).click();
  await expect(personal.first()).toBeVisible();
  await expect(joint).toHaveCount(0);

  await scope.getByRole("radio", { name: HOME, exact: true }).click();
  await expect(joint.first()).toBeVisible();
  await expect(personal).toHaveCount(0);

  await scope.getByRole("radio", { name: "Everything", exact: true }).click();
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
  // Each choice names its group under it; groups keep their order.
  const trigger = dialog.locator('.sifr-select:has(select[name="category_id"]) button');
  await trigger.evaluate((btn) => {
    const log: string[] = [];
    (window as unknown as { __diag: string[] }).__diag = log;
    const t0 = performance.now();
    new MutationObserver(() =>
      log.push(`${Math.round(performance.now() - t0)}ms expanded=${btn.getAttribute("aria-expanded")} pops=${document.querySelectorAll(".sl-listbox-popover").length} inDialog=${!!btn.closest("dialog")?.querySelector(".sl-listbox-popover")}`),
    ).observe(btn, { attributes: true, attributeFilter: ["aria-expanded"] });
    for (const type of ["pointerdown", "pointerup", "click", "focusout", "scroll", "keydown"])
      document.addEventListener(type, (e) => log.push(`${Math.round(performance.now() - t0)}ms ${type} on ${(e.target as Element)?.tagName}.${String((e.target as Element)?.className ?? "").slice(0, 30)}`), true);
  });
  await trigger.click();
  const choices = page.getByRole("listbox").getByRole("option");
  await page.waitForTimeout(500);
  console.log("DIAGLOG", await page.evaluate(() => (window as unknown as { __diag: string[] }).__diag.join(" | ")));
  console.log("DIAGDIALOG", await dialog.evaluate((d) => `${d.tagName} open=${(d as HTMLDialogElement).open} modal=${d.matches(":modal")}`));
  console.log(
    "DIAG",
    await page.evaluate(() => {
      const lb = document.querySelector('[role="listbox"]');
      if (!lb)
        return `no listbox; popovers=${document.querySelectorAll(".sl-listbox-popover").length}; expanded=${document.querySelector('.sifr-select button[aria-expanded]')?.getAttribute("aria-expanded")}`;
      const chain: string[] = [];
      let el: Element | null = lb;
      while (el) {
        const s = getComputedStyle(el);
        chain.push(`${el.tagName}.${String(el.className).slice(0, 40)}${el.getAttribute("aria-hidden") ? "[aria-hidden]" : ""}${(el as HTMLElement).inert ? "[inert]" : ""} ${s.display}/${s.visibility}`);
        el = el.parentElement;
      }
      return chain.join(" < ");
    }),
  );
  await expect(choices.first()).toBeVisible();
  const descriptions = await choices.locator(".sl-listbox-option__desc").allTextContents();
  const labels = [...new Set(descriptions.map((d) => d.trim()))];
  expect(labels[0]).toBe(order[0]);
  for (const label of labels) expect(order).toContain(label);
  const positions = labels.map((label) => order.indexOf(label));
  expect(positions).toEqual([...new Set(positions)].sort((a, b) => a - b));
  expect(labels).toContain("Shared from a personal workspace");
  await expect(
    choices.filter({ hasText: "Shared from a personal workspace" }).filter({ hasText: "Transport" }),
  ).toHaveCount(1);
  await expect(
    choices.filter({ hasText: "Personal categories" }).filter({ hasText: "Transport" }),
  ).toHaveCount(0);
});
