import { expect, test } from "@playwright/test";
import { deleteSampleHousehold, openHouseholdTab } from "./householdTabs";

test("link a scheduled contribution to an existing joint transfer without duplicating it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/?login=1");
  await page.getByRole("button", { name: /explore the demo/i }).click();
  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  await openHouseholdTab(page, "Members");
  await deleteSampleHousehold(page);
  await page
    .getByRole("textbox", { name: "New household name" })
    .fill("Test home");
  await page
    .getByRole("button", { name: "Create household", exact: true })
    .click();
  await openHouseholdTab(page, "Joint accounts");
  await page.getByRole("button", { name: "Create household account" }).click();
  const transactionEditor = page.locator(".record-editor-modal");
  await transactionEditor
    .locator('input[name="name"]')
    .fill("Test joint account");
  await transactionEditor
    .getByRole("button", { name: "Add account", exact: true })
    .click();
  await expect(transactionEditor).toHaveCount(0);

  await nav.getByRole("button", { name: "Activity", exact: true }).click();
  await page
    .getByRole("button", { name: "Edit Spinneys", exact: true })
    .click();
  await transactionEditor.getByRole("button", { name: /^transfer$/i }).click();
  await transactionEditor
    .locator('select[name="to_account_id"]')
    .selectOption({ label: "Test joint account (AED)" });
  await transactionEditor.getByRole("button", { name: "Save changes" }).click();
  await expect(transactionEditor).toHaveCount(0);
  await expect(page.locator('[data-reorder-id="t3"].is-transfer')).toHaveCount(
    2,
  );

  await nav.getByRole("button", { name: "Recurring", exact: true }).click();
  await page
    .getByRole("button", { name: /add recurring|add schedule/i })
    .first()
    .click();
  const scheduleEditor = page.getByRole("dialog");
  await scheduleEditor
    .getByRole("radio", { name: "Transfer", exact: true })
    .click();
  await scheduleEditor.locator('input[name="name"]').fill("Home contribution");
  await scheduleEditor.locator('input[name="amount"]').fill("286.75");
  await scheduleEditor
    .locator('select[name="account_id"]')
    .selectOption("card");
  await scheduleEditor
    .locator('select[name="to_account_id"]')
    .selectOption({ label: "Test joint account (AED)" });
  await scheduleEditor.locator("button.sl-button--primary").click();
  await expect(scheduleEditor).toHaveCount(0);

  await page.getByRole("tab", { name: /^Upcoming\b/i }).click();
  const occurrence = page
    .locator(".recurring-occ-row")
    .filter({ hasText: "Home contribution" })
    .first();
  await occurrence
    .getByRole("button", { name: /mark paid|link transfer/i })
    .click();
  const confirmation = page.getByRole("dialog");
  await expect(
    confirmation.getByRole("radio", { name: "Record new transaction" }),
  ).toHaveCount(0);
  const candidates = confirmation.locator('input[type="radio"]');
  await expect(candidates).toHaveCount(1);
  await candidates.check();
  await confirmation.getByRole("button", { name: "Link transaction" }).click();
  await expect(confirmation).toHaveCount(0);
  await expect(
    occurrence.getByRole("button", { name: /unlink/i }),
  ).toBeVisible();

  await nav.getByRole("button", { name: "Activity", exact: true }).click();
  await expect(page.locator('[data-reorder-id="t3"].is-transfer')).toHaveCount(
    2,
  );
  await expect(
    page.getByRole("button", { name: "Edit Spinneys", exact: true }),
  ).toHaveCount(2);
});
