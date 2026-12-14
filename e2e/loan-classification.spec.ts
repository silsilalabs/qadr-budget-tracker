import { expect, test, type Page } from "@playwright/test";

async function openDemo(page: Page, native: boolean) {
  await page.goto(native ? "http://127.0.0.1:4184/?apk=1" : "/?login=1");
  await page.getByRole("button", { name: /explore the demo/i }).click();
}

test("converts an existing account in place and reverses it", async ({
  page,
}) => {
  await openDemo(page, false);
  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  await nav.getByRole("button", { name: "Accounts", exact: true }).click();
  const name = "Everyday credit card";
  const account = page.getByRole("button", {
    name: `Edit ${name}`,
    exact: true,
  });
  const netWorth = nav.getByRole("button", { name: "Net Worth", exact: true });
  const accounts = nav.getByRole("button", { name: "Accounts", exact: true });
  await netWorth.click();
  const liabilitiesTotal = page
    .locator(".nw-stats")
    .locator("article")
    .filter({ hasText: "Total Liabilities" })
    .getByRole("heading");
  const before = await liabilitiesTotal.textContent();
  await expect(
    page.getByRole("region", { name: "Included cash & credit accounts" }),
  ).toContainText(name);
  await accounts.click();
  await account.click();
  const editor = page.getByRole("dialog", { name: /edit account/i });
  // Reclassifying saves only the metadata, not edits that happen to be in the form.
  await editor.locator('input[name="name"]').fill("Unsaved name");
  await editor
    .getByRole("button", { name: "Move to Loans", exact: true })
    .click();
  const confirmation = page.getByRole("alertdialog", { name: "Move to Loans" });
  await expect(confirmation).toContainText(
    /balance, transactions, budget status.*unchanged/,
  );
  await confirmation.getByRole("button", { name: "Move to Loans" }).click();
  const loans = page.getByRole("region", { name: "Loans" });
  await expect(loans.getByText(name, { exact: true })).toBeVisible();
  await expect(page.getByText("Unsaved name", { exact: true })).toHaveCount(0);
  await expect(
    loans.getByText("Credit card · AED", { exact: true }),
  ).toBeVisible();
  await netWorth.click();
  const all = page.getByRole("button", { name: /^All \(/ });
  const assets = page.getByRole("button", { name: /^Assets \(/ });
  const liabilities = page.getByRole("button", { name: /^Liabilities \(/ });
  const netWorthLoans = page.getByRole("region", { name: "Loan accounts" });
  await expect(netWorthLoans.getByText(name)).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Included cash & credit accounts" }),
  ).not.toContainText(name);
  await expect(liabilitiesTotal).toHaveText(before!);
  await assets.click();
  await expect(netWorthLoans).toBeHidden();
  await liabilities.click();
  await expect(netWorthLoans.getByText(name)).toBeVisible();
  await all.click();
  await expect(netWorthLoans.getByText(name)).toBeVisible();
  await accounts.click();
  await loans.getByText(name, { exact: true }).click();
  await expect(
    page.getByText("Spinneys", { exact: false }).first(),
  ).toBeVisible();
  await nav.getByRole("button", { name: "Accounts", exact: true }).click();
  const editLoan = loans.getByRole("button", {
    name: `Edit ${name}`,
    exact: true,
  });
  await editLoan.click();
  await editor.getByRole("button", { name: "Off budget", exact: true }).click();
  await editor
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await expect(editor).toBeHidden();
  await netWorth.click();
  await liabilities.click();
  await expect(netWorthLoans).toContainText(name);
  await expect(netWorthLoans).toContainText("Off budget");
  await expect(liabilitiesTotal).not.toHaveText(before!);
  await accounts.click();
  await editLoan.click();
  await editor.getByRole("button", { name: "On budget", exact: true }).click();
  await editor
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await expect(editor).toBeHidden();
  await editLoan.click();
  await editor
    .getByRole("button", { name: "Move out of Loans", exact: true })
    .click();
  await page
    .getByRole("alertdialog", { name: "Move out of Loans" })
    .getByRole("button", { name: "Move out of Loans" })
    .click();
  await expect(loans).toHaveCount(0);
  await expect(account).toBeVisible();
  await netWorth.click();
  await expect(netWorthLoans).toBeHidden();
  await expect(
    page.getByRole("region", { name: "Included cash & credit accounts" }),
  ).toContainText(name);
});

test.describe("loan conversion on the native shell", () => {
  test.use({
    hasTouch: true,
    viewport: { width: 390, height: 844 },
    colorScheme: "dark",
  });

  test("shows a positive-balance warning and keeps that balance unchanged", async ({
    page,
  }) => {
    await openDemo(page, true);
    await page
      .locator(".m-dock-pill")
      .getByRole("button", { name: "Accounts" })
      .tap();
    const account = page
      .locator(".m-acc-matte")
      .filter({ hasText: "Cash wallet" });
    const before = await account.textContent();
    await account.tap();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /edit account/i })
      .tap();
    await page
      .getByRole("dialog", { name: /edit account/i })
      .getByRole("button", { name: "Move to Loans" })
      .tap();
    const confirmation = page.getByRole("alertdialog", {
      name: "Move to Loans",
    });
    await expect(confirmation).toContainText(
      "It will stay positive and will not count as debt.",
    );
    await confirmation.getByRole("button", { name: "Move to Loans" }).tap();
    await expect(
      page.getByRole("region", { name: "Loans" }).locator(".m-acc-matte"),
    ).toHaveText(before!);
  });
});

test("phone web shows the loan conversion action in Arabic dark mode", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.addInitScript(() => {
    localStorage.setItem("qadr.locale", "ar");
    localStorage.setItem("qadr-theme", "dark");
  });
  await page.goto("/?login=1");
  await page
    .locator(".auth-form")
    .getByRole("button")
    .filter({ hasText: /تجريب|عرض|استكشف/ })
    .first()
    .click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page
    .locator(".mobile-bottom-nav")
    .getByRole("button", { name: "الحسابات", exact: true })
    .click();
  await page.locator(".phone-account-trigger").first().click();
  const accountSheet = page.getByRole("dialog");
  // This is the existing account sheet action, not the new loan button.
  await accountSheet
    .getByRole("button")
    .filter({ hasText: /edit account|تعديل الحساب|تحرير الحساب/i })
    .click();
  const edit = page.getByRole("dialog");
  await edit
    .getByRole("button", { name: "نقل إلى القروض", exact: true })
    .click();
  const confirmation = page.getByRole("alertdialog", {
    name: "نقل إلى القروض",
    exact: true,
  });
  await expect(confirmation).toBeVisible();
  await confirmation
    .getByRole("button", { name: "نقل إلى القروض", exact: true })
    .click();
  await expect(
    page.getByRole("region", { name: "القروض", exact: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});
