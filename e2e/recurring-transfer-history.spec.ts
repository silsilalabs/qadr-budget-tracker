import { expect, test, type Page } from "@playwright/test";
import { createBackup, serializeBackup, type QadrBackup } from "../src/backup";
import {
  loanHistoryAsOf,
  loanExpenseHistoryFixture,
  loanPaymentHistoryFixture,
} from "../tests/fixtures/loanPaymentHistory";
import { startWithoutSampleHousehold } from "./householdTabs";
import { selectField } from "./selectField";

async function downloadBackup(page: Page): Promise<QadrBackup> {
  const dialog = page.getByRole("dialog");
  const downloading = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Full backup (JSON)" }).click();
  const stream = await (await downloading).createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
  return JSON.parse(Buffer.concat(chunks).toString());
}

test("bulk links 42 past payments to a new loan schedule without creating ledger rows", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(`${loanHistoryAsOf}T10:00:00Z`));
  await page.goto("/?login=1");
  await page.getByRole("button", { name: /explore the demo/i }).click();
  // Backups can't restore into a workspace with household-owned records yet.
  await startWithoutSampleHousehold(page);

  const openSettings = page
    .locator("main")
    .getByRole("button", { name: "Settings", exact: true });
  await openSettings.click();
  const settings = page.getByRole("dialog");
  await settings.locator('input[type="file"]').setInputFiles({
    name: "fixture-loan-history.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      serializeBackup(createBackup(loanPaymentHistoryFixture())),
    ),
  });
  await settings
    .getByLabel(
      "I have reviewed the preview counts and want to restore this backup.",
    )
    .check();
  await settings.getByRole("button", { name: /Confirm & restore/i }).click();
  await expect(settings).toContainText(/Restore started for 42 transactions/i);
  const before = await downloadBackup(page);
  await page.keyboard.press("Escape");
  await expect(settings).toHaveCount(0);

  const recurring = page
    .getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("button", { name: "Recurring", exact: true });
  await recurring.click();
  await page.getByRole("tab", { name: /^Upcoming\b/i }).click();
  const occurrence = page
    .locator(".recurring-occ-row")
    .filter({ hasText: "Regression loan payment" })
    .first();
  await occurrence
    .getByRole("button", { name: /mark paid|link transfer/i })
    .click();

  const confirmation = page.getByRole("dialog");
  await expect(confirmation.locator('input[type="radio"]')).toHaveCount(42);
  await confirmation
    .getByRole("radio", { name: "Link payment history (42)", exact: true })
    .click();
  const selectAll = confirmation.getByRole("button", {
    name: "Select all unambiguous payments (42)",
    exact: true,
  });
  await selectAll.click();
  await expect(
    confirmation.getByRole("checkbox", { checked: true }),
  ).toHaveCount(42);
  await confirmation
    .getByRole("button", { name: "Link selected payments (42)", exact: true })
    .click();
  await expect(confirmation).toHaveCount(0);

  await page.getByRole("tab", { name: /^History\b/i }).click();
  await expect(
    page.locator(".history-row").filter({ hasText: "Regression loan payment" }),
  ).toHaveCount(42);
  await page.getByRole("tab", { name: /^Upcoming\b/i }).click();
  await occurrence
    .getByRole("button", { name: /mark paid|link transfer/i })
    .click();
  await expect(
    confirmation.getByRole("radio", {
      name: "Link payment history (0)",
      exact: true,
    }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await openSettings.click();
  const after = await downloadBackup(page);
  expect(after.data.transactions).toEqual(before.data.transactions);
  expect(after.data.recurring).toEqual(before.data.recurring);
  const schedule = after.data.recurring.find(
    (item) => item.name === "Regression loan payment",
  )!;
  const links = after.data.recurring_occurrences.filter(
    (item) => item.recurring_id === schedule.id,
  );
  expect(links).toHaveLength(42);
  expect(new Set(links.map((link) => link.transaction_id)).size).toBe(42);
});

