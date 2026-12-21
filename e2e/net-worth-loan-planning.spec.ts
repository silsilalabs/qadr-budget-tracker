import { expect, test, type Page } from "@playwright/test";
import { selectField } from "./selectField";

async function openDemo(page: Page) {
  await page.goto("/?login=1");
  await page.getByRole("button", { name: /explore the demo/i }).click();
  await expect(page.getByRole("heading", { name: "Home", exact: true })).toBeVisible();
}

async function navTo(page: Page, name: string) {
  await page
    .getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("button", { name, exact: true })
    .click();
}

test("Net Worth explains itself, opts in tracking-only accounts without making them spending money, and deduplicates linked valuations", async ({
  page,
}) => {
  await openDemo(page);
  await navTo(page, "Accounts");

  // Mark Rainy day fund (savings) as off-budget (tracking-only)
  await page.getByRole("button", { name: "Edit Rainy day fund", exact: true }).click();
  const editAcc = page.getByRole("dialog", { name: /edit account/i });
  await editAcc.getByRole("radio", { name: "Off budget", exact: true }).click();
  await editAcc.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(editAcc).toBeHidden();

  await navTo(page, "Net Worth");
  const assetsStat = page
    .locator(".nw-stats article")
    .filter({ hasText: "Total Assets" })
    .getByRole("heading");
  const excludedRegion = page.getByRole("region", { name: "Excluded from Net Worth" });
  const includedRegion = page.getByRole("region", { name: "Included cash & credit accounts" });

  // Off-budget tracking account starts excluded
  await expect(excludedRegion).toContainText("Rainy day fund");
  await expect(includedRegion).not.toContainText("Rainy day fund");
  const assetsBeforeOptIn = await assetsStat.textContent();

  // Expand line-by-line breakdown to verify transparency
  await page.getByRole("button", { name: "Line-by-line breakdown" }).click();
  const explainRegion = page.getByRole("region", { name: "How Net Worth is calculated" });
  await expect(explainRegion).toContainText("Off-budget tracking account");
  await page.getByRole("button", { name: "Hide breakdown" }).click();

  // Explicitly opt the tracking account into Net Worth
  await excludedRegion.getByRole("button", { name: "Include in Net Worth" }).click();
  await expect(includedRegion).toContainText("Rainy day fund");
  await expect(includedRegion).toContainText("Tracking only · Included in Net Worth");
  await expect(assetsStat).not.toHaveText(assetsBeforeOptIn!);
  const assetsAfterOptIn = await assetsStat.textContent();

  // Verify the account is still off-budget on Accounts (never turned into spending money)
  await navTo(page, "Accounts");
  await expect(page.getByText(/Off budget/i).first()).toBeVisible();

  // Back on Net Worth: test "Existing account balance" prevents duplicate entry
  await navTo(page, "Net Worth");
  await page.getByRole("button", { name: "Add asset or liability" }).click();
  const addDialog = page.getByRole("dialog", { name: "Add asset or liability" });
  await addDialog.getByRole("radio", { name: "Existing account balance" }).click();
  await selectField(addDialog, "Account").selectOption({ label: "Rainy day fund (AED · Off budget)" });
  await expect(addDialog).toContainText("Already counted once in Net Worth");
  await expect(addDialog).toContainText("No duplicate entry is needed");

  // Switch to Separate valuation and link to Rainy day fund -> supersedes account balance to prevent double-counting
  await addDialog.getByRole("radio", { name: "Separate valuation" }).click();
  await addDialog.getByRole("textbox", { name: /^Name\b/ }).fill("Linked Brokerage Portfolio");
  await addDialog.getByLabel("Current value (AED)").fill("45000");
  await selectField(addDialog, "Link to existing account (optional)")
    .selectOption({ label: "Rainy day fund (AED)" });
  await addDialog.getByRole("button", { name: "Add item", exact: true }).click();
  await expect(addDialog).toBeHidden();

  await expect(page.getByText("Linked Brokerage Portfolio", { exact: true })).toBeVisible();
  await expect(includedRegion).not.toContainText("Rainy day fund");
  await expect(excludedRegion).toContainText("Rainy day fund");
  await expect(excludedRegion).toContainText('Valued separately via "Linked Brokerage Portfolio"');
  // Assets rose by (45,000 - 34,500) = 10,500, not +45,000 double-counted
  await expect(assetsStat).not.toHaveText(assetsAfterOptIn!);

  // Update valuation on the linked asset
  const linkedCard = page.locator(".nw-card").filter({ hasText: "Linked Brokerage Portfolio" });
  await linkedCard.getByRole("button", { name: /Update valuation/i }).click();
  const valDialog = page.getByRole("dialog", { name: /Update valuation for Linked Brokerage Portfolio/i });
  await valDialog.getByLabel("New value (AED)").fill("46500");
  await valDialog.getByRole("button", { name: "Save valuation" }).click();
  await expect(valDialog).toBeHidden();
  await expect(linkedCard).toContainText("46,500.00");
});

