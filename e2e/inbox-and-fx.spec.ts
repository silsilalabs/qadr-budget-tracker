import { expect, test, type Page } from "@playwright/test";
import { BRAND } from "./brand";
import { enterDemo, navTo, topDialog } from "./demoHelpers";
import { selectField } from "./selectField";

/*
 * Web Inbox (triage) page and FX review page, in demo mode.
 *
 * Demo data (src/demo.ts) stages seven pending SMS alerts, grouped by merchant:
 *   Talabat (3, Everyday credit card, suggested Food & dining),
 *   Sample Coffee Roasters (2, Everyday account),
 *   Credit Card Payment Received (1, card repayment, shown as a transfer),
 *   Carrefour Market (1, Everyday account, suggested Groceries).
 * and four foreign-currency transactions for FX review:
 *   Sample Store London (GBP, estimated), Sample Bistro Paris (EUR, estimated),
 *   Sample Ramen Tokyo (JPY, user-confirmed), Sample Cloud Software (USD account).
 */

const TALABAT = "Talabat";
const COFFEE = "Sample Coffee Roasters";
const CARD_PAYMENT = "Credit Card Payment Received";
const CARREFOUR = "Carrefour Market";

/** The To review sidebar entry carries a count badge, so its name only starts with "To review". */
async function openInbox(page: Page) {
  await page.locator("aside nav").getByRole("button", { name: /^To review/ }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "To review", exact: true }),
  ).toBeVisible();
}

/** Foreign amounts are a tab of the To review page. */
async function openFxReview(page: Page) {
  await openInbox(page);
  await page.getByRole("radio", { name: /Foreign amounts \(2\)/ }).click();
  await expect(page.getByRole("heading", { name: "Converted amounts" })).toBeVisible();
}

/** A staged merchant card: the innermost block holding both its name and its Dismiss button. */
function stagedCard(page: Page, label: string) {
  return page
    .locator("div")
    .filter({ has: page.getByText(label, { exact: true }) })
    .filter({ has: page.getByRole("button", { name: "Dismiss", exact: true }) })
    .last();
}

/** An "Uncategorised in Ledger" merchant card: its name plus its apply/convert button. */
function uncatCard(page: Page, label: string) {
  return page
    .locator("div")
    .filter({ has: page.getByText(label, { exact: true }) })
    .filter({ has: page.getByRole("button", { name: /Apply to all|Convert to transfer/ }) })
    .last();
}

const merchantName = (page: Page, label: string) =>
  page.getByText(label, { exact: true });

function fxRow(page: Page, payee: string) {
  return page.getByRole("row").filter({ hasText: payee });
}