test("bulk links 42 past expenses only after attaching the schedule to a loan plan without creating ledger rows", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(`${loanHistoryAsOf}T10:00:00Z`));
  await page.goto("/?login=1");
  await page.getByRole("button", { name: /explore the demo/i }).click();
  // Backups can't restore into a workspace with household-owned records yet.
  await startWithoutSampleHousehold(page);

  const openSettings = page
    .locator("main")
    .getByRole("button", { name: "Settings", exact: true });
  await openSettings.click();
  const settings = page.getByRole("dialog");
  await settings.locator('input[type="file"]').setInputFiles({
    name: "fixture-loan-history.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      serializeBackup(createBackup(loanExpenseHistoryFixture())),
    ),
  });
  await settings
    .getByLabel(
      "I have reviewed the preview counts and want to restore this backup.",
    )
    .check();
  await settings.getByRole("button", { name: /Confirm & restore/i }).click();
  await expect(settings).toContainText(/Restore started for 42 transactions/i);
  const before = await downloadBackup(page);
  await page.keyboard.press("Escape");
  await expect(settings).toHaveCount(0);

  const recurring = page
    .getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("button", { name: "Recurring", exact: true });
  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  await nav.getByRole("button", { name: "Net Worth", exact: true }).click();
  const loan = page
    .getByRole("region", { name: "Loan accounts" })
    .locator(".nw-loan-card")
    .filter({ hasText: "Fixture loan" });
  await loan.getByRole("button", { name: "Add payoff plan" }).click();
  const plan = page.getByRole("dialog", { name: "Add loan payoff plan" });
  await selectField(plan, "Recurring payment schedule")
    .selectOption(
      before.data.recurring.find((item) => item.name === "Fixture Bank Loan")!
        .id,
    );
  await plan.getByRole("button", { name: "Save payoff plan" }).click();
  await expect(plan).toBeHidden();
  await recurring.click();
  await page.getByRole("tab", { name: /^Upcoming\b/i }).click();
  const occurrence = page
    .locator(".recurring-occ-row")
    .filter({ hasText: "Fixture Bank Loan" })
    .first();
  await occurrence
    .getByRole("button", { name: /mark paid|link transfer/i })
    .click();

  const confirmation = page.getByRole("dialog");
  await expect(confirmation.locator('input[type="radio"]')).toHaveCount(42);
  await confirmation
    .getByRole("radio", { name: "Link payment history (42)", exact: true })
    .click();
  const selectAll = confirmation.getByRole("button", {
    name: "Select all unambiguous payments (42)",
    exact: true,
  });
  await selectAll.click();
  await expect(
    confirmation.getByRole("checkbox", { checked: true }),
  ).toHaveCount(42);
  await confirmation
    .getByRole("button", { name: "Link selected payments (42)", exact: true })
    .click();
  await expect(confirmation).toHaveCount(0);

  await page.getByRole("tab", { name: /^History\b/i }).click();
  await expect(
    page.locator(".history-row").filter({ hasText: "Fixture Bank Loan" }),
  ).toHaveCount(42);
  await page.getByRole("tab", { name: /^Upcoming\b/i }).click();
  await occurrence
    .getByRole("button", { name: /mark paid|link transfer/i })
    .click();
  await expect(
    confirmation.getByRole("radio", {
      name: "Link payment history (0)",
      exact: true,
    }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await openSettings.click();
  const after = await downloadBackup(page);
  expect(after.data.transactions).toEqual(before.data.transactions);
  expect(after.data.recurring).toEqual(before.data.recurring);
  const schedule = after.data.recurring.find(
    (item) => item.name === "Fixture Bank Loan",
  )!;
  const links = after.data.recurring_occurrences.filter(
    (item) => item.recurring_id === schedule.id,
  );
  expect(links).toHaveLength(42);
  expect(new Set(links.map((link) => link.transaction_id)).size).toBe(42);
});
