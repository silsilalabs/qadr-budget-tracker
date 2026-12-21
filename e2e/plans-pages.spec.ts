import { expect, test, type Locator, type Page } from "@playwright/test";
import { enterDemo, navTo, topDialog } from "./demoHelpers";

// Every interaction on the Recurring, Goals and Budgets pages, in demo mode.
// Values are made up. Assertions compare before/after state, never today's date.

const headerAction = (page: Page, name: string) =>
  page.locator("#workspace-heading").getByRole("button", { name, exact: true });

const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function countIn(locator: Locator): Promise<number> {
  return Number(((await locator.textContent()) ?? "").trim());
}

// ---------------------------------------------------------------- Recurring

const scheduleRow = (page: Page, name: string) =>
  page.locator(".recurring-row").filter({ hasText: name });

const occurrenceRow = (page: Page, name: string) =>
  page.locator(".recurring-occ-row").filter({ hasText: name });

const recurringTab = (page: Page, name: string) =>
  page
    .getByRole("tablist", { name: "Recurring views" })
    .getByRole("tab", { name: new RegExp(`^${name}\\b`) });

const statusTab = (page: Page, name: string) =>
  page
    .getByRole("radiogroup", { name: "Schedule status filter" })
    .getByRole("radio", { name: new RegExp(`^${name}\\b`) });

/** Adds a fixed expense schedule that starts today, through the page header. */
async function addExpenseSchedule(page: Page, name: string, amount: string) {
  await headerAction(page, "Add recurring").click();
  const dialog = topDialog(page);
  await expect(
    dialog.getByRole("heading", { name: "Add recurring" }),
  ).toBeVisible();
  await dialog.locator('input[name="name"]').fill(name);
  await dialog.locator('input[name="amount"]').fill(amount);
  await dialog
    .getByRole("button", { name: "Add recurring", exact: true })
    .click();
  await expect(dialog).toBeHidden();
}

