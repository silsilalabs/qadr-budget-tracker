import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { enterDemo, navTo, openFullEditor, topDialog } from "./demoHelpers";
import { startWithoutSampleHousehold } from "./householdTabs";
import { selectField } from "./selectField";

/**
 * Every control on the web Activity page (src/TransactionTable.tsx), plus the
 * dialogs it opens: bulk edit (src/BulkEdit.tsx), the transaction editor
 * (src/EditorModal.tsx), the delete confirm (src/DeleteTransactions.tsx) and
 * quick add on the "n" shortcut (src/QuickAdd.tsx). Demo mode only; amounts
 * and dates depend on today, so the checks compare before and after.
 */

/** Rows of the compact (default) transactions table. */
const rows = (page: Page) => page.locator(".tx-table tbody tr");

/** The row whose payee cell reads exactly `payee`. */
const rowFor = (page: Page, payee: string) =>
  rows(page).filter({
    has: page.getByRole("cell", { name: payee, exact: true }),
  });

/** The tick box of a row; its label is "Select <payee> on <YYYY-MM-DD>". */
const rowCheckbox = (page: Page, payee: string) =>
  page.getByRole("checkbox", {
    name: new RegExp(`^Select ${escapeRegExp(payee)} on \\d{4}-\\d{2}-\\d{2}$`),
  });

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function openActivity(page: Page) {
  await enterDemo(page);
  await navTo(page, "Activity");
  await expect(
    page.getByRole("heading", { name: "Activity", exact: true, level: 1 }),
  ).toBeVisible();
  await expect(rowFor(page, "Spinneys")).toHaveCount(1);
}

/** Adds an uncategorized expense through the full transaction editor. */
async function addUncategorized(page: Page, payee: string, amount = "7.25") {
  const editor = await openFullEditor(page);
  await expect(
    editor.getByRole("heading", { name: "Add transaction" }),
  ).toBeVisible();
  await expect(editor.locator('select[name="category_id"]')).toHaveValue("");
  await editor.locator('input[name="original_amount"]').fill(amount);
  await editor.locator('input[name="payee"]').fill(payee);
  await editor
    .getByRole("button", { name: "Add transaction", exact: true })
    .click();
  await expect(editor).toBeHidden();
  await expect(rowFor(page, payee)).toHaveCount(1);
}

// Options that are not categories: "all", "none" and "keep" choices.
const NOT_A_CATEGORY = new Set([
  "All categories",
  "Uncategorized",
  "Choose a category…",
  "Keep each category",
  "Split across categories",
]);

/** Option labels of the open inline combobox list, without their section descriptions. */
async function inlineOptionTexts(page: Page) {
  const list = page.getByRole("listbox");
  await expect(list).toBeVisible();
  const texts = await list
    .locator(".sl-listbox-option__text > span:first-child")
    .allTextContents();
  return texts
    .map((text) => text.replace(/\s+/g, " ").trim())
    .filter((text) => text && !NOT_A_CATEGORY.has(text));
}

async function categoryOptionTexts(select: Locator) {
  const texts = await select.locator("option").allTextContents();
  return texts
    .map((text) => text.replace(/\s+/g, " ").trim())
    .filter((text) => text && !NOT_A_CATEGORY.has(text));
}

