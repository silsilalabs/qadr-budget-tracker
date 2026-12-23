import { expect, test, type Page } from "@playwright/test";
import { enterDemo, navTo, topDialog } from "./demoHelpers";
import { selectField } from "./selectField";

/**
 * Web interactions on Accounts, Settings, Profile, Insights and Help that the
 * other specs don't cover. Every test starts from a fresh demo workspace.
 */

const sidebar = (page: Page) => page.locator("aside");
const main = (page: Page) => page.locator("main");

async function openSettings(page: Page) {
  await sidebar(page).getByRole("button", { name: "Settings", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Settings", exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

// Demo mode starts in the compact layout: one row per account.
const accountRow = (page: Page, name: string) =>
  page.locator(".compact-row.accounts").filter({ hasText: name });

test.describe("Accounts page", () => {
  test("deleting an account needs the typed phrase, can be cancelled during the countdown, then removes it", async ({
    page,
  }) => {
    await enterDemo(page);
    await navTo(page, "Accounts");
    await expect(page.getByRole("heading", { level: 1, name: "Accounts" })).toBeVisible();

    await page.getByRole("button", { name: "Delete Cash wallet", exact: true }).click();
    const confirm = page.getByRole("alertdialog", { name: "Delete Cash wallet?" });
    await expect(confirm).toBeVisible();
    await expect(confirm).toContainText("This can't be undone.");
    const deleteButton = confirm.getByRole("button", { name: "Delete account", exact: true });
    const phrase = confirm.getByRole("textbox");
    await expect(deleteButton).toBeDisabled();

    // Case matters, so a near miss keeps the button off.
    await phrase.fill("delete account cash wallet");
    await expect(deleteButton).toBeDisabled();
    await phrase.fill("Delete account Cash wallet");
    await expect(deleteButton).toBeEnabled();

    // Cancel during the countdown stops it and keeps the dialog open.
    await deleteButton.click();
    await expect(confirm.getByRole("status")).toContainText("Deleting in");
    await confirm.getByRole("button", { name: /^Cancel/ }).click();
    await expect(confirm.getByRole("status")).toHaveCount(0);
    await expect(phrase).toBeEnabled();
    await expect(confirm).toBeVisible();

    // Confirm again and let the countdown run out.
    await confirm.getByRole("button", { name: "Delete account", exact: true }).click();
    await expect(confirm).toBeHidden({ timeout: 10_000 });
    await expect(accountRow(page, "Cash wallet")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Delete Cash wallet", exact: true })).toHaveCount(0);
    await expect(accountRow(page, "Everyday account")).toBeVisible();
  });

  test("closing the delete dialog keeps the account", async ({ page }) => {
    await enterDemo(page);
    await navTo(page, "Accounts");
    await page.getByRole("button", { name: "Delete Rainy day fund", exact: true }).click();
    const confirm = page.getByRole("alertdialog", { name: "Delete Rainy day fund?" });
    await confirm.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(confirm).toBeHidden();
    await expect(accountRow(page, "Rainy day fund")).toBeVisible();
  });

  test("an account's name opens Activity filtered to that account", async ({ page }) => {
    await enterDemo(page);
    await navTo(page, "Accounts");
    await page.getByTitle("View Cash wallet transactions", { exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Activity" })).toBeVisible();
    await expect(
      sidebar(page).locator("nav").getByRole("button", { name: "Activity", exact: true }),
    ).toHaveAttribute("aria-current", "page");
    await expect(selectField(page, "Filter account")).toHaveValue("cash");
  });

  test("View transactions in an account's right-click menu opens Activity filtered to it", async ({
    page,
  }) => {
    await enterDemo(page);
    await navTo(page, "Accounts");
    await accountRow(page, "Rainy day fund").locator(".compact-name b").click({ button: "right" });
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    await menu.getByRole("menuitem", { name: "View transactions" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Activity" })).toBeVisible();
    await expect(selectField(page, "Filter account")).toHaveValue("savings");
  });

  test("the debt payoff planner opens with the demo liability and switches strategy", async ({
    page,
  }) => {
    await enterDemo(page);
    await navTo(page, "Accounts");
    await page.getByRole("button", { name: "Debt payoff planner" }).click();
    const planner = page.getByRole("dialog", { name: "Payoff simulator" });
    await expect(planner).toBeVisible();

    const include = planner.getByRole("checkbox", { name: "Include Auto Loan", exact: true });
    await expect(include).toBeChecked();
    await expect(planner.getByText("Total selected debt")).toBeVisible();
    // Planner amounts are in the reporting currency, which is AED in the demo.
    await expect(planner.getByLabel("Extra monthly payment (AED)")).toHaveValue("500.00");
    await expect(
      planner.getByRole("columnheader", { name: "Min payment (AED)" }),
    ).toBeVisible();

    const strategy = planner.getByRole("radiogroup", { name: "Payoff strategy" });
    const snowball = strategy.getByRole("radio", { name: "Snowball (smallest balance)" });
    await snowball.click();
    await expect(snowball).toHaveAttribute("aria-checked", "true");
    await expect(
      strategy.getByRole("radio", { name: "Avalanche (highest APR)" }),
    ).toHaveAttribute("aria-checked", "false");

    await include.uncheck();
    await expect(include).not.toBeChecked();

    await planner.getByRole("button", { name: "Close dialog" }).click();
    await expect(planner).toBeHidden();
  });
});

test.describe("Settings", () => {
  test("transaction rules can be added, edited, paused and deleted", async ({ page }) => {
    await enterDemo(page);
    const settings = await openSettings(page);
    await settings.getByRole("button", { name: "Manage rules" }).click();
    await expect(settings).toBeHidden();

    const rules = page.getByRole("dialog", { name: "Transaction rules" });
    await expect(rules).toBeVisible();
    await expect(rules.getByText(/No rules yet/)).toBeVisible();

    // Add
    await rules.getByRole("button", { name: "New rule" }).click();
    await rules.getByLabel("Rule name").fill("Test coffee rule");
    await rules.getByLabel("Pattern").fill("test roastery");
    await selectField(rules, "Set category Optional").selectOption({ label: "Food & dining" });
    await rules.getByLabel("Set payee").fill("Test Roastery");
    await rules.getByRole("button", { name: "Create rule" }).click();

    const added = rules.getByRole("listitem").filter({ hasText: "Test coffee rule" });
    await expect(added).toBeVisible();
    await expect(added).toContainText("P100");
    await expect(added).toContainText("→ Food & dining");
    await expect(added).toContainText("Test Roastery");

    // Edit
    await rules.getByRole("button", { name: "Edit Test coffee rule", exact: true }).click();
    await expect(rules.getByLabel("Rule name")).toHaveValue("Test coffee rule");
    await rules.getByLabel("Rule name").fill("Test cafe rule");
    await rules.getByLabel("Priority").fill("5");
    await rules.getByRole("button", { name: "Save rule" }).click();
    const edited = rules.getByRole("listitem").filter({ hasText: "Test cafe rule" });
    await expect(edited).toContainText("P5");
    await expect(rules.getByText("Test coffee rule")).toHaveCount(0);

    // Pause
    await rules.getByRole("button", { name: "Pause Test cafe rule", exact: true }).click();
    await expect(edited).toContainText("Paused");
    await expect(
      rules.getByRole("button", { name: "Enable Test cafe rule", exact: true }),
    ).toBeVisible();

    // Delete
    await rules.getByRole("button", { name: "Delete Test cafe rule", exact: true }).click();
    const askRule = page.getByRole("alertdialog", { name: "Delete this rule?" });
    await askRule.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(askRule).toBeHidden();
    await expect(rules.getByRole("listitem")).toHaveCount(1);
    await rules.getByRole("button", { name: "Delete Test cafe rule", exact: true }).click();
    await page
      .getByRole("alertdialog", { name: "Delete this rule?" })
      .getByRole("button", { name: "Delete rule", exact: true })
      .click();
    await expect(rules.getByRole("listitem")).toHaveCount(0);
    await expect(rules.getByText(/No rules yet/)).toBeVisible();

    await rules.getByRole("button", { name: "Done", exact: true }).click();
    await expect(rules).toBeHidden();
  });

  test("the Relaxed layout choice switches the accounts list to cards", async ({ page }) => {
    await enterDemo(page);
    await expect(page.locator("html")).toHaveAttribute("data-sifr-density", "compact");

    const settings = await openSettings(page);
    const relaxed = settings.getByRole("radio", { name: /^Relaxed/ });
    await expect(settings.getByRole("radio", { name: /^Compact/ })).toBeChecked();
    // The radio itself is hidden behind its card, so click the card's title.
    await settings.locator("label.density-option").filter({ hasText: "Relaxed" }).click();
    await expect(relaxed).toBeChecked();
    await expect(page.locator("html")).toHaveAttribute("data-sifr-density", "relaxed");
    expect(await page.evaluate(() => localStorage.getItem("qadr-density"))).toBe("relaxed");
    await settings.getByRole("button", { name: "Done", exact: true }).click();
    await expect(settings).toBeHidden();

    await navTo(page, "Accounts");
    await expect(page.locator(".compact-row.accounts")).toHaveCount(0);
    const card = page.locator("article.account-card").filter({ hasText: "Cash wallet" });
    await expect(card).toBeVisible();
    // The card's own View transactions link goes to Activity for that account.
    await card.getByRole("button", { name: "View transactions" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Activity" })).toBeVisible();
    await expect(selectField(page, "Filter account")).toHaveValue("cash");
  });

  test("import history lists an SMS import and undoes it", async ({ page }) => {
    await enterDemo(page);

    let settings = await openSettings(page);
    const history = settings.getByRole("region", { name: "Import history" });
    await expect(history).toBeVisible();
    await expect(history).toContainText("No imports recorded yet.");
    await settings.getByRole("button", { name: "Done", exact: true }).click();
    await expect(settings).toBeHidden();

    await navTo(page, "Activity");
    await page.getByRole("button", { name: /^Import transactions/ }).click();
    await page.getByRole("menuitem", { name: "Bank SMS messages" }).click();
    const sms = topDialog(page);
    await sms
      .getByLabel("Paste SMS")
      .fill(
        "Purchase of AED 21.00 with Debit Card ending 0000 at TEST HISTORY CAFE, DUBAI. Avl Bal is AED 900.00",
      );
    await expect(sms.getByText(/TEST HISTORY CAFE/i)).toBeVisible();
    await sms.getByRole("button", { name: /Import \d+ transaction/i }).click();
    await expect(sms).toBeHidden();
    await expect(main(page).getByText(/TEST HISTORY CAFE/i).first()).toBeVisible();

    settings = await openSettings(page);
    const batches = settings.getByRole("region", { name: "Import history" });
    await expect(batches).toContainText("SMS messages");
    await expect(batches).toContainText("1 imported");
    await batches.getByRole("button", { name: "Review undo" }).click();
    await expect(batches).toContainText("1 will be removed");
    await expect(batches).toContainText(/TEST HISTORY CAFE/i);
    await batches.getByRole("button", { name: "Remove 1 transaction", exact: true }).click();
    await expect(batches.getByRole("button", { name: "Nothing left to undo" })).toBeDisabled();
    await expect(batches).toContainText("1 already deleted");
    await settings.getByRole("button", { name: "Done", exact: true }).click();
    await expect(main(page).getByText(/TEST HISTORY CAFE/i)).toHaveCount(0);
  });
});

test.describe("Profile page", () => {
  test("opens from the sidebar and saves a new display name", async ({ page }) => {
    await enterDemo(page);
    const trigger = sidebar(page).getByRole("button", { name: "Profile", exact: true });
    await trigger.click();
    await expect(page.getByRole("heading", { level: 1, name: "Profile" })).toBeVisible();

    const content = main(page);
    await expect(content.getByRole("heading", { name: "Account overview" })).toBeVisible();
    await expect(content.getByRole("heading", { name: "Demo workspace" })).toBeVisible();
    await expect(content.getByText("Demo mode", { exact: true })).toBeVisible();
    await expect(content.getByText("Main currency", { exact: true })).toBeVisible();
    await expect(content.getByRole("radiogroup", { name: "Monogram accent" })).toBeVisible();

    const save = content.getByRole("button", { name: "Save profile" });
    await expect(save).toBeDisabled();
    const name = content.getByLabel("Display name");
    await name.fill("Test Person");
    await expect(save).toBeEnabled();
    await expect(content.getByRole("button", { name: "Reset", exact: true })).toBeVisible();
    await save.click();

    await expect(content.getByRole("status")).toContainText(
      "Profile updated in your demo workspace.",
    );
    await expect(content.getByRole("heading", { level: 2, name: "Test Person" })).toBeVisible();
    await expect(trigger).toContainText("Test Person");
    await expect(save).toBeDisabled();
  });

  test("Reset drops unsaved edits and Open Settings & Security opens Settings", async ({
    page,
  }) => {
    await enterDemo(page);
    await sidebar(page).getByRole("button", { name: "Profile", exact: true }).click();
    const content = main(page);
    const bio = content.getByLabel("Bio or workspace label");
    await expect(bio).toHaveValue("");
    await bio.fill("Test label");
    await content.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(bio).toHaveValue("");
    await expect(content.getByRole("button", { name: "Reset", exact: true })).toHaveCount(0);

    await content.getByRole("button", { name: "Open Settings & Security" }).click();
    await expect(page.getByRole("dialog", { name: "Settings", exact: true })).toBeVisible();
  });
});

test.describe("Insights page", () => {
  async function openInsights(page: Page) {
    await enterDemo(page);
    await navTo(page, "Insights");
    await expect(page.getByRole("heading", { level: 1, name: "Insights" })).toBeVisible();
  }
  const trigger = (page: Page) =>
    page.getByRole("button", { name: /^Date range: .*\. Change$/ });
  const reportRange = (page: Page) =>
    main(page).locator(".reports-actions > span").first();

  test("the period picker changes the period label and the report's range", async ({
    page,
  }) => {
    await openInsights(page);
    const before = await trigger(page).getAttribute("aria-label");
    const beforeText = (await trigger(page).locator(".period-trigger-text").textContent())!.trim();
    await expect(reportRange(page)).toHaveText(beforeText);

    await trigger(page).click();
    const panel = page.getByRole("dialog", { name: "Choose date range" });
    await expect(panel).toBeVisible();
    await panel.getByRole("button", { name: "12M", exact: true }).click();
    await expect(panel.getByRole("button", { name: "12M", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();

    await expect(trigger(page)).not.toHaveAttribute("aria-label", before!);
    const afterText = (await trigger(page).locator(".period-trigger-text").textContent())!.trim();
    expect(afterText).not.toBe(beforeText);
    await expect(reportRange(page)).toHaveText(afterText);
    await expect(page.getByRole("button", { name: "Previous period" })).toBeEnabled();

    // All time has no steps.
    await trigger(page).click();
    await panel.getByRole("button", { name: "All", exact: true }).click();
    await expect(trigger(page)).toHaveAttribute("aria-label", "Date range: All time. Change");
    await expect(reportRange(page)).toHaveText("All time");
    await expect(page.getByRole("button", { name: "Previous period" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Next period" })).toBeDisabled();
  });

  test("stepping back a month shows This month, which returns to the current month", async ({
    page,
  }) => {
    await openInsights(page);
    const current = await trigger(page).getAttribute("aria-label");
    await expect(page.getByRole("button", { name: "This month", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Previous month" }).click();
    await expect(trigger(page)).not.toHaveAttribute("aria-label", current!);
    await page.getByRole("button", { name: "This month", exact: true }).click();
    await expect(trigger(page)).toHaveAttribute("aria-label", current!);
  });

  test("Export CSV downloads the report", async ({ page }) => {
    await openInsights(page);
    // All time keeps the file's range label independent of today's date.
    await trigger(page).click();
    await page
      .getByRole("dialog", { name: "Choose date range" })
      .getByRole("button", { name: "All", exact: true })
      .click();
    await page.keyboard.press("Escape");

    const exportButton = main(page).getByRole("button", { name: "Export CSV" });
    await expect(exportButton).toBeVisible();
    const downloadEvent = page.waitForEvent("download");
    await exportButton.click();
    const download = await downloadEvent;
    expect(download.suggestedFilename()).toMatch(/-report-\d{4}-\d{2}-\d{2}\.csv$/);
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
    const csv = Buffer.concat(chunks).toString("utf-8").replace(/^﻿/, "");
    expect(csv).toContain("Summary,All time");
    expect(csv).toContain("Metric,Amount (AED)");
    expect(csv).toContain("Net cash flow");
  });

  test("Print / Save PDF calls the browser's print", async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __printCalls: number };
      w.__printCalls = 0;
      window.print = () => {
        w.__printCalls += 1;
      };
    });
    await openInsights(page);
    const print = main(page).getByRole("button", { name: "Print / Save PDF" });
    await expect(print).toBeVisible();
    await print.click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __printCalls: number }).__printCalls))
      .toBe(1);
  });
});

test.describe("Help page", () => {
  const sections = [
    "Getting started",
    "Adding transactions",
    "Keeping things tidy",
    "Planning",
    "Money in other currencies",
    "Privacy & security",
    "Frequently asked questions",
  ];

  test("opens from the sidebar with every section, search and an article view", async ({
    page,
  }) => {
    await enterDemo(page);
    await sidebar(page).getByRole("button", { name: "Help", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Help" })).toBeVisible();

    const content = main(page);
    await expect(content.getByRole("region", { name: "Guided walkthrough" })).toBeVisible();
    for (const name of sections)
      await expect(content.getByRole("heading", { level: 2, name, exact: true })).toBeVisible();

    // A search with no match shows the empty state; clearing it brings the sections back.
    const search = content.getByRole("searchbox", { name: "Search guides, features, or questions…" });
    await search.fill("zzqx no such topic");
    await expect(content.getByRole("heading", { name: "No matching articles" })).toBeVisible();
    await content.getByRole("button", { name: "Clear search" }).click();
    await expect(search).toHaveValue("");
    await expect(
      content.getByRole("heading", { level: 2, name: "Getting started", exact: true }),
    ).toBeVisible();

    // Open an article and go back to the list.
    await content.getByRole("button", { name: "Accounts & opening balances", exact: true }).click();
    await expect(
      content.getByRole("heading", { level: 2, name: "Accounts & opening balances" }),
    ).toBeVisible();
    await expect(
      content.getByRole("heading", { level: 2, name: "Getting started", exact: true }),
    ).toHaveCount(0);
    await content.getByRole("button", { name: "All help topics" }).click();
    await expect(
      content.getByRole("heading", { level: 2, name: "Getting started", exact: true }),
    ).toBeVisible();
  });
});