test.describe("Recurring page", () => {
  test.beforeEach(async ({ page }) => {
    await enterDemo(page);
    await navTo(page, "Recurring");
  });

  test("switches between the five recurring views", async ({ page }) => {
    const views: [string, RegExp][] = [
      ["Suggestions", /^Recurring suggestions & match reviews/],
      ["Upcoming", /^Intelligent upcoming forecast/],
      ["History", /^Occurrence history/],
      ["Insights", /^30, 60 & 90-day cash flow horizons/],
      ["Schedules", /^Recurring schedules/],
    ];
    await expect(recurringTab(page, "Schedules")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    for (const [tab, heading] of views) {
      await recurringTab(page, tab).click();
      await expect(recurringTab(page, tab)).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await expect(
        page
          .getByRole("tablist", { name: "Recurring views" })
          .locator('[role="tab"][aria-selected="true"]'),
      ).toHaveCount(1);
      await expect(
        page.getByRole("heading", { name: heading }).first(),
      ).toBeVisible();
    }
  });

  test("status, account, type and search filters narrow the schedule list", async ({
    page,
  }) => {
    const accountFilter = page.getByRole("combobox", {
      name: "Filter recurring account",
    });
    const typeFilter = page.getByRole("combobox", {
      name: "Filter recurring type",
    });
    const search = page.getByRole("searchbox", {
      name: "Search recurring schedules",
    });

    // Status tabs
    await statusTab(page, "Paused").click();
    await expect(statusTab(page, "Paused")).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(scheduleRow(page, "Fitness membership")).toBeVisible();
    await expect(scheduleRow(page, "Monthly salary")).toHaveCount(0);
    await statusTab(page, "Active").click();
    await expect(scheduleRow(page, "Fitness membership")).toHaveCount(0);
    await expect(scheduleRow(page, "Monthly salary")).toBeVisible();
    await statusTab(page, "All").click();
    await expect(scheduleRow(page, "Fitness membership")).toBeVisible();

    // Type filter
    await typeFilter.selectOption({ label: "Income" });
    await expect(scheduleRow(page, "Monthly salary")).toBeVisible();
    await expect(scheduleRow(page, "du Home Internet")).toHaveCount(0);
    await typeFilter.selectOption({ label: "Transfer" });
    await expect(scheduleRow(page, "Monthly savings transfer")).toBeVisible();
    await expect(scheduleRow(page, "Monthly salary")).toHaveCount(0);
    await typeFilter.selectOption({ label: "All types" });

    // Account filter matches the source and the destination of a transfer.
    await accountFilter.selectOption({ label: "Rainy day fund (AED)" });
    await expect(scheduleRow(page, "Monthly savings transfer")).toBeVisible();
    await expect(scheduleRow(page, "Monthly salary")).toHaveCount(0);
    await accountFilter.selectOption({ label: "Everyday credit card (AED)" });
    await expect(scheduleRow(page, "Anghami Plus")).toBeVisible();
    await expect(scheduleRow(page, "Monthly savings transfer")).toHaveCount(0);

    // A combination with no match shows the filtered empty state.
    await accountFilter.selectOption({ label: "Cash wallet (AED)" });
    await typeFilter.selectOption({ label: "Transfer" });
    await expect(page.locator(".recurring-row")).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "No schedules match these filters" }),
    ).toBeVisible();

    // Clearing filters and searching by name
    await accountFilter.selectOption({ label: "All accounts" });
    await typeFilter.selectOption({ label: "All types" });
    await search.fill("Anghami");
    await expect(page.locator(".recurring-row")).toHaveCount(1);
    await expect(scheduleRow(page, "Anghami Plus")).toBeVisible();
    await search.fill("");
    await expect(page.locator(".recurring-row").nth(1)).toBeVisible();
  });

  test("adds an income schedule from the page header", async ({ page }) => {
    const schedulesTab = recurringTab(page, "Schedules").locator(".tab-count");
    const before = await countIn(schedulesTab);

    await headerAction(page, "Add recurring").click();
    const dialog = topDialog(page);
    await expect(
      dialog.getByRole("heading", { name: "Add recurring" }),
    ).toBeVisible();
    await dialog.getByRole("radio", { name: /^income$/i }).click();
    await dialog.locator('input[name="name"]').fill("E2E Freelance retainer");
    await dialog.locator('input[name="amount"]').fill("1234.50");
    await dialog
      .locator('select[name="account_id"]')
      .selectOption({ label: "Everyday account (AED)" });
    await dialog
      .locator('select[name="category_id"]')
      .selectOption({ label: "Salary" });
    await dialog.locator('select[name="frequency"]').selectOption("weekly");
    await dialog
      .getByRole("button", { name: "Add recurring", exact: true })
      .click();
    await expect(dialog).toBeHidden();

    await expect(schedulesTab).toHaveText(String(before + 1));
    const row = scheduleRow(page, "E2E Freelance retainer");
    await expect(row).toBeVisible();
    await expect(row).toContainText("Weekly");
    await expect(row).toContainText("+");
    await expect(row).toContainText("1,234.50");

    await page
      .getByRole("combobox", { name: "Filter recurring type" })
      .selectOption({ label: "Income" });
    await expect(row).toBeVisible();
  });

  test("edits a schedule, and cancelling an edit changes nothing", async ({
    page,
  }) => {
    // Opening a row and cancelling keeps it as it was.
    await scheduleRow(page, "Anghami Plus")
      .locator("button.transaction-main")
      .click();
    let dialog = topDialog(page);
    await expect(
      dialog.getByRole("heading", { name: "Edit recurring" }),
    ).toBeVisible();
    await expect(dialog.locator('input[name="name"]')).toHaveValue(
      "Anghami Plus",
    );
    await dialog.locator('input[name="name"]').fill("Should not save");
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(scheduleRow(page, "Should not save")).toHaveCount(0);

    // The pencil opens the same editor and saves.
    await page
      .getByRole("button", { name: "Edit Anghami Plus", exact: true })
      .click();
    dialog = topDialog(page);
    await dialog.locator('input[name="name"]').fill("E2E Music plan");
    await dialog.locator('input[name="amount"]').fill("31.75");
    await dialog
      .getByRole("button", { name: "Save changes", exact: true })
      .click();
    await expect(dialog).toBeHidden();

    await expect(scheduleRow(page, "Anghami Plus")).toHaveCount(0);
    const row = scheduleRow(page, "E2E Music plan");
    await expect(row).toBeVisible();
    await expect(row).toContainText("31.75");
  });

  test("pauses and resumes a schedule from its row", async ({ page }) => {
    const pausedCount = statusTab(page, "Paused").locator(".tab-count");
    const before = await countIn(pausedCount);
    const row = scheduleRow(page, "Anghami Plus");
    await expect(row.getByRole("button", { name: "Mark paid" })).toBeVisible();

    await page
      .getByRole("button", { name: "Pause Anghami Plus", exact: true })
      .click();
    await expect(row.locator(".status-pill")).toHaveText("Paused");
    await expect(pausedCount).toHaveText(String(before + 1));
    await expect(row.getByRole("button", { name: "Mark paid" })).toHaveCount(0);
    await statusTab(page, "Paused").click();
    await expect(row).toBeVisible();

    await page
      .getByRole("button", { name: "Resume Anghami Plus", exact: true })
      .click();
    await expect(pausedCount).toHaveText(String(before));
    await expect(row).toHaveCount(0); // no longer under the Paused filter
    await statusTab(page, "All").click();
    await expect(row.locator(".status-pill")).not.toHaveText("Paused");
    await expect(row.getByRole("button", { name: "Mark paid" })).toBeVisible();
  });

  test("marks an upcoming occurrence paid, then unlinks it", async ({
    page,
  }) => {
    const name = "E2E Water delivery";
    await addExpenseSchedule(page, name, "45.00");
    const historyCount = recurringTab(page, "History").locator(".tab-count");
    const before = await countIn(historyCount);

    await recurringTab(page, "Upcoming").click();
    const row = occurrenceRow(page, name).first();
    await row.getByRole("button", { name: "Mark paid" }).click();
    const confirm = topDialog(page);
    await expect(confirm.getByRole("heading", { name })).toBeVisible();
    await expect(confirm.locator('input[name="payee"]')).toHaveValue(name);
    await confirm
      .getByRole("button", { name: "Confirm & record", exact: true })
      .click();
    await expect(confirm).toBeHidden();

    const unlink = row.getByRole("button", {
      name: new RegExp(`^Unlink ${escapeRegExp(name)} on `),
    });
    await expect(unlink).toBeVisible();
    await expect(historyCount).toHaveText(String(before + 1));

    await recurringTab(page, "History").click();
    await expect(
      page.locator(".history-row").filter({ hasText: name }),
    ).toHaveCount(1);

    await recurringTab(page, "Upcoming").click();
    await unlink.click();
    await expect(historyCount).toHaveText(String(before));
    await expect(row.getByRole("button", { name: "Mark paid" })).toBeVisible();
  });

  test("upcoming horizon and calendar views, with confirm and unlink from a calendar chip", async ({
    page,
  }) => {
    const name = "E2E Parking permit";
    await addExpenseSchedule(page, name, "60.00");
    await recurringTab(page, "Upcoming").click();

    // Horizon tabs
    const horizon = page.getByRole("radiogroup", { name: "Forecast horizon" });
    await expect(horizon.getByRole("radio", { name: "30 days" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await horizon.getByRole("radio", { name: "90 days" }).click();
    await expect(horizon.getByRole("radio", { name: "90 days" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(horizon.getByRole("radio", { name: "30 days" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    await expect(page.getByText(/for the next 90 days/)).toBeVisible();
    await horizon.getByRole("radio", { name: "60 days" }).click();
    await expect(page.getByText(/for the next 60 days/)).toBeVisible();

    // Calendar view
    const mode = page.getByRole("radiogroup", { name: "Upcoming view mode" });
    await mode.getByRole("radio", { name: "Calendar", exact: true }).click();
    await expect(horizon).toHaveCount(0);
    await expect(page.getByText(/scheduled in month/)).toBeVisible();

    const chip = page.locator(".calendar-chip").filter({ hasText: name });
    await expect(chip).toHaveCount(1);
    await chip.click();
    const confirm = topDialog(page);
    await expect(confirm.getByRole("heading", { name })).toBeVisible();
    await confirm
      .getByRole("button", { name: "Confirm & record", exact: true })
      .click();
    await expect(confirm).toBeHidden();
    await expect(chip).toHaveAttribute("title", /click to unlink/);

    // Unlinking from the calendar asks first; Cancel keeps the link.
    await chip.click();
    let ask = page.getByRole("alertdialog", { name: `Unlink ${name}?` });
    await ask.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(ask).toBeHidden();
    await expect(chip).toHaveAttribute("title", /click to unlink/);
    await chip.click();
    ask = page.getByRole("alertdialog", { name: `Unlink ${name}?` });
    await ask.getByRole("button", { name: "Unlink", exact: true }).click();
    await expect(ask).toBeHidden();
    await expect(chip).not.toHaveAttribute("title", /click to unlink/);

    // Calendar month navigation
    const trigger = page.getByRole("button", {
      name: /^Calendar month: .*Change$/,
    });
    const initial = await trigger.getAttribute("aria-label");
    await page.getByRole("button", { name: "Next month", exact: true }).click();
    await expect(trigger).not.toHaveAttribute("aria-label", initial!);
    await page.getByRole("button", { name: "This month", exact: true }).click();
    await expect(trigger).toHaveAttribute("aria-label", initial!);
    await expect(chip).toHaveCount(1);
    await page
      .getByRole("button", { name: "Previous month", exact: true })
      .click();
    await expect(trigger).not.toHaveAttribute("aria-label", initial!);

    await mode.getByRole("radio", { name: "Chronological", exact: true }).click();
    await expect(page.locator(".calendar-grid")).toHaveCount(0);
    await expect(occurrenceRow(page, name).first()).toBeVisible();
  });

  test("deletes a schedule only after confirming", async ({ page }) => {
    const schedulesTab = recurringTab(page, "Schedules").locator(".tab-count");
    const before = await countIn(schedulesTab);
    const deleteButton = page.getByRole("button", {
      name: "Delete Anghami Plus",
      exact: true,
    });

    await deleteButton.click();
    let ask = page.getByRole("alertdialog", {
      name: "Delete this recurring schedule?",
    });
    await expect(ask).toContainText(
      "Past recorded transactions will stay in your ledger.",
    );
    await ask.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(ask).toBeHidden();
    await expect(scheduleRow(page, "Anghami Plus")).toBeVisible();
    await expect(schedulesTab).toHaveText(String(before));

    await deleteButton.click();
    ask = page.getByRole("alertdialog", {
      name: "Delete this recurring schedule?",
    });
    await ask
      .getByRole("button", { name: "Delete recurring schedule", exact: true })
      .click();
    await expect(ask).toBeHidden();
    await expect(scheduleRow(page, "Anghami Plus")).toHaveCount(0);
    await expect(schedulesTab).toHaveText(String(before - 1));
  });

  test("automation preferences open, change reconciliation mode and close", async ({
    page,
  }) => {
    const toggle = page.getByRole("button", { name: "Automation preferences" });
    await toggle.click();
    const panel = page.locator(".automation-settings-card");
    await expect(panel).toContainText("Recurring Automation Preferences");

    const mode = panel.getByLabel(/^\s*Transaction reconciliation mode/);
    const reconcile = panel.getByRole("button", {
      name: "Reconcile transactions now",
    });
    await expect(mode).toHaveValue("auto");
    await expect(reconcile).toBeEnabled();
    await mode.selectOption("off");
    await expect(mode).toHaveValue("off");
    await expect(reconcile).toBeDisabled();
    await mode.selectOption("review");
    await expect(mode).toHaveValue("review");
    await expect(reconcile).toBeEnabled();

    const detect = panel.getByLabel(/^\s*Automatic pattern detection/);
    await detect.selectOption("off");
    await expect(detect).toHaveValue("off");

    await panel.getByRole("button", { name: "Close preferences" }).click();
    await expect(panel).toHaveCount(0);
    // The choices stick when the panel is opened again.
    await toggle.click();
    await expect(
      panel.getByLabel(/^\s*Transaction reconciliation mode/),
    ).toHaveValue("review");
    await expect(panel.getByLabel(/^\s*Automatic pattern detection/)).toHaveValue(
      "off",
    );
  });
});

// -------------------------------------------------------------------- Goals

const goalCard = (page: Page, name: string) =>
  page.locator(".goal-card").filter({ hasText: name });

const goalStatusTab = (page: Page, name: string) =>
  page
    .getByRole("radiogroup", { name: "Filter goals by status" })
    .getByRole("radio", { name, exact: true });

/** Adds a savings goal with no saved amount yet. */
async function addGoal(page: Page, name: string, target: string) {
  await headerAction(page, "Add goal").click();
  const dialog = topDialog(page);
  await dialog.getByLabel(/^\s*Goal name/).fill(name);
  await dialog.getByLabel(/^\s*Target amount/).fill(target);
  await dialog.getByRole("button", { name: "Save goal", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(goalCard(page, name)).toBeVisible();
}

test.describe("Goals page", () => {
  test.beforeEach(async ({ page }) => {
    await enterDemo(page);
    await navTo(page, "Goals");
  });

  test("adds a sinking fund with a colour, then filters by type and status", async ({
    page,
  }) => {
    const name = "E2E Laptop fund";
    await headerAction(page, "Add goal").click();
    const dialog = topDialog(page);
    await expect(
      dialog.getByRole("heading", { name: "New goal" }),
    ).toBeVisible();
    await dialog.getByLabel(/^\s*Goal name/).fill(name);
    await dialog
      .getByLabel(/^\s*Goal type/)
      .selectOption({ label: "Sinking fund" });
    await dialog.getByLabel(/^\s*Target amount/).fill("4800");
    await dialog
      .getByLabel(/^\s*Linked account/)
      .selectOption({ label: "Rainy day fund (AED)" });
    const swatch = dialog.getByRole("button", { name: "Select color #696198" });
    await swatch.click();
    await expect(swatch).toHaveAttribute("aria-pressed", "true");
    await expect(
      dialog.getByRole("button", { name: "Select color #1d5b48" }),
    ).toHaveAttribute("aria-pressed", "false");
    await dialog
      .getByRole("button", { name: "Save goal", exact: true })
      .click();
    await expect(dialog).toBeHidden();

    const card = goalCard(page, name);
    await expect(card).toBeVisible();
    await expect(card.locator(".goal-kind-pill")).toHaveText("Sinking fund");
    await expect(card).toContainText("Linked to Rainy day fund");
    await expect(card.locator(".goal-pct")).toHaveText("0%");

    const typeFilter = page.getByRole("combobox", {
      name: "Filter by goal type",
    });
    await typeFilter.selectOption({ label: "Sinking funds" });
    await expect(card).toBeVisible();
    await expect(goalCard(page, "Emergency reserve")).toHaveCount(0);
    await typeFilter.selectOption({ label: "Savings goals" });
    await expect(card).toHaveCount(0);
    await expect(goalCard(page, "Emergency reserve")).toBeVisible();
    await typeFilter.selectOption({ label: "All types" });

    await goalStatusTab(page, "Completed").click();
    await expect(goalStatusTab(page, "Completed")).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(goalCard(page, "Eid getaway")).toBeVisible();
    await expect(card).toHaveCount(0);
    await goalStatusTab(page, "Active").click();
    await expect(card).toBeVisible();
    await expect(goalCard(page, "Eid getaway")).toHaveCount(0);
    await goalStatusTab(page, "Paused").click();
    await expect(
      page.getByRole("heading", { name: "No goals match these filters" }),
    ).toBeVisible();
    await goalStatusTab(page, "All").click();
    await expect(card).toBeVisible();
  });

  test("edits a goal's name and target", async ({ page }) => {
    await addGoal(page, "E2E Bike savings", "2000");
    await page
      .getByRole("button", { name: "Edit E2E Bike savings", exact: true })
      .click();
    const dialog = topDialog(page);
    await expect(
      dialog.getByRole("heading", { name: "Edit goal" }),
    ).toBeVisible();
    await expect(dialog.getByLabel(/^\s*Goal name/)).toHaveValue(
      "E2E Bike savings",
    );
    await expect(dialog.getByLabel(/^\s*Target amount/)).toHaveValue("2000.00");
    await dialog.getByLabel(/^\s*Goal name/).fill("E2E Cargo bike");
    await dialog.getByLabel(/^\s*Target amount/).fill("3600");
    await dialog.getByLabel(/^\s*Current saved/).fill("900");
    await dialog
      .getByRole("button", { name: "Save goal", exact: true })
      .click();
    await expect(dialog).toBeHidden();

    await expect(goalCard(page, "E2E Bike savings")).toHaveCount(0);
    const card = goalCard(page, "E2E Cargo bike");
    await expect(card).toContainText("3,600.00");
    await expect(card.locator(".goal-pct")).toHaveText("25%");
  });

  test("pauses a goal and marks it completed from its editor", async ({
    page,
  }) => {
    const name = "E2E Camera body";
    await addGoal(page, name, "1500");
    const activeStat = page
      .locator(".goals-stats .stat")
      .filter({ hasText: "Active goals" })
      .locator("h2");
    const activeBefore = await countIn(activeStat);

    await page
      .getByRole("button", { name: `Edit ${name}`, exact: true })
      .click();
    let dialog = topDialog(page);
    await dialog.getByLabel(/^\s*Status/).selectOption("paused");
    await dialog
      .getByRole("button", { name: "Save goal", exact: true })
      .click();
    await expect(dialog).toBeHidden();

    const card = goalCard(page, name);
    await expect(card).toHaveClass(/\bpaused\b/);
    await expect(card.locator(".goal-health-pill")).toHaveText("Paused");
    await expect(activeStat).toHaveText(String(activeBefore - 1));
    await goalStatusTab(page, "Paused").click();
    await expect(card).toBeVisible();
    await goalStatusTab(page, "Active").click();
    await expect(card).toHaveCount(0);
    await goalStatusTab(page, "All").click();

    await page
      .getByRole("button", { name: `Edit ${name}`, exact: true })
      .click();
    dialog = topDialog(page);
    await expect(dialog.getByLabel(/^\s*Status/)).toHaveValue("paused");
    await dialog.getByLabel(/^\s*Status/).selectOption("completed");
    await dialog
      .getByRole("button", { name: "Save goal", exact: true })
      .click();
    await expect(dialog).toBeHidden();
    await goalStatusTab(page, "Completed").click();
    await expect(card).toBeVisible();
    await expect(card).toHaveClass(/\bcompleted\b/);
  });

  test("contributes with a ledger transfer between two accounts, then removes the entry", async ({
    page,
  }) => {
    const name = "E2E Sofa fund";
    await addGoal(page, name, "1000");
    const card = goalCard(page, name);
    await expect(card.locator(".goal-pct")).toHaveText("0%");

    await card.getByRole("button", { name: "Contribute", exact: true }).click();
    const dialog = topDialog(page);
    await expect(
      dialog.getByRole("heading", { name: "Contribute or withdraw" }),
    ).toBeVisible();
    await expect(
      dialog.getByRole("radio", { name: "Contribute" }),
    ).toHaveAttribute("aria-checked", "true");
    await dialog.getByLabel(/^\s*Amount/).fill("250");
    await dialog.getByLabel(/^\s*Notes/).fill("E2E first top-up");
    await dialog
      .getByRole("checkbox", {
        name: /Also record a transaction in your ledger/,
      })
      .check();
    await expect(dialog.getByLabel(/^\s*Transaction type/)).toHaveValue(
      "transfer",
    );
    await dialog
      .getByLabel(/^\s*From account/)
      .selectOption({ label: "Everyday account (AED)" });
    await dialog
      .getByLabel(/^\s*To account/)
      .selectOption({ label: "Rainy day fund (AED)" });
    await dialog
      .getByRole("button", { name: "Add contribution", exact: true })
      .click();
    await expect(dialog).toBeHidden();
    await expect(card.locator(".goal-pct")).toHaveText("25%");

    // The transfer was recorded in Activity under the goal's name.
    await navTo(page, "Activity");
    await expect(
      page.getByRole("button", { name: `Edit ${name}`, exact: true }).first(),
    ).toBeVisible();

    await navTo(page, "Goals");
    await card.getByRole("button", { name: /show activity \(1\)/i }).click();
    await expect(card.locator(".goal-history-list li")).toHaveCount(1);
    await expect(card.locator(".goal-history-list")).toContainText(
      "E2E first top-up",
    );
    await card
      .getByRole("button", { name: "Remove contribution entry" })
      .click();
    await page
      .getByRole("alertdialog", { name: "Remove this entry?" })
      .getByRole("button", { name: "Remove entry", exact: true })
      .click();
    await expect(card.locator(".goal-pct")).toHaveText("0%");
    await expect(card.locator(".goal-history-list")).toHaveCount(0);
  });

  test("contributes as an expense from one account with a category", async ({
    page,
  }) => {
    const name = "E2E Gift pot";
    await addGoal(page, name, "400");
    const card = goalCard(page, name);
    await card.getByRole("button", { name: "Contribute", exact: true }).click();
    const dialog = topDialog(page);
    await dialog.getByLabel(/^\s*Amount/).fill("100");
    await dialog
      .getByRole("checkbox", {
        name: /Also record a transaction in your ledger/,
      })
      .check();
    await dialog.getByLabel(/^\s*Transaction type/).selectOption("expense");
    await expect(dialog.getByLabel(/^\s*To account/)).toHaveCount(0);
    await dialog.getByLabel(/^\s*Account/).selectOption({ label: "Cash wallet (AED)" });
    await dialog.getByLabel(/^\s*Category/).selectOption({ label: "Shopping" });
    await dialog
      .getByRole("button", { name: "Add contribution", exact: true })
      .click();
    await expect(dialog).toBeHidden();
    await expect(card.locator(".goal-pct")).toHaveText("25%");
  });

  test("withdrawing more than the saved balance is refused, a smaller withdrawal lowers the saved amount", async ({
    page,
  }) => {
    const card = goalCard(page, "Annual car insurance & registration");
    const saved = card.locator(".goal-amounts strong");
    const savedBefore = (await saved.textContent()) ?? "";

    await card.getByRole("button", { name: "Contribute", exact: true }).click();
    const dialog = topDialog(page);
    await dialog.getByRole("radio", { name: "Withdraw" }).click();
    await expect(dialog.getByRole("radio", { name: "Withdraw" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await dialog.getByLabel(/^\s*Amount/).fill("999999");
    await dialog
      .getByRole("button", { name: "Record withdrawal", exact: true })
      .click();
    await expect(dialog.getByRole("alert")).toHaveText(
      "Cannot withdraw more than the goal's current balance.",
    );
    await expect(dialog).toBeVisible();

    await dialog.getByLabel(/^\s*Amount/).fill("10");
    await dialog
      .getByRole("button", { name: "Record withdrawal", exact: true })
      .click();
    await expect(dialog).toBeHidden();
    await expect(saved).not.toHaveText(savedBefore);
    await card.getByRole("button", { name: /show activity/i }).click();
    await expect(
      card.locator(".goal-history-list .terracotta-text").first(),
    ).toContainText("10.00");
  });

  test("closing the contribution dialog records nothing", async ({ page }) => {
    const name = "E2E Spare goal";
    await addGoal(page, name, "500");
    const card = goalCard(page, name);
    await card.getByRole("button", { name: "Contribute", exact: true }).click();
    const dialog = topDialog(page);
    await dialog.getByLabel(/^\s*Amount/).fill("50");
    await dialog.getByRole("button", { name: "Close dialog" }).click();
    await expect(dialog).toBeHidden();
    await expect(card.locator(".goal-pct")).toHaveText("0%");
    await expect(
      card.getByRole("button", { name: /show activity/i }),
    ).toHaveCount(0);
  });

  test("deletes a goal only after confirming", async ({ page }) => {
    const name = "E2E Old plan";
    await addGoal(page, name, "750");
    const deleteButton = page.getByRole("button", {
      name: `Delete ${name}`,
      exact: true,
    });

    await deleteButton.click();
    let ask = page.getByRole("alertdialog", { name: "Delete goal?" });
    await expect(ask).toContainText(name);
    await ask.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(ask).toBeHidden();
    await expect(goalCard(page, name)).toBeVisible();

    await deleteButton.click();
    ask = page.getByRole("alertdialog", { name: "Delete goal?" });
    await ask.getByRole("button", { name: "Delete goal", exact: true }).click();
    await expect(ask).toBeHidden();
    await expect(goalCard(page, name)).toHaveCount(0);
  });
});

// ------------------------------------------------------------------ Budgets

const allBudgetsPanel = (page: Page) =>
  page.locator("section.panel").filter({
    has: page.getByRole("heading", { name: "All budgets", exact: true }),
  });

const allBudgetsRow = (page: Page, category: string) =>
  allBudgetsPanel(page)
    .locator(".category-item")
    .filter({ has: page.getByText(category, { exact: true }) });

test.describe("Budgets page", () => {
  test.beforeEach(async ({ page }) => {
    await enterDemo(page);
    await navTo(page, "Budgets");
  });

  test("adds a budget for a category that has none", async ({ page }) => {
    const count = allBudgetsPanel(page).locator(".panel-heading .count");
    const before = await countIn(count);
    await expect(allBudgetsRow(page, "Salary")).toHaveCount(0);

    await headerAction(page, "Add budget").click();
    const dialog = topDialog(page);
    await expect(
      dialog.getByRole("heading", { name: "Add budget" }),
    ).toBeVisible();
    await dialog.getByLabel(/^\s*Category/).selectOption({ label: "Salary" });
    await dialog.getByLabel(/^\s*Monthly limit/).fill("1357");
    await expect(
      dialog.getByRole("checkbox", {
        name: /Repeat every month with no end date/,
      }),
    ).toBeChecked();
    await dialog
      .getByRole("button", { name: "Save budget", exact: true })
      .click();
    await expect(dialog).toBeHidden();

    await expect(count).toHaveText(String(before + 1));
    await expect(allBudgetsRow(page, "Salary")).toContainText("1,357.00");
  });

  test("a clashing budget for an already budgeted category is refused", async ({
    page,
  }) => {
    await headerAction(page, "Add budget").click();
    const dialog = topDialog(page);
    await dialog.getByLabel(/^\s*Category/).selectOption({ label: "Groceries" });
    await dialog.getByLabel(/^\s*Monthly limit/).fill("10");
    await dialog
      .getByRole("button", { name: "Save budget", exact: true })
      .click();
    await expect(dialog.getByRole("alert")).toContainText(
      "This category already has a budget",
    );
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(dialog).toBeHidden();
  });

  test("edits a budget's monthly limit", async ({ page }) => {
    const row = allBudgetsRow(page, "Groceries");
    await expect(row).toContainText("1,500.00");

    await page
      .getByRole("button", { name: /^Edit Groceries budget / })
      .first()
      .click();
    const dialog = topDialog(page);
    await expect(
      dialog.getByRole("heading", { name: "Edit budget" }),
    ).toBeVisible();
    await expect(dialog.getByLabel(/^\s*Category/)).toHaveValue("groceries");
    await dialog.getByLabel(/^\s*Monthly limit/).fill("1234");
    await dialog
      .getByRole("button", { name: "Save budget", exact: true })
      .click();
    await expect(dialog).toBeHidden();

    await expect(row).toContainText("1,234.00");
    await expect(row).not.toContainText("1,500.00");
  });

  test("deletes a budget only after confirming", async ({ page }) => {
    const count = allBudgetsPanel(page).locator(".panel-heading .count");
    const before = await countIn(count);
    const deleteButton = page
      .getByRole("button", { name: /^Delete Transport budget / })
      .first();

    await deleteButton.click();
    let ask = page.getByRole("alertdialog", { name: "Delete this budget?" });
    await expect(ask).toContainText("Your transactions are not affected.");
    await ask.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(ask).toBeHidden();
    await expect(allBudgetsRow(page, "Transport")).toHaveCount(1);

    await deleteButton.click();
    ask = page.getByRole("alertdialog", { name: "Delete this budget?" });
    await ask
      .getByRole("button", { name: "Delete budget", exact: true })
      .click();
    await expect(ask).toBeHidden();
    await expect(allBudgetsRow(page, "Transport")).toHaveCount(0);
    await expect(count).toHaveText(String(before - 1));
  });

  test("steps between budget months and jumps back to this month", async ({
    page,
  }) => {
    const trigger = page.getByRole("button", {
      name: /^Budget month: .*Change$/,
    });
    const monthHeading = page
      .locator(".budget-grid > section.panel")
      .first()
      .locator(".panel-heading h2");
    const initialLabel = await trigger.getAttribute("aria-label");
    const initialHeading = await monthHeading.textContent();
    await expect(
      page.getByRole("button", { name: "This month", exact: true }),
    ).toHaveCount(0);

    await page.getByRole("button", { name: "Next month", exact: true }).click();
    await expect(trigger).not.toHaveAttribute("aria-label", initialLabel!);
    await expect(monthHeading).not.toHaveText(initialHeading!);
    // Open-ended demo budgets repeat into the next month.
    await expect(
      page.getByRole("progressbar", { name: "Groceries budget used", exact: true }),
    ).toBeVisible();

    await page.getByRole("button", { name: "This month", exact: true }).click();
    await expect(trigger).toHaveAttribute("aria-label", initialLabel!);
    await expect(monthHeading).toHaveText(initialHeading!);

    await page
      .getByRole("button", { name: "Previous month", exact: true })
      .click();
    await expect(trigger).not.toHaveAttribute("aria-label", initialLabel!);
    await page.getByRole("button", { name: "Next month", exact: true }).click();
    await expect(trigger).toHaveAttribute("aria-label", initialLabel!);
  });
});
