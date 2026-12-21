import { expect, test } from "@playwright/test";
import { selectField } from "./selectField";

const fixture = "http://127.0.0.1:4184/e2e/fixtures/workspace-item-moves.html";

test("edit multiple category names, then move a used category with its transactions after a warning", async ({
  page,
}) => {
  await page.goto(fixture);
  await page.getByRole("checkbox", { name: "Select Groceries" }).check();
  await page.getByRole("checkbox", { name: "Select Transport" }).check();
  await page.getByRole("button", { name: "Edit or move selected" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit selected categories" });
  await dialog.getByLabel("Category name: Groceries").fill("Food");
  await dialog.getByLabel("Category name: Transport").fill("Travel");
  await dialog.getByLabel("Replace description for all selected").check();
  await dialog
    .getByRole("textbox", { name: "Description", exact: true })
    .fill("Updated together");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Updated together", { exact: true })).toHaveCount(
    2,
  );
  await page.getByRole("button", { name: "Clear selection" }).click();
  await page.getByRole("checkbox", { name: "Select Travel" }).check();
  await page.getByRole("checkbox", { name: "Select Used category" }).check();
  await page.getByRole("button", { name: "Edit or move selected" }).click();
  await selectField(dialog, "Destination workspace").selectOption("h1");
  await expect(
    dialog.getByText("1 transaction will move to Home with these categories."),
  ).toBeVisible();
  const moving = dialog.getByRole("list", {
    name: "Transactions that will move",
  });
  await expect(moving).toContainText("Corner shop");

  await expect(moving).toContainText("AED 45");
  await expect(dialog).toContainText(
    "“Used category” stays in your personal categories too",
  );
  const move = dialog.getByRole("button", { name: "Move with 1 transaction" });
  await expect(move).toBeDisabled();
  await dialog
    .getByLabel("Move these transactions with the categories")
    .check();
  await move.click();
  await expect(dialog).toBeHidden();
  // Saving re-renders the page while the dialog closes; that must not fetch the preview again.
  expect(
    await page.evaluate(() => (window as unknown as { previewCalls: number }).previewCalls),
  ).toBe(1);
  const home = page.getByRole("region", {
    name: "Home · Owned by this household",
    exact: true,
  });
  await expect(home).toContainText("Travel");
  await expect(home).toContainText("Used category");
});

test("move an unused category without a warning", async ({ page }) => {
  await page.goto(fixture);
  await page.getByRole("checkbox", { name: "Select Transport" }).check();
  await page.getByRole("button", { name: "Edit or move selected" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit selected categories" });
  await selectField(dialog, "Destination workspace").selectOption("h1");
  await expect(dialog.getByLabel("Category name: Transport")).not.toBeEditable();
  await expect(
    dialog.getByRole("list", { name: "Transactions that will move" }),
  ).toHaveCount(0);
  await dialog.getByRole("button", { name: "Move to workspace" }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("region", {
      name: "Home · Owned by this household",
      exact: true,
    }),
  ).toContainText("Transport");
});

test("move a budget to a named category in another workspace at phone width", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto(fixture);
  await page
    .getByRole("button", { name: "Move budget: Groceries" })
    .last()
    .click();
  const dialog = page.getByRole("dialog", { name: "Move budget", exact: true });
  await expect(
    dialog.getByRole("button", { name: "Move to workspace" }),
  ).toHaveCount(0);
  await selectField(dialog, "Destination workspace").selectOption("h1");
  await selectField(dialog, "Destination category").selectOption("h");
  await dialog.getByRole("button", { name: "Move to workspace" }).click();
  await expect(dialog).toBeHidden();
  const destination = page.getByRole("region", {
    name: "Home household-owned budgets",
    exact: true,
  });
  await expect(destination).toContainText("Shared shop");
  await expect(destination).toContainText("AED 400");
});

test("Home categories use the same layout, and a category name opens its transactions", async ({
  page,
}) => {
  await page.goto(fixture);
  const personal = page.getByRole("region", { name: "Personal categories", exact: true });
  const home = page.getByRole("region", {
    name: "Home · Owned by this household",
    exact: true,
  });
  await expect(personal).toContainText("Groceries");
  await expect(home).toContainText("Shared shop");
  await expect(home.locator(".account-card")).toHaveCount(1);
  await expect(home.getByRole("checkbox", { name: "Select Shared shop" })).toBeVisible();
  await expect(
    home.getByRole("button", { name: "Rename household category: Shared shop" }),
  ).toBeVisible();
  await expect(home.getByRole("button", { name: "Delete Shared shop" })).toHaveCount(0);
  await personal.getByRole("button", { name: "Groceries", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Transactions for Groceries");
  await home.getByRole("button", { name: "Shared shop", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Transactions for Shared shop");
});

test("shift-click ticks every category between two clicks", async ({ page }) => {
  await page.goto(fixture);
  await page.getByRole("checkbox", { name: "Select Groceries" }).check();
  await page
    .getByRole("checkbox", { name: "Select Used category" })
    .click({ modifiers: ["Shift"] });
  await expect(page.getByRole("checkbox", { name: "Select Transport" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Select Used category" })).toBeChecked();
  await page
    .getByRole("checkbox", { name: "Select Groceries" })
    .click({ modifiers: ["Shift"] });
  await expect(page.getByRole("checkbox", { name: "Select Transport" })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Select Groceries" })).not.toBeChecked();
});