test("Loan payoff plan supports insufficient payment flags, fixed-rate linked recurring transfer, edited schedules, and positive balance protection", async ({
  page,
}) => {
  await openDemo(page);
  await navTo(page, "Accounts");

  // Classify Everyday credit card (negative balance) as a loan
  await page.getByRole("button", { name: "Edit Everyday credit card", exact: true }).click();
  let editAcc = page.getByRole("dialog", { name: /edit account/i });
  await editAcc.getByRole("button", { name: "Move to Loans", exact: true }).click();
  await page
    .getByRole("alertdialog", { name: "Move to Loans" })
    .getByRole("button", { name: "Move to Loans" })
    .click();

  // Also classify Cash wallet (positive balance) as a loan to test positive-balance guard
  await page.getByRole("button", { name: "Edit Cash wallet", exact: true }).click();
  editAcc = page.getByRole("dialog", { name: /edit account/i });
  await editAcc.getByRole("button", { name: "Move to Loans", exact: true }).click();
  await page
    .getByRole("alertdialog", { name: "Move to Loans" })
    .getByRole("button", { name: "Move to Loans" })
    .click();

  await navTo(page, "Net Worth");
  const loansRegion = page.getByRole("region", { name: "Loan accounts" });
  await expect(loansRegion).toBeVisible();

  // Positive-balance loan account is flagged and never treated as debt
  const positiveCard = loansRegion.locator(".nw-loan-card").filter({ hasText: "Cash wallet" });
  await expect(positiveCard).toContainText("Positive balance — not counted as debt");
  await expect(positiveCard.getByRole("button", { name: /Add payoff plan/i })).toHaveCount(0);

  // Negative-balance loan account: test insufficient payment warning first
  const debtCard = loansRegion.locator(".nw-loan-card").filter({ hasText: "Everyday credit card" });
  const balanceBefore = await debtCard.locator(".nw-loan-balance-col strong").textContent();
  await page.setViewportSize({ width: 1280, height: 620 });
  const openPlan = debtCard.getByRole("button", { name: /Add payoff plan/i });
  await openPlan.scrollIntoViewIfNeeded();
  const scrollBefore = await page.evaluate(() => window.scrollY);
  expect(scrollBefore).toBeGreaterThan(0);
  await openPlan.click();

  let planModal = page.getByRole("dialog", { name: "Add loan payoff plan" });
  await expect(planModal).toBeInViewport({ ratio: 0.95 });
  await expect(planModal.locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(planModal).toBeHidden();
  await expect(openPlan).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
  await openPlan.click();
  await planModal.getByRole("radio", { name: "Fixed rate (APR)" }).click();
  await planModal.getByLabel("Annual interest rate (APR %)").fill("24");
  await planModal.getByRole("radio", { name: "Planned estimate" }).click();
  await planModal.getByLabel(/Planned payment/i).fill("5");
  await expect(planModal).toContainText("Payment does not cover periodic interest");
  await planModal.getByRole("button", { name: "Save payoff plan" }).click();
  await expect(planModal).toBeHidden();

  await expect(debtCard).toContainText("Payment will not reduce this debt");

  // Edit plan to create & connect a recurring transfer from Everyday account
  await debtCard.getByRole("button", { name: /Edit payoff plan/i }).click();
  planModal = page.getByRole("dialog", { name: "Edit loan payoff plan" });
  await planModal.getByLabel("Annual interest rate (APR %)").fill("12");
  await planModal.getByRole("radio", { name: "New recurring payment" }).click();
  await selectField(planModal, "Pay from account").selectOption({ label: "Everyday account (AED)" });
  await planModal.getByLabel(/Payment amount/i).fill("500");
  await planModal.getByRole("button", { name: "Save payoff plan" }).click();
  await expect(planModal).toBeHidden();

  await expect(debtCard).toContainText("Est. payoff month");
  await expect(debtCard).toContainText("Principal");
  await expect(debtCard).toContainText("Est. interest");
  await expect(debtCard).toContainText("Everyday credit card payment");
  // Balance must remain untouched by the forecast
  await expect(debtCard.locator(".nw-loan-balance-col strong")).toHaveText(balanceBefore!);

  // Open assumptions & schedule preview
  await debtCard.getByRole("button", { name: /Assumptions & preview/i }).click();
  await expect(debtCard).toContainText("Forecast assumptions");
  await expect(debtCard).toContainText("never posts transactions or rewrites account balances");
  const paymentsBefore = await debtCard
    .locator(".nw-loan-metric")
    .first()
    .textContent();

  // Edit the linked recurring schedule in Recurring and verify the loan payoff plan reflects the change
  await navTo(page, "Recurring");
  const schedRow = page
    .locator(".transaction-row, .recurring-item, .schedule-card, div")
    .filter({ hasText: "Everyday credit card payment" })
    .first();
  await schedRow.getByRole("button", { name: /Edit/i }).first().click();
  const recModal = page.getByRole("dialog");
  await recModal.getByRole("textbox", { name: /Amount/i }).fill("1000");
  await recModal.getByRole("button", { name: /Save/i }).click();
  await expect(recModal).toBeHidden();

  await navTo(page, "Net Worth");
  const updatedDebtCard = page
    .getByRole("region", { name: "Loan accounts" })
    .locator(".nw-loan-card")
    .filter({ hasText: "Everyday credit card" });
  const paymentsAfter = await updatedDebtCard
    .locator(".nw-loan-metric")
    .first()
    .textContent();
  expect(paymentsAfter).not.toBe(paymentsBefore);
});

test("Rent appears as a housing commitment in cash flow separate from debt payments without lowering today's Net Worth", async ({
  page,
}) => {
  await openDemo(page);
  await navTo(page, "Net Worth");

  const forwardRegion = page.getByRole("region", { name: "Forward cash flow commitments" });
  await expect(forwardRegion).toBeVisible();
  await expect(forwardRegion).toContainText("Housing / Rent (monthly)");
  await expect(forwardRegion).toContainText("6,500.00");
  await expect(forwardRegion).toContainText("Not a liability");

  // Jump directly to Recurring > Insights cash flow forecast
  await forwardRegion.getByRole("button", { name: /Cash flow forecast/i }).click();
  const housingPanel = page.getByRole("region", {
    name: "Housing commitments vs debt payments",
  });
  await expect(housingPanel).toBeVisible();
  await expect(housingPanel).toContainText("Apartment Rent");
  await expect(housingPanel).toContainText("6,500.00");

  // Upcoming tab shows the Housing / Rent badge on Apartment Rent
  await page.locator(".recurring-tab-btn", { hasText: "Upcoming" }).first().click();
  const rentRow = page.locator(".recurring-occ-row").filter({ hasText: "Apartment Rent" }).first();
  await expect(rentRow).toContainText("Housing / Rent");
});

test("Arabic RTL dark mode on narrow phone keeps Net Worth and Cash Flow Commitments aligned with zero horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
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

  // Open Net Worth via More menu on mobile nav
  await page.locator(".mobile-bottom-nav").getByRole("button", { name: /More|المزيد/i }).click();
  await page.getByRole("button", { name: /صافي الثروة/ }).first().click();

  await expect(page.getByText("كيف يُحسب صافي الثروة")).toBeVisible();
  await expect(page.getByText("الالتزامات النقدية المستقبلية")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  // Navigate to cash flow forecast in Arabic RTL dark mode
  await page.getByRole("button", { name: /توقعات التدفق النقدي/ }).click();
  await expect(page.getByText("التزامات السكن مقابل مدفوعات الديون")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
