import { expect, test } from "@playwright/test";
const fixture = "http://127.0.0.1:4184/e2e/fixtures/owned-category-editor.html";

test("creates and renames a household category without changing the personal namesake", async ({ page }) => {
  await page.goto(fixture + "?mode=editor");
  const owned = page.getByRole("region", { name: "Household-owned categories" });
  await owned.getByRole("button", { name: "Create household category" }).click();
  await owned.getByLabel("Category name").fill("Groceries");
  await owned.getByRole("button", { name: "Save category" }).click();
  await expect(page.getByRole("checkbox", { name: "Groceries" })).not.toBeChecked();
  await owned.getByRole("button", { name: "Rename household category: Groceries" }).click();
  await owned.getByLabel("Category name").fill("Weekly groceries");
  await owned.getByRole("button", { name: "Save category" }).click();
  await expect(owned.getByText("Weekly groceries", { exact: true })).toBeVisible();
  await owned.getByRole("button", { name: "Create household category" }).click();
  await owned.getByLabel("Category name").fill("weekly groceries");
  await owned.getByRole("button", { name: "Save category" }).click();
  await expect(owned.getByRole("alert")).toContainText("already has that name");
});

test("viewer can read existing rows; default-off leaves only the legacy sharing UI", async ({ page }) => {
  await page.goto(fixture + "?mode=viewer");
  await expect(page.getByText("Household groceries", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create household category" })).toHaveCount(0);
  await page.goto(fixture + "?mode=off");
  await expect(page.getByRole("region", { name: "Household-owned categories" })).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: "Groceries" })).toBeVisible();
});