test.describe("Activity page", () => {
  test("account and type filters narrow the list and can be cleared", async ({
    page,
  }) => {
    await openActivity(page);
    const accountFilter = selectField(page, "Filter account");
    await expect(accountFilter).toHaveValue("");
    // Every account shows in the account column. A running balance would mix
    // accounts and currencies, so it only shows once one account is picked.
    await expect(
      page.getByRole("columnheader", { name: "Account", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("columnheader", { name: "Balance", exact: true }),
    ).toHaveCount(0);

    await accountFilter.selectOption({ label: "Rainy day fund (AED)" });
    await expect(accountFilter).toHaveValue("savings");
    await expect(rowFor(page, "Spinneys")).toHaveCount(0);
    await expect(rowFor(page, "ENOC")).toHaveCount(0);
    // The savings transfer still shows, on its savings side only.
    await expect(rows(page).filter({ hasText: "Monthly savings" })).toHaveCount(1);
    await expect(
      page.getByRole("columnheader", { name: "Account", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("columnheader", { name: "Balance", exact: true }),
    ).toBeVisible();

    await accountFilter.selectOption({ label: "Everyday credit card (AED)" });
    await expect(rowFor(page, "Spinneys")).toHaveCount(1);
    await expect(rowFor(page, "Monthly salary")).toHaveCount(0);

    await accountFilter.selectOption({ label: "All accounts" });
    await expect(accountFilter).toHaveValue("");
    await expect(rowFor(page, "Monthly salary")).toHaveCount(1);
    await expect(rowFor(page, "Spinneys")).toHaveCount(1);

    const typeFilter = selectField(page, "Filter type");
    await typeFilter.selectOption({ label: "Income" });
    await expect(rowFor(page, "Monthly salary")).toHaveCount(1);
    await expect(rowFor(page, "Spinneys")).toHaveCount(0);
    await typeFilter.selectOption({ label: "Transfer" });
    await expect(rowFor(page, "Monthly salary")).toHaveCount(0);
    await expect(rows(page).filter({ hasText: "Monthly savings" })).not.toHaveCount(0);
    await typeFilter.selectOption({ label: "All types" });
    await expect(rowFor(page, "Spinneys")).toHaveCount(1);
  });

  test("category filter shows only that category and All categories restores the list", async ({
    page,
  }) => {
    await openActivity(page);
    const categoryFilter = selectField(page, "Filter category");
    await expect(categoryFilter).toHaveValue("");

    await categoryFilter.selectOption({ label: "Groceries" });
    await expect(categoryFilter).toHaveValue("groceries");
    await expect(rowFor(page, "Spinneys")).toHaveCount(1);
    await expect(rowFor(page, "ENOC")).toHaveCount(0);
    await expect(rowFor(page, "Monthly salary")).toHaveCount(0);

    await categoryFilter.selectOption({ label: "Transport" });
    await expect(rowFor(page, "ENOC")).toHaveCount(1);
    await expect(rowFor(page, "Spinneys")).toHaveCount(0);

    // Every demo transaction has a category, and transfers never count as uncategorized.
    await categoryFilter.selectOption({ label: "Uncategorized" });
    await expect(rows(page)).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "Nothing here yet", exact: true }),
    ).toBeVisible();

    await categoryFilter.selectOption({ label: "All categories" });
    await expect(rowFor(page, "Spinneys")).toHaveCount(1);
    await expect(rowFor(page, "ENOC")).toHaveCount(1);
  });

  test("search box matches payee and category, shows the empty state, and clears", async ({
    page,
  }) => {
    await openActivity(page);
    const search = page.getByRole("searchbox", {
      name: "Search transactions",
      exact: true,
    });
    await expect(search).toHaveAttribute(
      "placeholder",
      "Search payee, notes, or category…",
    );

    await search.fill("Spinneys");
    await expect(rows(page)).toHaveCount(1);
    await expect(rowFor(page, "Spinneys")).toHaveCount(1);
    await expect(page.getByText("1 transaction", { exact: true })).toBeVisible();

    // The category name is searchable too.
    await search.fill("transport");
    await expect(rowFor(page, "ENOC")).toHaveCount(1);
    await expect(rowFor(page, "Spinneys")).toHaveCount(0);

    await search.fill("zz no such payee zz");
    await expect(rows(page)).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "Nothing here yet", exact: true }),
    ).toBeVisible();

    await search.fill("");
    await expect(rowFor(page, "Spinneys")).toHaveCount(1);
    await expect(rowFor(page, "ENOC")).toHaveCount(1);
  });

  test("column headings sort the table and a second click flips the order", async ({
    page,
  }) => {
    await openActivity(page);
    const dateHeader = page.getByRole("columnheader", {
      name: "Date",
      exact: true,
    });
    const payeeHeader = page.getByRole("columnheader", {
      name: "Payee",
      exact: true,
    });
    await expect(dateHeader).toHaveAttribute("aria-sort", "descending");
    await expect(payeeHeader).toHaveAttribute("aria-sort", "none");

    const payees = () =>
      page
        .locator(".tx-table tbody td.tx-payee > span:first-child")
        .allTextContents();

    await payeeHeader.getByRole("button", { name: "Payee", exact: true }).click();
    await expect(payeeHeader).toHaveAttribute("aria-sort", "ascending");
    await expect(dateHeader).toHaveAttribute("aria-sort", "none");
    const ascending = await payees();
    expect(ascending.length).toBeGreaterThan(2);
    const sorted = await page.evaluate(
      (list) =>
        [...list].sort((a, b) =>
          a.localeCompare(b, undefined, { sensitivity: "base" }),
        ),
      ascending,
    );
    expect(ascending).toEqual(sorted);

    await payeeHeader.getByRole("button", { name: "Payee", exact: true }).click();
    await expect(payeeHeader).toHaveAttribute("aria-sort", "descending");
    await expect.poll(payees).toEqual([...ascending].reverse());

    // Back to date order, newest first.
    await dateHeader.getByRole("button", { name: "Date", exact: true }).click();
    await expect(dateHeader).toHaveAttribute("aria-sort", "descending");
  });

  test("rows per page splits a long list into pages with Prev and Next", async ({
    page,
  }) => {
    await openActivity(page);
    // Import 60 made-up rows dated today so the list runs past one 50-row page.
    await page.getByRole("button", { name: /^Import transactions/ }).click();
    await page.getByRole("menuitem", { name: "CSV file" }).click();
    const dialog = topDialog(page);
    const now = new Date();
    const dmy = `${String(now.getDate()).padStart(2, "0")}/${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()}`;
    const lines = ["Date,Description,Amount"];
    for (let i = 1; i <= 60; i++)
      lines.push(`${dmy},Test paged row ${String(i).padStart(2, "0")},-${i}.25`);
    await dialog.locator('input[type="file"]').setInputFiles({
      name: "paged.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(lines.join("\n"), "utf-8"),
    });
    await selectField(dialog, "Date *").selectOption({ label: "Date (1)" });
    await selectField(dialog, "Amount *").selectOption({ label: "Amount (3)" });
    await selectField(dialog, "Payee / description")
      .selectOption({ label: "Description (2)" });
    await dialog
      .getByRole("button", { name: /^Import \d+ transactions$/ })
      .click();
    await expect(dialog).toBeHidden();

    const rowsPerPage = selectField(page, "Rows");
    await expect(rowsPerPage).toHaveValue("100");
    await expect(page.getByRole("button", { name: "Next page" })).toHaveCount(0);

    await rowsPerPage.selectOption("50");
    await expect(rows(page)).toHaveCount(50);
    await expect(page.getByText(/Showing 1–50 of \d+/)).toBeVisible();
    await expect(page.getByText("Page 1 of 2", { exact: true })).toBeVisible();
    const prev = page.getByRole("button", { name: "Previous page", exact: true });
    const next = page.getByRole("button", { name: "Next page", exact: true });
    await expect(prev).toBeDisabled();
    await expect(next).toBeEnabled();
    await expect(
      page.getByRole("checkbox", { name: /^Select all \d+ on page$/ }),
    ).toBeVisible();

    await next.click();
    await expect(page.getByText("Page 2 of 2", { exact: true })).toBeVisible();
    await expect(page.getByText(/Showing 51–\d+ of \d+/)).toBeVisible();
    await expect(next).toBeDisabled();
    await expect(prev).toBeEnabled();
    const onSecondPage = await rows(page).count();
    expect(onSecondPage).toBeGreaterThan(0);
    expect(onSecondPage).toBeLessThan(50);

    await prev.click();
    await expect(page.getByText("Page 1 of 2", { exact: true })).toBeVisible();

    // A new search starts again from page 1.
    await next.click();
    await expect(page.getByText("Page 2 of 2", { exact: true })).toBeVisible();
    await page
      .getByRole("searchbox", { name: "Search transactions", exact: true })
      .fill("Test paged row");
    await expect(page.getByText("Page 1 of 2", { exact: true })).toBeVisible();
    await expect(page.getByText("Showing 1–50 of 60", { exact: true })).toBeVisible();

    // A bigger page size fits them all again and hides the page buttons.
    await rowsPerPage.selectOption("100");
    await expect(rows(page)).toHaveCount(60);
    await expect(next).toHaveCount(0);
    await expect(
      page.getByRole("checkbox", { name: "Select all 60 results", exact: true }),
    ).toBeVisible();
  });

  test("Categorize on an uncategorized row picks a category inline", async ({
    page,
  }) => {
    await openActivity(page);
    const payee = "Test uncategorized cafe";
    await addUncategorized(page, payee);

    const categoryFilter = selectField(page, "Filter category");
    await categoryFilter.selectOption({ label: "Uncategorized" });
    await expect(rowFor(page, payee)).toHaveCount(1);
    await expect(rowFor(page, "Spinneys")).toHaveCount(0);

    const row = rowFor(page, payee);
    const categorize = row.getByRole("button", { name: "Categorize", exact: true });
    const picker = page.getByRole("combobox", { name: `Category for ${payee}` });

    // Escape closes the picker without changing anything, and opens no editor.
    await categorize.click();
    await expect(picker).toBeFocused();
    await picker.press("Escape");
    await expect(picker).toHaveCount(0);
    await expect(categorize).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await categorize.click();
    await expect(picker).toHaveAttribute("placeholder", /Choose a category…/);
    await expect(picker).toHaveValue("");
    await picker.fill("Food");
    await page.getByRole("option", { name: "Food & dining", exact: true }).click();
    await expect(picker).toHaveCount(0);
    // It is no longer uncategorized, so it leaves this filtered list.
    await expect(rowFor(page, payee)).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "Nothing here yet", exact: true }),
    ).toBeVisible();

    await categoryFilter.selectOption({ label: "Food & dining" });
    await expect(rowFor(page, payee).locator(".tx-category")).toHaveText(
      "Food & dining",
    );
    await expect(
      rowFor(page, payee).getByRole("button", { name: "Categorize", exact: true }),
    ).toHaveCount(0);
  });

  test("the header's Add transaction opens Quick add, like the n key", async ({
    page,
  }) => {
    await openActivity(page);
    await page
      .locator(".page-heading")
      .getByRole("button", { name: "Add transaction", exact: true })
      .click();
    const quickAdd = page.getByRole("dialog", { name: "Add transaction" });
    await expect(quickAdd.locator('input[name="amount"]')).toBeFocused();
    await expect(page.locator(".record-editor-modal")).toHaveCount(0);
    await quickAdd.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(quickAdd).toHaveCount(0);

    await page.getByRole("heading", { name: "Activity", exact: true, level: 1 }).click();
    await page.keyboard.press("n");
    await expect(quickAdd.locator('input[name="amount"]')).toBeFocused();
    await expect(page.locator(".record-editor-modal")).toHaveCount(0);
  });

  test("More details carries what was typed in Quick add to the full editor", async ({
    page,
  }) => {
    await openActivity(page);
    await page.getByRole("heading", { name: "Activity", exact: true, level: 1 }).click();
    await page.keyboard.press("n");
    const quickAdd = page.getByRole("dialog", { name: "Add transaction" });
    await quickAdd.locator('input[name="amount"]').fill("42.50");
    await quickAdd.locator('select[name="category_id"]').selectOption({ label: "Groceries" });
    await quickAdd.locator('input[name="payee"]').fill("Test handover market");
    await quickAdd.getByRole("button", { name: "More details", exact: true }).click();
    await expect(page.locator(".quick-add-modal")).toHaveCount(0);

    const editor = page.locator(".record-editor-modal");
    await expect(editor.getByRole("heading", { name: "Add transaction" })).toBeVisible();
    await expect(editor.locator('input[name="payee"]')).toHaveValue("Test handover market");
    await expect(editor.locator('select[name="category_id"] option:checked')).toHaveText(/Groceries/);
    await expect(editor.locator('input[name="original_amount"]')).toHaveValue("42.50");
    await editor.getByRole("button", { name: "Add transaction", exact: true }).click();
    await expect(editor).toBeHidden();
    await expect(rowFor(page, "Test handover market")).toHaveCount(1);
  });

  test("the bulk edit amount names the chosen account's currency", async ({
    page,
  }) => {
    await openActivity(page);
    await rowCheckbox(page, "Spinneys").check();
    await rowCheckbox(page, "ENOC").check();
    await page.getByRole("button", { name: "Edit selected", exact: true }).click();
    const bulk = page.getByRole("dialog", { name: "Edit 2 transactions" });
    const amountLabel = bulk.locator(".bulk-label").filter({ hasText: "Amount" }).first();
    await expect(amountLabel).toContainText("AED");
    await selectField(bulk, "Account").selectOption({
      label: "USD Travel & Savings (USD)",
    });
    await expect(amountLabel).toContainText("USD");
    await expect(amountLabel).not.toContainText("AED");
    await bulk.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(bulk).toBeHidden();
  });

  test("select rows and change their category with Edit selected", async ({
    page,
  }) => {
    await openActivity(page);
    const editSelected = page.getByRole("button", {
      name: "Edit selected",
      exact: true,
    });
    await expect(editSelected).toBeDisabled();

    await rowCheckbox(page, "Spinneys").check();
    await rowCheckbox(page, "ENOC").check();
    await expect(rowFor(page, "Spinneys")).toHaveClass(/is-selected/);
    await expect(page.getByText(/^2 selected · 2 on this page/)).toBeVisible();
    await expect(editSelected).toBeEnabled();

    await editSelected.click();
    const bulk = page.getByRole("dialog", { name: "Edit 2 transactions" });
    await expect(bulk).toBeVisible();
    const category = selectField(bulk, "Category");
    // The two rows have different categories, so each keeps its own until one is picked.
    await expect(category.locator("option:checked")).toHaveText("Keep each category");
    const save = bulk.getByRole("button", { name: "Save changes", exact: true });
    await expect(save).toBeDisabled();

    await category.selectOption({ label: "Bills & utilities" });
    await expect(
      bulk.getByText(/^Changes the category on 2 transactions\./),
    ).toBeVisible();
    await save.click();
    await expect(bulk).toBeHidden();

    for (const payee of ["Spinneys", "ENOC"])
      await expect(rowFor(page, payee).locator(".tx-category")).toHaveText(
        "Bills & utilities",
      );
    // Rows that were not selected keep their category.
    await expect(rowFor(page, "MUJI").locator(".tx-category")).toHaveText("Shopping");
  });

  test("Close and Cancel leave a bulk edit without changes", async ({ page }) => {
    await openActivity(page);
    await rowCheckbox(page, "Spinneys").check();
    await rowCheckbox(page, "ENOC").check();
    await page.getByRole("button", { name: "Edit selected", exact: true }).click();
    let bulk = page.getByRole("dialog", { name: "Edit 2 transactions" });
    await selectField(bulk, "Category").selectOption({ label: "Salary" });
    await bulk.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(bulk).toBeHidden();
    await expect(rowFor(page, "Spinneys").locator(".tx-category")).toHaveText("Groceries");

    await page.getByRole("button", { name: "Edit selected", exact: true }).click();
    bulk = page.getByRole("dialog", { name: "Edit 2 transactions" });
    await bulk.getByRole("button", { name: "Close dialog", exact: true }).click();
    await expect(bulk).toBeHidden();
    await expect(rowFor(page, "ENOC").locator(".tx-category")).toHaveText("Transport");
  });

  test("select all ticks every row and Clear selection unticks them", async ({
    page,
  }) => {
    await openActivity(page);
    const selectAll = page.getByRole("checkbox", {
      name: /^Select all \d+ results$/,
    });
    const rowBoxes = page.getByRole("checkbox", {
      name: /^Select .+ on \d{4}-\d{2}-\d{2}$/,
    });
    await expect(selectAll).not.toBeChecked();
    const clear = page.getByRole("button", { name: "Clear selection", exact: true });
    await expect(clear).toBeDisabled();

    await selectAll.check();
    const total = await rowBoxes.count();
    expect(total).toBeGreaterThan(0);
    for (let i = 0; i < total; i++) await expect(rowBoxes.nth(i)).toBeChecked();
    await expect(
      page.getByRole("button", { name: "Delete selected", exact: true }),
    ).toBeEnabled();

    // Unticking one row also unticks "select all".
    await rowCheckbox(page, "Spinneys").uncheck();
    await expect(selectAll).not.toBeChecked();

    await clear.click();
    for (let i = 0; i < total; i++) await expect(rowBoxes.nth(i)).not.toBeChecked();
    await expect(page.getByText(/^0 selected · 0 on this page/)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Delete selected", exact: true }),
    ).toBeDisabled();
  });

  test("changing a filter clears the selection so hidden rows can't be bulk edited", async ({
    page,
  }) => {
    await openActivity(page);
    await rowCheckbox(page, "Spinneys").check();
    await rowCheckbox(page, "ENOC").check();
    await expect(page.getByText(/^2 selected · 2 on this page/)).toBeVisible();

    const categoryFilter = selectField(page, "Filter category");
    await categoryFilter.selectOption({ label: "Groceries" });
    await expect(page.getByText(/^0 selected · 0 on this page/)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Delete selected", exact: true }),
    ).toBeDisabled();

    // The search box is a filter too.
    await categoryFilter.selectOption({ label: "All categories" });
    await rowCheckbox(page, "Spinneys").check();
    await expect(page.getByText(/^1 selected · 1 on this page/)).toBeVisible();
    await page.getByRole("searchbox", { name: "Search transactions", exact: true }).fill("ENOC");
    await expect(page.getByText(/^0 selected · 0 on this page/)).toBeVisible();
  });

  test("Delete selected asks first, Cancel keeps the rows, confirm removes them", async ({
    page,
  }) => {
    await openActivity(page);
    const deleteSelected = page.getByRole("button", {
      name: "Delete selected",
      exact: true,
    });
    await expect(deleteSelected).toBeDisabled();
    await rowCheckbox(page, "Spinneys").check();
    await rowCheckbox(page, "ENOC").check();

    await deleteSelected.click();
    let confirm = page.getByRole("alertdialog", { name: "Delete 2 transactions?" });
    await expect(confirm).toBeVisible();
    await expect(confirm.getByText("Spinneys", { exact: true })).toBeVisible();
    await expect(confirm.getByText("ENOC", { exact: true })).toBeVisible();
    await confirm.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(confirm).toBeHidden();
    await expect(rowFor(page, "Spinneys")).toHaveCount(1);
    await expect(rowCheckbox(page, "Spinneys")).toBeChecked();

    await deleteSelected.click();
    confirm = page.getByRole("alertdialog", { name: "Delete 2 transactions?" });
    await confirm
      .getByRole("button", { name: "Delete 2 transactions", exact: true })
      .click();
    await expect(confirm).toBeHidden();
    await expect(rowFor(page, "Spinneys")).toHaveCount(0);
    await expect(rowFor(page, "ENOC")).toHaveCount(0);
    await expect(rowFor(page, "MUJI")).toHaveCount(1);
    await expect(deleteSelected).toBeDisabled();
  });

  test("a row's delete button asks first and removes only that row", async ({
    page,
  }) => {
    await openActivity(page);
    await page.getByRole("button", { name: "Delete MUJI", exact: true }).click();
    let confirm = page.getByRole("alertdialog", { name: "Delete this transaction?" });
    await confirm.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(confirm).toBeHidden();
    await expect(rowFor(page, "MUJI")).toHaveCount(1);

    await page.getByRole("button", { name: "Delete MUJI", exact: true }).click();
    confirm = page.getByRole("alertdialog", { name: "Delete this transaction?" });
    await confirm
      .getByRole("button", { name: "Delete transaction", exact: true })
      .click();
    await expect(confirm).toBeHidden();
    await expect(rowFor(page, "MUJI")).toHaveCount(0);
    await expect(rowFor(page, "Spinneys")).toHaveCount(1);
  });

  test("pressing n opens quick add, but not while typing in the search box", async ({
    page,
  }) => {
    await openActivity(page);
    const quickAdd = page.getByRole("dialog", { name: "Add transaction" });
    const search = page.getByRole("searchbox", {
      name: "Search transactions",
      exact: true,
    });

    // Typing "n" into a field is just text.
    await search.click();
    await page.keyboard.press("n");
    await expect(search).toHaveValue("n");
    await expect(quickAdd).toHaveCount(0);
    await search.fill("");

    // With a modifier the shortcut stays off.
    await page.getByRole("heading", { name: "Activity", exact: true, level: 1 }).click();
    await page.keyboard.press("Shift+N");
    await expect(quickAdd).toHaveCount(0);

    await page.keyboard.press("n");
    await expect(quickAdd).toBeVisible();
    await expect(quickAdd.locator('input[name="amount"]')).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(quickAdd).toHaveCount(0);

    await page.keyboard.press("n");
    await expect(quickAdd).toBeVisible();
    await quickAdd.locator('input[name="amount"]').fill("12.40");
    await quickAdd.locator('input[name="payee"]').fill("Test shortcut bakery");
    await quickAdd.getByRole("button", { name: "Add expense", exact: true }).click();
    await expect(quickAdd).toHaveCount(0);
    await expect(rowFor(page, "Test shortcut bakery")).toHaveCount(1);
  });

  test("clicking a row opens its editor, and the pencil edits and saves it", async ({
    page,
  }) => {
    await openActivity(page);

    // Clicking anywhere on the row (not its tick box or buttons) opens the editor.
    await rowFor(page, "Spinneys").locator("td.tx-notes").click();
    let editor = topDialog(page);
    await expect(
      editor.getByRole("heading", { name: "Edit transaction" }),
    ).toBeVisible();
    await expect(editor.locator('input[name="payee"]')).toHaveValue("Spinneys");
    await expect(editor.locator('select[name="category_id"]')).toHaveValue("groceries");
    await editor.getByRole("button", { name: "Close dialog", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // The tick box does not open the editor.
    await rowCheckbox(page, "Spinneys").check();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await rowCheckbox(page, "Spinneys").uncheck();

    await page.getByRole("button", { name: "Edit Spinneys", exact: true }).click();
    editor = topDialog(page);
    await editor.locator('input[name="payee"]').fill("Test edited grocer");
    await editor.locator('select[name="category_id"]').selectOption({ label: "Shopping" });
    await editor.getByRole("button", { name: "Save changes", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await expect(rowFor(page, "Spinneys")).toHaveCount(0);
    const edited = rowFor(page, "Test edited grocer");
    await expect(edited).toHaveCount(1);
    await expect(edited.locator(".tx-category")).toHaveText("Shopping");
    // Its notes stay as they were.
    await expect(edited.locator("td.tx-notes")).toHaveText("Weekly groceries");
  });

  test("Export CSV downloads the rows the filters show", async ({ page }) => {
    await openActivity(page);
    await page
      .getByRole("searchbox", { name: "Search transactions", exact: true })
      .fill("Spinneys");
    await expect(rows(page)).toHaveCount(1);
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export CSV", exact: true }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(
      /-transactions-\d{4}-\d{2}-\d{2}\.csv$/,
    );
    const csv = readFileSync((await download.path())!, "utf8");
    expect(csv).toContain("Spinneys");
    expect(csv).not.toContain("ENOC");
  });

  test("every category list on the page offers the same categories in the same order", async ({
    page,
  }) => {
    await openActivity(page);
    // Which household categories a list offers depends on the account, so
    // compare your own categories only.
    await startWithoutSampleHousehold(page);
    await navTo(page, "Activity");

    // 1. The category filter.
    const filter = await categoryOptionTexts(
      selectField(page, "Filter category"),
    );
    expect(filter).toEqual(
      expect.arrayContaining([
        "Food & dining",
        "Groceries",
        "Transport",
        "Shopping",
        "Bills & utilities",
        "Salary",
      ]),
    );

    // 2. The transaction editor (Quick add's More details), which also leaves an uncategorized row.
    const editor = await openFullEditor(page);
    const editorOptions = await categoryOptionTexts(
      editor.locator('select[name="category_id"]'),
    );
    // 2b. A split row's category, in the same editor.
    await editor
      .getByRole("button", { name: "Split across categories", exact: true })
      .click();
    const splitOptions = await categoryOptionTexts(
      selectField(editor, "Split 1 category"),
    );
    await editor.getByRole("button", { name: "Close dialog", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const payee = "Test category order";
    await addUncategorized(page, payee);

    // 3. The inline Categorize picker.
    await rowFor(page, payee).getByRole("button", { name: "Categorize", exact: true }).click();
    const picker = page.getByRole("combobox", { name: `Category for ${payee}` });
    await expect(picker).toBeFocused();
    await picker.press("ArrowDown");
    const inline = await inlineOptionTexts(page);
    await picker.press("Escape");
    await expect(picker).toHaveCount(0);

    // 4. Bulk edit.
    await rowCheckbox(page, "Spinneys").check();
    await rowCheckbox(page, "ENOC").check();
    await page.getByRole("button", { name: "Edit selected", exact: true }).click();
    const bulk = page.getByRole("dialog", { name: "Edit 2 transactions" });
    await expect(bulk).toBeVisible();
    const bulkOptions = await categoryOptionTexts(selectField(bulk, "Category"));
    await bulk.getByRole("button", { name: "Close dialog", exact: true }).click();
    await expect(bulk).toBeHidden();

    // 5. Quick add, opened with the "n" shortcut.
    await page.getByRole("heading", { name: "Activity", exact: true, level: 1 }).click();
    await page.keyboard.press("n");
    const quickAdd = page.getByRole("dialog", { name: "Add transaction" });
    await expect(quickAdd).toBeVisible();
    const quickAddOptions = await categoryOptionTexts(
      quickAdd.locator('select[name="category_id"]'),
    );
    await page.keyboard.press("Escape");
    await expect(quickAdd).toHaveCount(0);

    expect(editorOptions, "transaction editor").toEqual(filter);
    expect(splitOptions, "editor split row").toEqual(filter);
    expect(inline, "inline Categorize").toEqual(filter);
    expect(bulkOptions, "bulk edit").toEqual(filter);
    expect(quickAddOptions, "quick add").toEqual(filter);
  });
});
