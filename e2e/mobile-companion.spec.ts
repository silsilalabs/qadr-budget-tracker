import { expect, test } from "@playwright/test";
import { deleteSampleHousehold } from "./householdTabs";

for (const [width, theme] of [[320, "light"], [390, "dark"]] as const) {
  test(`companion navigation and transaction entry at ${width}px in ${theme}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 800 });
    await page.addInitScript(value => localStorage.setItem("qadr-theme", value), theme);
    await page.goto("http://127.0.0.1:4184/?apk=1");
    await page.getByRole("button", { name: /explore the demo/i }).click();
    const nav = page.getByRole("navigation", { name: "Primary navigation" });
    const capture = async (name: string) => {
      const path = testInfo.outputPath(name + ".png");
      await page.screenshot({ path });
      await testInfo.attach(name, { path, contentType: "image/png" });
    };
    await expect(nav.getByRole("button")).toHaveText(["Home", "Activity", "Accounts", "Insights", "More"]);
    for (const label of ["Home", "Activity", "Accounts", "Insights", "More"]) {
      const tab = nav.getByRole("button", { name: label, exact: true });
      await tab.click();
      await expect(tab).toHaveAttribute("aria-current", "page");
      await expect(page.getByRole("heading", { level: 1, name: label, exact: true })).toBeVisible();
      const rect = await tab.boundingBox();
      expect(rect!.width).toBeGreaterThanOrEqual(48);
      expect(rect!.height).toBeGreaterThanOrEqual(48);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await capture(label);
      if (label === "Insights") {
        await page.getByRole("tab", { name: "Budgets" }).click();
        await capture("Budgets");
      }
      if (label === "More") {
        await page.getByRole("button", { name: /SMS Inbox & Auto-Capture/ }).click();
        await capture("SMS review");
        await page.getByRole("button", { name: "Back", exact: true }).click();
        await expect(nav.getByRole("button", { name: "More" })).toHaveAttribute("aria-current", "page");
      }
    }
    await nav.getByRole("button", { name: "Home" }).click();
    const add = page.getByRole("button", { name: "Add transaction", exact: true });
    await add.click();
    const form = page.getByRole("dialog", { name: "Add transaction" });
    await expect(form).toBeVisible();
    await capture("Expense calculator");
    await form.getByRole("tab", { name: "Transfer" }).click();
    await form.getByRole("button", { name: "5", exact: true }).click();
    await form.getByLabel("Note", { exact: true }).fill("Companion demo transfer");
    await capture("Transfer");
    await form.getByRole("button", { name: /Add Transfer/ }).click();
    await expect(form).toBeHidden();
    await nav.getByRole("button", { name: "Activity" }).click();
    const record = page.getByRole("button", { name: /Companion demo transfer/i }).first();
    await record.click();
    const details = page.getByRole("dialog", { name: "Transaction details" });
    await expect(details).toBeVisible();
    await capture("Transaction details");
    await details.getByRole("button", { name: "Close" }).click();
    await expect(record).toBeFocused();
  });
}

test("native More opens the whole household page", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("http://127.0.0.1:4184/?apk=1");
  await page.getByRole("button", { name: /explore the demo/i }).click();
  const nav = page.getByRole("navigation", { name: "Primary navigation" });
  await nav.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "Household", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Household", exact: true })).toBeVisible();
  await deleteSampleHousehold(page);
  await page.getByLabel("New household name", { exact: true }).fill("Phone home");
  await page.getByRole("button", { name: "Create household", exact: true }).click();
  await page.getByRole("button", { name: "Create household account" }).click();
  const accountDialog = page.getByRole("dialog");
  await accountDialog.getByLabel(/Account name/i).fill("Joint groceries");
  await accountDialog.getByRole("button", { name: "Add account", exact: true }).click();
  const joint = page.locator(".household-share-item").filter({ hasText: "Joint groceries" });
  await expect(joint).toContainText("Household account");
  await expect(joint.getByRole("checkbox")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Generate invite code", exact: true })).toBeVisible();
  await expect(page.getByText("Shared categories", { exact: true })).toBeVisible();
});

test("native title bar stays put, Add only on Home and Activity", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 745 });
  await page.goto("http://127.0.0.1:4184/?apk=1");
  await page.getByRole("button", { name: /explore the demo/i }).click();
  const nav = page.getByRole("navigation", { name: "Primary navigation" });
  const add = page.getByRole("button", { name: "Add transaction", exact: true });
  for (const [label, hasAdd] of [["Home", true], ["Activity", true], ["Accounts", false], ["Insights", false], ["More", false]] as const) {
    await nav.getByRole("button", { name: label, exact: true }).click();
    await expect(add).toHaveCount(hasAdd ? 1 : 0);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const title = page.getByRole("heading", { level: 1, name: label, exact: true });
    await expect(title).toBeInViewport();
    expect((await title.boundingBox())!.y).toBeLessThan(60);
  }
  await page.getByRole("button", { name: /SMS Inbox & Auto-Capture/ }).click();
  await expect(add).toHaveCount(0);
});

test("native Bank Links list scrolls past five links", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 745 });
  const links = Array.from({ length: 7 }, (_, i) => ({
    id: `link-${i}`, account_id: "current", senders: [`BANK${i}`], enabled: true, card_last4: "", created_at: 0, last_synced_at: 0,
  }));
  await page.addInitScript(value => localStorage.setItem("qadr.mobile.smsLinks.v1:demo", JSON.stringify(value)), links);
  await page.goto("http://127.0.0.1:4184/?apk=1");
  await page.getByRole("button", { name: /explore the demo/i }).click();
  await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: /SMS Inbox & Auto-Capture/ }).click();
  await page.getByRole("tab", { name: "Bank Links" }).click();
  // The list used to be squeezed to the screen height and its card clipped
  // the bottom links, so nothing could scroll to them.
  const clipped = await page.evaluate(() => {
    const list = document.querySelector(".m-sms-body .m-list-card")!;
    const cards = list.querySelectorAll(".m-sms-link-card");
    return cards[cards.length - 1].getBoundingClientRect().bottom - list.getBoundingClientRect().bottom;
  });
  expect(clipped).toBeLessThanOrEqual(1);
  const lastEdit = page.locator(".m-sms-link-card").last().getByRole("button", { name: "Edit" });
  await page.mouse.move(195, 400);
  await page.mouse.wheel(0, 4000);
  await expect(lastEdit).toBeInViewport({ ratio: 1 });
  await lastEdit.click();
  await expect(page.getByRole("heading", { name: "Edit SMS Account Link" })).toBeVisible();
});

test("native Accounts puts off-budget accounts in their own section", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("http://127.0.0.1:4184/?apk=1");
  await page.getByRole("button", { name: /explore the demo/i }).click();
  await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("button", { name: "Accounts" }).click();
  const offSection = page.getByRole("region", { name: "Off budget" });
  await expect(offSection).toHaveCount(0);
  await page.getByRole("button", { name: /Rainy day fund/ }).click();
  await page.getByRole("button", { name: "Edit Account" }).click();
  const editor = page.locator("dialog[open]");
  await editor.getByText("Off budget", { exact: true }).click();
  await editor.getByRole("button", { name: /^Save/ }).click();
  await expect(offSection.getByRole("button", { name: /Rainy day fund/ })).toBeVisible();
  await expect(offSection.getByText("Not in net worth, totals or reports")).toBeVisible();
  await expect(page.getByRole("button", { name: /Everyday account/ })).toHaveCount(1);
  await expect(offSection.getByRole("button", { name: /Everyday account/ })).toHaveCount(0);
});