test.describe("Inbox (triage) page", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await enterDemo(page);
  });

  test("opens from the sidebar with one page title and the staged merchant groups", async ({ page }) => {
    // The badge counts the 7 new bank messages, 3 unread messages and 2 foreign amounts.
    await expect(
      page.locator("aside nav").getByRole("button", { name: /^To review/ }).locator(".web-nav-badge"),
    ).toHaveText("12");
    await openInbox(page);

    // The page title appears once, at any heading level.
    await expect(page.getByRole("heading", { name: "To review", exact: true })).toHaveCount(1);
    await expect(page.getByText("12 to review", { exact: true })).toBeVisible();

    await expect(page.getByRole("radio", { name: /From bank messages \(7\)/ })).toBeVisible();
    await expect(page.getByRole("radio", { name: /Needs a category \(0\)/ })).toBeVisible();
    await expect(page.getByRole("radio", { name: /Couldn't read \(\d+\)/ })).toBeVisible();
    await expect(page.getByRole("radio", { name: /By merchant \(4\)/ })).toBeVisible();
    await expect(page.getByText("4 merchants · 7 transactions")).toBeVisible();

    for (const label of [TALABAT, COFFEE, CARD_PAYMENT, CARREFOUR]) {
      await expect(merchantName(page, label)).toBeVisible();
    }
    await expect(stagedCard(page, TALABAT).getByRole("button", { name: /Approve \(3\)/ })).toBeVisible();
    await expect(stagedCard(page, COFFEE).getByRole("button", { name: /Approve \(2\)/ })).toBeVisible();
    await expect(stagedCard(page, CARD_PAYMENT).getByText("Card payment / transfer")).toBeVisible();
  });

  test("Home review card opens the Inbox", async ({ page }) => {
    await page
      .getByRole("region", { name: "Review next" })
      .getByRole("button", { name: "Review", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { level: 1, name: "To review", exact: true }),
    ).toBeVisible();
    await expect(
      page.locator("aside nav").getByRole("button", { name: /^To review/ }),
    ).toHaveAttribute("aria-current", "page");
  });

  test("page header has no generic Add transaction action on the Inbox", async ({ page }) => {
    await openInbox(page);
    // Inbox is for sorting staged alerts; a manual "Add transaction" button does not belong here.
    await expect(
      page.locator("#workspace-heading").getByRole("button", { name: "Add transaction" }),
    ).toHaveCount(0);
  });

  test("account filter narrows the staged groups and can be cleared", async ({ page }) => {
    await openInbox(page);
    const filter = selectField(page, "Filter by account");
    await expect(filter).toHaveValue("");

    await filter.selectOption({ label: "Everyday credit card (AED)" });
    await expect(page.getByText("2 merchants · 4 transactions")).toBeVisible();
    await expect(page.getByRole("radio", { name: /By merchant \(2\)/ })).toBeVisible();
    await expect(merchantName(page, TALABAT)).toBeVisible();
    await expect(merchantName(page, CARD_PAYMENT)).toBeVisible();
    await expect(merchantName(page, COFFEE)).toHaveCount(0);
    await expect(merchantName(page, CARREFOUR)).toHaveCount(0);

    await filter.selectOption({ label: "Everyday account (AED)" });
    await expect(page.getByText("2 merchants · 3 transactions")).toBeVisible();
    await expect(merchantName(page, COFFEE)).toBeVisible();
    await expect(merchantName(page, CARREFOUR)).toBeVisible();
    await expect(merchantName(page, TALABAT)).toHaveCount(0);

    await filter.selectOption({ label: "Cash wallet (AED)" });
    await expect(page.getByText("0 merchants · 0 transactions")).toBeVisible();
    for (const label of [TALABAT, COFFEE, CARD_PAYMENT, CARREFOUR]) {
      await expect(merchantName(page, label)).toHaveCount(0);
    }
    // The tab still counts everything staged; the filter only hides groups.
    await expect(page.getByRole("radio", { name: /From bank messages \(7\)/ })).toBeVisible();

    await filter.selectOption({ label: "All accounts" });
    await expect(page.getByText("4 merchants · 7 transactions")).toBeVisible();
  });

  test("merchant search filters the staged groups", async ({ page }) => {
    await openInbox(page);
    const search = page.getByPlaceholder("Filter merchants…");
    await search.fill("coffee");
    await expect(page.getByText("1 merchant · 2 transactions")).toBeVisible();
    await expect(merchantName(page, COFFEE)).toBeVisible();
    await expect(merchantName(page, TALABAT)).toHaveCount(0);

    await search.fill("no such merchant");
    await expect(page.getByText("0 merchants · 0 transactions")).toBeVisible();

    await search.fill("");
    await expect(page.getByText("4 merchants · 7 transactions")).toBeVisible();
  });

  test("Individual view lists every staged alert and By merchant groups them again", async ({ page }) => {
    await openInbox(page);
    await page.getByRole("radio", { name: "Individual", exact: true }).click();
    await expect(merchantName(page, TALABAT)).toHaveCount(3);
    await expect(merchantName(page, COFFEE)).toHaveCount(2);
    await expect(merchantName(page, CARD_PAYMENT)).toHaveCount(1);
    await expect(merchantName(page, CARREFOUR)).toHaveCount(1);
    await expect(page.getByRole("button", { name: /Approve \(\d+\)/ })).toHaveCount(0);

    await page.getByRole("radio", { name: /By merchant \(4\)/ }).click();
    await expect(merchantName(page, TALABAT)).toHaveCount(1);
    await expect(stagedCard(page, TALABAT).getByRole("button", { name: /Approve \(3\)/ })).toBeVisible();
  });

  test("type select switches a group between expense, income and transfer controls", async ({ page }) => {
    await openInbox(page);
    const type = selectField(page, `Type for ${COFFEE}`);
    await expect(type).toHaveValue("expense");
    await expect(selectField(page, `Category for ${COFFEE}`)).toBeVisible();

    // Income can take a category too, but doesn't inherit the spending suggestion.
    await type.selectOption("income");
    const incomeCategory = selectField(page, `Category for ${COFFEE}`);
    await expect(incomeCategory).toBeVisible();
    await expect(incomeCategory).toHaveValue("");
    await incomeCategory.selectOption({ label: "Salary" });
    await expect(incomeCategory).toHaveValue(/.+/);

    await type.selectOption("transfer");
    const from = selectField(page, `From account for ${COFFEE}`);
    const to = selectField(page, `To account for ${COFFEE}`);
    await expect(from).toHaveValue("current");
    await expect(to).toHaveValue("savings");
    await expect(
      stagedCard(page, COFFEE).getByRole("button", { name: /Record transfer \(2\)/ }),
    ).toBeEnabled();

    await type.selectOption("expense");
    await expect(selectField(page, `Category for ${COFFEE}`)).toBeVisible();
    await expect(from).toHaveCount(0);
  });

  test("changing a group's category before approving imports it with that category", async ({ page }) => {
    await openInbox(page);
    const card = stagedCard(page, TALABAT);
    await selectField(page, `Category for ${TALABAT}`).selectOption({ label: "Groceries" });
    await expect(selectField(page, `Category for ${TALABAT}`)).toHaveValue("groceries");
    await card.getByLabel("Remember as rule").check();
    await card.getByRole("button", { name: /Approve \(3\)/ }).click();

    await expect(page.getByText(`Approved 3 transactions for ${TALABAT}.`)).toBeVisible();
    await expect(merchantName(page, TALABAT)).toHaveCount(0);
    await expect(page.getByRole("radio", { name: /From bank messages \(4\)/ })).toBeVisible();
    await expect(
      page.locator("aside nav").getByRole("button", { name: /^To review/ }).locator(".web-nav-badge"),
    ).toHaveText("9");

    await navTo(page, "Activity");
    const row = page
      .locator("tr, li.tx-card")
      .filter({ hasText: TALABAT })
      .filter({ visible: true })
      .first();
    await expect(row).toBeVisible();
    await expect(row).toContainText("Groceries");
  });

  test("approving a single-merchant group with its suggested category", async ({ page }) => {
    await openInbox(page);
    await selectField(page, `Category for ${CARREFOUR}`).selectOption({ label: "Groceries" });
    await stagedCard(page, CARREFOUR).getByRole("button", { name: /Approve \(1\)/ }).click();
    await expect(page.getByText(`Approved 1 transaction for ${CARREFOUR}.`)).toBeVisible();
    await expect(merchantName(page, CARREFOUR)).toHaveCount(0);
    await expect(page.getByText("3 merchants · 6 transactions")).toBeVisible();
  });

  test("transfer pairing From and To selects guard against the same account", async ({ page }) => {
    await openInbox(page);
    const card = stagedCard(page, CARD_PAYMENT);
    await expect(selectField(page, `Type for ${CARD_PAYMENT}`)).toHaveValue("transfer");

    const from = selectField(page, `From account for ${CARD_PAYMENT}`);
    const to = selectField(page, `To account for ${CARD_PAYMENT}`);
    await expect(from).toHaveValue("current");
    await expect(to).toHaveValue("card");
    await expect(from.locator("option", { hasText: "From: Everyday account" })).toHaveCount(1);
    await expect(to.locator("option", { hasText: "To: Everyday credit card" })).toHaveCount(1);

    const record = card.getByRole("button", { name: /Record transfer \(1\)/ });
    await expect(record).toBeEnabled();

    // Same account on both sides is not a transfer.
    await to.selectOption({ label: "To: Everyday account (AED)" });
    await expect(to).toHaveValue("current");
    await expect(record).toBeDisabled();

    // Pick a different source and the transfer can be recorded.
    await from.selectOption({ label: "From: Rainy day fund (AED)" });
    await expect(from).toHaveValue("savings");
    await expect(record).toBeEnabled();
    await record.click();

    await expect(page.getByText(`Recorded 1 transfer for ${CARD_PAYMENT}.`)).toBeVisible();
    await expect(merchantName(page, CARD_PAYMENT)).toHaveCount(0);
    await expect(page.getByRole("radio", { name: /From bank messages \(6\)/ })).toBeVisible();
  });

  test("dismissing a whole group and a single alert", async ({ page }) => {
    await openInbox(page);
    await stagedCard(page, COFFEE).getByRole("button", { name: "Dismiss", exact: true }).click();
    await expect(page.getByText(`Dismissed 2 staged alerts for ${COFFEE}.`)).toBeVisible();
    await expect(merchantName(page, COFFEE)).toHaveCount(0);
    await expect(page.getByRole("radio", { name: /From bank messages \(5\)/ })).toBeVisible();

    const card = stagedCard(page, TALABAT);
    await card.getByRole("button", { name: "Expand transactions" }).click();
    const singles = card.getByRole("button", { name: "Dismiss single alert" });
    await expect(singles).toHaveCount(3);
    await singles.first().click();
    await expect(card.getByRole("button", { name: /Approve \(2\)/ })).toBeVisible();
    await expect(card.getByRole("button", { name: "Dismiss single alert" })).toHaveCount(2);
    await expect(page.getByRole("radio", { name: /From bank messages \(4\)/ })).toBeVisible();
  });

  test("Approve likely matches approves the suggested groups and leaves the transfer", async ({ page }) => {
    await openInbox(page);
    await page.getByRole("button", { name: /Approve likely matches \(\d+\)/ }).click();
    await expect(
      page.getByText(/^Approved \d+ likely matches across \d+ merchants\.$/),
    ).toBeVisible();
    // Talabat and Carrefour Market carry stored suggestions of 92% and 94%.
    await expect(merchantName(page, TALABAT)).toHaveCount(0);
    await expect(merchantName(page, CARREFOUR)).toHaveCount(0);
    // A likely transfer is never bulk-approved.
    await expect(merchantName(page, CARD_PAYMENT)).toBeVisible();
  });

  test("keyboard shortcuts dismiss and approve the focused group", async ({ page }) => {
    await openInbox(page);
    await expect(stagedCard(page, TALABAT)).toHaveAttribute("style", /1\.5px solid/);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

    // x dismisses the focused (first) group.
    await page.keyboard.press("x");
    await expect(page.getByText(`Dismissed 3 staged alerts for ${TALABAT}.`)).toBeVisible();
    await expect(merchantName(page, TALABAT)).toHaveCount(0);

    // j moves to the next group (Coffee -> Credit Card Payment), Enter approves it.
    // The focused card is drawn with a thicker accent border.
    await expect(stagedCard(page, COFFEE)).toHaveAttribute("style", /1\.5px solid/);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press("j");
    await expect(stagedCard(page, CARD_PAYMENT)).toHaveAttribute("style", /1\.5px solid/);
    await expect(stagedCard(page, COFFEE)).not.toHaveAttribute("style", /1\.5px solid/);
    await page.keyboard.press("Enter");
    await expect(page.getByText(`Recorded 1 transfer for ${CARD_PAYMENT}.`)).toBeVisible();
    await expect(merchantName(page, CARD_PAYMENT)).toHaveCount(0);
    await expect(merchantName(page, COFFEE)).toBeVisible();
  });

  test("Import all as Uncategorised moves everything to the Uncategorised tab", async ({ page }) => {
    await openInbox(page);
    await page.getByRole("button", { name: "Import all as Uncategorised" }).click();
    await expect(page.getByText(/^Imported 7 transactions as Uncategorised\./)).toBeVisible();
    await expect(page.getByRole("radio", { name: /From bank messages \(0\)/ })).toBeVisible();
    await expect(page.getByRole("radio", { name: /Needs a category \(7\)/ })).toBeVisible();
    await expect(page.getByPlaceholder("Filter uncategorised merchants…")).toBeVisible();
    for (const label of [TALABAT, COFFEE, CARD_PAYMENT, CARREFOUR]) {
      await expect(merchantName(page, label)).toBeVisible();
    }

    // Account filter on this tab.
    const filter = selectField(page, "Filter by account");
    await filter.selectOption({ label: "Everyday credit card (AED)" });
    await expect(merchantName(page, TALABAT)).toBeVisible();
    await expect(merchantName(page, CARD_PAYMENT)).toBeVisible();
    await expect(merchantName(page, COFFEE)).toHaveCount(0);
    await filter.selectOption({ label: "All accounts" });
    await expect(merchantName(page, COFFEE)).toBeVisible();

    // Categorise a group.
    const coffee = uncatCard(page, COFFEE);
    await expect(selectField(page, `Action for ${COFFEE}`)).toHaveValue("category");
    await coffee
      .locator("select")
      .filter({ has: page.locator("option", { hasText: "Choose a category…" }) })
      .selectOption({ label: "Food & dining" });
    await coffee.getByRole("button", { name: /Apply to all \(2\)/ }).click();
    await expect(page.getByText(`Categorised 2 transactions for ${COFFEE}.`)).toBeVisible();
    await expect(merchantName(page, COFFEE)).toHaveCount(0);
    await expect(page.getByRole("radio", { name: /Needs a category \(5\)/ })).toBeVisible();

    // Convert the card repayment to a transfer with the From / To selects.
    const payment = uncatCard(page, CARD_PAYMENT);
    await expect(selectField(page, `Action for ${CARD_PAYMENT}`)).toHaveValue("transfer");
    const from = selectField(page, `From account for ${CARD_PAYMENT}`);
    const to = selectField(page, `To account for ${CARD_PAYMENT}`);
    await expect(from).toHaveValue("current");
    await expect(to).toHaveValue("card");
    const convert = payment.getByRole("button", { name: /Convert to transfer \(1\)/ });
    await from.selectOption({ label: "From: Everyday credit card (AED)" });
    await expect(convert).toBeDisabled();
    await from.selectOption({ label: "From: Everyday account (AED)" });
    await expect(convert).toBeEnabled();
    await convert.click();
    await expect(
      page.getByText(`Converted 1 transaction for ${CARD_PAYMENT} to transfer.`),
    ).toBeVisible();
    await expect(merchantName(page, CARD_PAYMENT)).toHaveCount(0);
  });

  test("clearing every staged group shows the empty states", async ({ page }) => {
    await openInbox(page);
    const dismiss = page.getByRole("button", { name: "Dismiss", exact: true });
    await expect(dismiss).toHaveCount(4);
    for (let left = 4; left > 0; left--) {
      await dismiss.first().click();
      await expect(dismiss).toHaveCount(left - 1);
    }

    await expect(page.getByRole("heading", { name: "Nothing new from bank messages" })).toBeVisible();
    await expect(page.getByRole("radio", { name: /From bank messages \(0\)/ })).toBeVisible();
    await expect(selectField(page, "Filter by account")).toHaveCount(0);
    // Only the 3 unread messages and 2 foreign amounts are left to review.
    await expect(page.locator("aside nav .web-nav-badge")).toHaveText("5");
    await expect(
      page.locator("aside nav").getByRole("button", { name: "To review: 5 to review" }),
    ).toBeVisible();

    await page.getByRole("radio", { name: /Needs a category \(0\)/ }).click();
    await expect(
      page.getByRole("heading", { name: "Every transaction is categorised" }),
    ).toBeVisible();
  });

  test("Unparsed Formats lists demo clusters and dismissing them all empties the tab", async ({ page }) => {
    await openInbox(page);
    await page.getByRole("radio", { name: /Couldn't read \(\d+\)/ }).click();
    await expect(page.getByText(/^Unparsed formats on this device \(/)).toBeVisible();
    await expect(page.getByText("SAMPLE BANK", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("DIB", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("button", { name: `Teach ${BRAND.name}` }).first(),
    ).toBeVisible();

    const dismiss = page.getByRole("button", { name: /^Dismiss \(\d+\)$/ });
    await expect(dismiss.first()).toBeVisible();
    await expect(async () => {
      if (await dismiss.count()) await dismiss.first().click();
      await expect(dismiss).toHaveCount(0, { timeout: 1000 });
    }).toPass({ timeout: 15_000 });

    await expect(
      page.getByRole("heading", { name: "No unparsed SMS formats waiting" }),
    ).toBeVisible();
    await expect(page.getByRole("radio", { name: /Couldn't read \(0\)/ })).toBeVisible();
  });

  test("Unparsed formats can be encrypted for desktop and unlocked with the passphrase", async ({ page }) => {
    const passphrase = "sample-e2e-pairing-phrase";
    await openInbox(page);
    await page.getByRole("radio", { name: /Couldn't read \(\d+\)/ }).click();
    await page.getByRole("button", { name: "Encrypt & send to desktop" }).click();

    // The pairing passphrase box (it has no label) sits in the row with "Encrypt & sync".
    const uploadPass = page
      .locator("div")
      .filter({ has: page.getByRole("button", { name: "Encrypt & sync" }) })
      .last()
      .getByRole("textbox");
    await expect(uploadPass).not.toHaveValue("");
    await uploadPass.fill(passphrase);
    await page.getByRole("button", { name: "Encrypt & sync" }).click();
    await expect(
      page.getByText(/^Encrypted \d+ unparsed formats? and synced ciphertext for desktop teaching\./),
    ).toBeVisible();
    await expect(page.getByText(/^Encrypted formats from your phone \(\d+\)$/)).toBeVisible();
    await expect(page.getByText("Locked ciphertext").first()).toBeVisible();

    const unlockInput = page.getByPlaceholder(
      "Enter pairing passphrase (e.g. amber-cedar-falcon-harbor)",
    );
    await unlockInput.fill("not-the-right-phrase");
    await page.getByRole("button", { name: "Unlock locally" }).click();
    await expect(
      page.getByRole("alert").filter({
        hasText: "Passphrase didn't match any encrypted clusters. Check spelling and try again.",
      }),
    ).toBeVisible();

    await unlockInput.fill(passphrase);
    await unlockInput.press("Enter");
    await expect(
      page.getByText(/^Unlocked \d+ encrypted formats? locally in memory\.$/),
    ).toBeVisible();
    await expect(page.getByText("Decrypted locally").first()).toBeVisible();
    await expect(page.getByText("Locked ciphertext")).toHaveCount(0);
    // Once every cluster is unlocked the passphrase box goes away.
    await expect(unlockInput).toHaveCount(0);

    const deleteButtons = page.getByRole("button", { name: "Delete", exact: true });
    await expect(async () => {
      if (await deleteButtons.count()) await deleteButtons.first().click();
      await expect(deleteButtons).toHaveCount(0, { timeout: 1000 });
    }).toPass({ timeout: 15_000 });
    await expect(page.getByText(/^Encrypted formats from your phone/)).toHaveCount(0);
  });

  test("summary buttons open SMS Auto-Capture and the Inbox help article", async ({ page }) => {
    await openInbox(page);

    await page.getByRole("button", { name: "Bank message settings" }).click();
    const sms = topDialog(page);
    await expect(sms.getByRole("heading", { name: "SMS Auto-Capture" })).toBeVisible();
    await sms.getByRole("button", { name: "Close SMS Auto-Capture" }).click();
    await expect(page.getByRole("heading", { name: "SMS Auto-Capture" })).toHaveCount(0);

    await page.getByRole("button", { name: "Help about To review" }).click();
    const help = topDialog(page);
    await expect(help.getByRole("heading", { name: "Inbox triage" })).toBeVisible();
    await help.getByRole("button", { name: "Close", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Inbox triage" })).toHaveCount(0);
  });
});

test.describe("FX review page", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await enterDemo(page);
  });

  test("is a tab of To review, with no sidebar entry of its own", async ({ page }) => {
    await openFxReview(page);
    await expect(
      page.locator("aside nav").getByRole("button", { name: /^To review/ }),
    ).toHaveAttribute("aria-current", "page");
    await expect(page.locator("aside nav").getByRole("button", { name: "FX review" })).toHaveCount(0);
    await expect(
      page.getByRole("heading", { level: 1, name: "To review", exact: true }),
    ).toHaveCount(1);
  });

  test("page header has no generic Add transaction action on FX review", async ({ page }) => {
    await openFxReview(page);
    // FX review corrects existing rows; a manual "Add transaction" button does not belong here.
    await expect(
      page.locator("#workspace-heading").getByRole("button", { name: "Add transaction" }),
    ).toHaveCount(0);
  });

  test("Needs review and All tabs switch which rows are listed", async ({ page }) => {
    await openFxReview(page);
    const needsReview = page.getByRole("radio", { name: "To confirm", exact: true });
    const all = page.getByRole("radio", { name: "All", exact: true });
    await expect(needsReview).toHaveAttribute("aria-checked", "true");

    await expect(fxRow(page, "Sample Store London")).toContainText("Awaiting confirmation");
    await expect(fxRow(page, "Sample Bistro Paris")).toContainText("Awaiting confirmation");
    await expect(fxRow(page, "Sample Store London")).toContainText("Provider estimate");
    await expect(fxRow(page, "Sample Ramen Tokyo")).toHaveCount(0);

    await all.click();
    await expect(all).toHaveAttribute("aria-checked", "true");
    await expect(needsReview).toHaveAttribute("aria-checked", "false");
    await expect(fxRow(page, "Sample Ramen Tokyo")).toContainText("Exact");
    await expect(fxRow(page, "Sample Ramen Tokyo")).toContainText("User-confirmed rate");
    await expect(fxRow(page, "Sample Cloud Software")).toBeVisible();
    // A USD-account row billed in USD has nothing to correct.
    await expect(
      fxRow(page, "Sample Cloud Software").getByRole("button", { name: "Correct" }),
    ).toHaveCount(0);
  });

  test("currency, source and date filters narrow the list", async ({ page }) => {
    await openFxReview(page);
    const currency = selectField(page, "Currency");
    const source = selectField(page, "Source");

    await currency.selectOption("GBP");
    await expect(fxRow(page, "Sample Store London")).toBeVisible();
    await expect(fxRow(page, "Sample Bistro Paris")).toHaveCount(0);
    await currency.selectOption({ label: "All currencies" });
    await expect(fxRow(page, "Sample Bistro Paris")).toBeVisible();

    // The only user-confirmed row is already exact, so it is not under Needs review.
    await source.selectOption({ label: "User-confirmed rate" });
    await expect(page.getByText("Nothing to review for these filters.")).toBeVisible();
    await page.getByRole("radio", { name: "All", exact: true }).click();
    await expect(fxRow(page, "Sample Ramen Tokyo")).toBeVisible();
    await expect(fxRow(page, "Sample Store London")).toHaveCount(0);

    await source.selectOption({ label: "Provider estimate" });
    await expect(fxRow(page, "Sample Store London")).toBeVisible();
    await expect(fxRow(page, "Sample Bistro Paris")).toBeVisible();
    await expect(fxRow(page, "Sample Ramen Tokyo")).toHaveCount(0);
    await source.selectOption({ label: "All sources" });

    // A From date far in the future leaves nothing; clearing it brings the rows back.
    const from = page.getByLabel("From", { exact: true });
    await from.fill("2999-01-01");
    await expect(page.getByText("Nothing to review for these filters.")).toBeVisible();
    await from.fill("");
    await expect(fxRow(page, "Sample Store London")).toBeVisible();

    // A To date far in the past leaves nothing too.
    const to = page.getByLabel("To", { exact: true });
    await to.fill("2000-01-01");
    await expect(page.getByText("Nothing to review for these filters.")).toBeVisible();
    await to.fill("");
    await expect(fxRow(page, "Sample Store London")).toBeVisible();
  });

  test("correcting the account amount confirms the conversion", async ({ page }) => {
    await openFxReview(page);
    await fxRow(page, "Sample Store London").getByRole("button", { name: "Correct" }).click();

    const amountTab = page.getByRole("radio", { name: "Account amount (AED)" });
    await expect(amountTab).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("radio", { name: "Rate (1 GBP)" })).toBeVisible();
    const input = page.getByRole("textbox", { name: "Account amount", exact: true });
    await expect(input).toHaveValue("55.80");

    await input.fill("60.00");
    await page.getByRole("button", { name: "Save", exact: true }).click();

    // Now exact, so it leaves the Needs review list.
    await expect(fxRow(page, "Sample Store London")).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "Account amount", exact: true })).toHaveCount(0);

    await page.getByRole("radio", { name: "All", exact: true }).click();
    const row = fxRow(page, "Sample Store London");
    await expect(row).toContainText("Exact");
    await expect(row).toContainText("User-confirmed rate");
    await expect(row).toContainText("60.00");
    await expect(row).toContainText("1 GBP = 5 AED");
  });

  test("correcting by rate recalculates the account amount", async ({ page }) => {
    await openFxReview(page);
    await fxRow(page, "Sample Bistro Paris").getByRole("button", { name: "Correct" }).click();

    await page.getByRole("radio", { name: "Rate (1 EUR)" }).click();
    await expect(page.getByRole("radio", { name: "Rate (1 EUR)" })).toHaveAttribute("aria-checked", "true");
    const rate = page.getByRole("textbox", { name: "Rate", exact: true });
    await expect(rate).toHaveValue("3.98");

    await rate.fill("4");
    await rate.press("Enter");

    await expect(fxRow(page, "Sample Bistro Paris")).toHaveCount(0);
    await page.getByRole("radio", { name: "All", exact: true }).click();
    const row = fxRow(page, "Sample Bistro Paris");
    await expect(row).toContainText("Exact");
    await expect(row).toContainText("74.00");
    await expect(row).toContainText("1 EUR = 4 AED");
  });

  test("an invalid correction shows an error and Cancel leaves the row unchanged", async ({ page }) => {
    await openFxReview(page);
    const row = fxRow(page, "Sample Store London");
    await row.getByRole("button", { name: "Correct" }).click();
    await expect(row.getByRole("button", { name: "Correct" })).toHaveCount(0);

    const input = page.getByRole("textbox", { name: "Account amount", exact: true });
    await input.fill("0");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "Enter an amount greater than zero." }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(input).toHaveCount(0);
    await expect(row).toContainText("Awaiting confirmation");
    await expect(row.getByRole("button", { name: "Correct" })).toBeVisible();
  });
});
