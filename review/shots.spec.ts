import { expect, test, type Page } from "@playwright/test";
import { enterDemo, navTo } from "../e2e/demoHelpers";

const OUT = "review-shots";
async function shot(page: Page, name: string) {
  await page.waitForTimeout(450);
  await page.screenshot({ path: `${OUT}/${name}.png` });
}
async function quickAdd(page: Page) {
  await page.locator(".page-heading").getByRole("button", { name: "Add transaction", exact: true }).click();
  const dialog = page.getByRole("dialog").last();
  await expect(dialog.locator('input[name="amount"]')).toBeVisible();
  return dialog;
}
async function pickers(page: Page, p: string, phone = false) {
  if (phone) await page.locator(".quick-add-fab").click().catch(() => {});
  else await navTo(page, "Activity");
  const dialog = phone ? page.getByRole("dialog").last() : await quickAdd(page);
  await shot(page, `${p}-quick`);
  const boxes = dialog.getByRole("combobox");
  console.log(`${p} comboboxes: ${await boxes.count()}`);
  for (let i = 0; i < Math.min(await boxes.count(), 3); i++) {
    try {
      await boxes.nth(i).click();
      await shot(page, `${p}-quick-open${i}`);
      await page.keyboard.press("Escape");
    } catch (e) {
      console.log(`skip ${p} ${i}: ${e}`);
    }
  }
  try {
    await dialog.getByRole("button", { name: /Transfer/ }).first().click();
    await shot(page, `${p}-quick-transfer`);
  } catch (e) {
    console.log(`skip transfer ${e}`);
  }
  await page.keyboard.press("Escape");
}

test("desktop light", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await enterDemo(page);
  await pickers(page, "d");
  await page.keyboard.press("Escape");
  await navTo(page, "Household").catch(() => {});
  await shot(page, "d-household");
});

test("desktop dark", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await enterDemo(page);
  await page.getByRole("button", { name: /switch to dark mode/i }).click();
  await pickers(page, "dk");
});

test("arabic", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await enterDemo(page);
  await page.getByRole("button", { name: "Switch language" }).click();
  await page.waitForTimeout(500);
  await page.locator("aside nav button").nth(1).click();
  await page.locator(".page-heading").getByRole("button").filter({ hasText: /معاملة/ }).first().click().catch((e) => console.log(`skip ar add ${e}`));
  await shot(page, "ar-quick");
  const dialog = page.getByRole("dialog").last();
  await dialog.getByRole("combobox").nth(1).click().catch(() => {});
  await shot(page, "ar-quick-open");
});

test("phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enterDemo(page);
  await pickers(page, "p", true);
});
