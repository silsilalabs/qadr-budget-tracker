import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readBrand, readThemeColors } from "../scripts/brand/brandAssets.ts";
import { currentListing } from "../scripts/store/listing.ts";

/*
 * Play Store screenshots, feature graphic and icon, drawn from demo mode so no real
 * data is ever shown. Everything reads the name, colours and captions from brand/ and
 * store/listing.json, so after a rename this redraws the whole set.
 *
 *   store/out/screenshots/phone/raw/NN-name.png   the app screen alone, 1080x1920
 *   store/out/screenshots/phone/NN-name.png       with a caption on the brand colour, 1080x1920
 *   store/out/feature-graphic.png                 1024x500
 *   store/out/icon-512.png                        512x512
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "store/out");
const RAW = join(OUT, "screenshots/phone/raw");
const FRAMED = join(OUT, "screenshots/phone");
// 432x768 CSS pixels at 2.5x gives 1080x1920, a 9:16 phone screenshot that qualifies
// for Play's larger promotional layouts (at least 1080px on each side).
const PHONE = { width: 432, height: 768 };
const SCALE = 2.5;

const brand = readBrand();
const colors = readThemeColors();
const listing = currentListing();
const css = readFileSync(join(ROOT, "brand/theme.css"), "utf8");
const highlight = css.match(/--sl-highlight:\s*(#[0-9a-fA-F]{6})/)?.[1] ?? "#F2B843";
const caption = (id: string) => listing.screenshots.find((s) => s.id === id)?.caption ?? "";

test.use({ viewport: PHONE, deviceScaleFactor: SCALE, locale: "en-US", timezoneId: "Asia/Dubai" });

async function openDemo(page: Page, theme: "light" | "dark") {
  await page.addInitScript((t) => {
    localStorage.setItem("qadr-theme", t);
    localStorage.setItem("qadr.locale", "en");
  }, theme);
  await page.goto("/?apk=1");
  await page.getByRole("button", { name: /explore the demo/i }).click();
  await expect(page.getByRole("navigation", { name: "Primary navigation" })).toBeVisible();
}

async function tab(page: Page, label: string) {
  await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("button", { name: label, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: label, exact: true })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
}

async function shoot(page: Page, id: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  mkdirSync(RAW, { recursive: true });
  await page.screenshot({ path: join(RAW, `${id}.png`), animations: "disabled", caret: "hide" });
}

test("phone screenshots", async ({ page }) => {
  await openDemo(page, "light");

  await tab(page, "Home");
  await shoot(page, "01-home");

  await page.getByRole("button", { name: "Add transaction", exact: true }).click();
  const form = page.getByRole("dialog", { name: "Add transaction" });
  await expect(form).toBeVisible();
  for (const key of ["4", "8", ".", "5", "0"]) {
    await form.getByRole("button", { name: key, exact: true }).click();
  }
  await shoot(page, "02-add");
  await page.keyboard.press("Escape");
  await expect(form).toBeHidden();

  await tab(page, "Activity");
  await shoot(page, "03-activity");

  await tab(page, "Insights");
  await shoot(page, "04-insights");
  await page.getByRole("tab", { name: "Budgets" }).click();
  await shoot(page, "05-budgets");

  await tab(page, "Accounts");
  await shoot(page, "06-accounts");

  await tab(page, "More");
  await page.getByRole("button", { name: "Household", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Household", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Try a sample household" }).click();
  const groceries = page.getByText("Weekly groceries").first();
  await expect(groceries).toBeVisible();
  // Frame the shared expenses, not the member list above them.
  const shared = page.locator(".household-section-label", { hasText: "Shared expenses" }).first();
  await shared.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await shoot(page, "07-household");
});

test("dark theme screenshot", async ({ page }) => {
  await openDemo(page, "dark");
  await tab(page, "Home");
  await shoot(page, "08-dark");
});

function dataUrl(path: string) {
  return `data:image/png;base64,${readFileSync(path).toString("base64")}`;
}

// Single quotes only: this goes inside a style="..." attribute.
const FONT = `font-family: Inter, 'Noto Sans', 'DejaVu Sans', system-ui, sans-serif;`;

test("captioned screenshots, feature graphic and icon", async ({ browser }) => {
  test.skip(!listing.screenshots.length);
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });

  for (const shot of listing.screenshots) {
    const raw = join(RAW, `${shot.id}.png`);
    await page.setContent(`<!doctype html><html><body style="margin:0">
      <div style="width:1080px;height:1920px;overflow:hidden;position:relative;box-sizing:border-box;
        background:linear-gradient(165deg, ${colors.iconBg} 0%, ${colors.primary} 100%);${FONT}">
        <div style="position:absolute;top:150px;left:96px;width:20px;height:20px;border-radius:50%;background:${highlight}"></div>
        <h1 style="margin:0;position:absolute;top:196px;left:96px;right:96px;color:${colors.onPrimary};
          font-size:76px;line-height:1.12;font-weight:700;letter-spacing:-0.02em">${escapeHtml(caption(shot.id))}</h1>
        <img src="${dataUrl(raw)}" style="position:absolute;top:470px;left:140px;width:800px;border-radius:48px;
          box-shadow:0 40px 90px rgba(0,0,0,.45);border:10px solid rgba(255,255,255,.14)">
      </div></body></html>`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: join(FRAMED, `${shot.id}.png`) });
  }

  // Feature graphic, 1024x500: the logo, name and line on the left, the Home screen on the right.
  await page.setViewportSize({ width: 1024, height: 500 });
  const logo = readFileSync(join(ROOT, "brand", brand.logoMaskable), "utf8");
  await page.setContent(`<!doctype html><html><body style="margin:0">
    <div style="width:1024px;height:500px;overflow:hidden;position:relative;
      background:linear-gradient(120deg, ${colors.iconBg} 0%, ${colors.primary} 100%);${FONT}">
      <div style="position:absolute;left:72px;top:112px;width:120px;height:120px;border-radius:28px;overflow:hidden;
        box-shadow:0 12px 30px rgba(0,0,0,.35)">${logo.replace("<svg ", '<svg width="120" height="120" ')}</div>
      <div style="position:absolute;left:72px;top:262px;width:470px;color:${colors.onPrimary}">
        <div style="font-size:72px;font-weight:700;letter-spacing:-0.02em;line-height:1">${escapeHtml(listing.featureGraphic.headline)}</div>
        <div style="margin-top:18px;font-size:28px;line-height:1.3;opacity:.92">${escapeHtml(listing.featureGraphic.subline)}</div>
      </div>
      <img src="${dataUrl(join(RAW, "01-home.png"))}" style="position:absolute;left:612px;top:48px;width:330px;
        border-radius:30px;box-shadow:0 30px 70px rgba(0,0,0,.45);border:6px solid rgba(255,255,255,.14);transform:rotate(-4deg)">
    </div></body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(OUT, "feature-graphic.png") });

  // Icon, 512x512 full-bleed square: Play rounds the corners itself.
  await page.setViewportSize({ width: 512, height: 512 });
  await page.setContent(`<!doctype html><html><body style="margin:0;background:transparent">
    ${logo.replace("<svg ", '<svg width="512" height="512" style="display:block" ')}</body></html>`);
  await page.screenshot({ path: join(OUT, "icon-512.png"), omitBackground: true });

  writeFileSync(join(OUT, "screenshots/captions.txt"),
    listing.screenshots.map((s) => `${s.id}: ${caption(s.id)}`).join("\n") + "\n");
  await page.close();
});

function escapeHtml(text: string) {
  return text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}
