import { expect, test, type Page } from "@playwright/test";

async function openDemo(page: Page, native = false) {
  await page.clock.setFixedTime(new Date("2026-12-09T06:30:00Z"));
  await page.goto(native ? "http://127.0.0.1:4184/?apk=1" : "/?login=1");
  await page.getByRole("button", { name: /explore the demo/i }).click();
  await expect(
    page.getByRole("slider", { name: "Daily on-budget net worth" }),
  ).toBeVisible();
}

test("Home shows a dated net-worth chart, conceals it when hidden and remembers up to eight account picks", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openDemo(page);
  await expect(
    page.getByRole("heading", { name: "On-budget net worth" }),
  ).toBeVisible();
  const slider = page.getByRole("slider", {
    name: "Daily on-budget net worth",
  });
  await expect(slider).toHaveAttribute("aria-valuetext", /9 Dec 2026.*AED/);
  const bounds = (await slider.boundingBox())!;
  await page.mouse.move(
    bounds.x + bounds.width / 4,
    bounds.y + bounds.height / 2,
  );
  await expect(slider).toHaveAttribute("aria-valuetext", /3 Dec 2026.*AED/);
  await slider.focus();
  await slider.press("ArrowLeft");
  await expect(slider).toHaveAttribute("aria-valuetext", /2 Dec 2026.*AED/);

  await page.getByRole("button", { name: "Hide amounts" }).click();
  await expect(slider).toHaveCount(0);
  await expect(page.locator(".home-worth-trend")).toHaveCount(0);
  // Hiding is one switch for the whole app and is kept between visits.
  await page.evaluate(() => localStorage.getItem("qadr.hideAmounts")).then((v) => expect(v).toBe("1"));
  await page.getByRole("button", { name: "Show amounts" }).click();
  await expect(slider).toBeVisible();

  const home = page.getByRole("region", { name: /your accounts/i });
  await expect(home.locator(".account-card")).toHaveCount(4);
  await expect(home.locator(".add-account-card")).toHaveCount(0);
  await home.getByRole("button", { name: "Add account" }).click();
  await expect(
    page.getByRole("dialog", { name: /add account/i }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();

  await home.getByRole("button", { name: "Edit Home accounts" }).click();
  const picker = home.getByRole("group", {
    name: "Choose accounts to show on Home",
  });
  const first = picker.getByRole("checkbox").first();
  const fifth = picker.getByRole("checkbox").nth(4);
  await expect(fifth).toBeEnabled();
  await first.uncheck();
  await fifth.check();
  const expected = await picker
    .locator("label:has(input:checked) bdi")
    .allTextContents();
  await picker.getByRole("button", { name: "Save", exact: true }).click();
  await expect(home.locator(".account-card h3")).toHaveText(expected);
  await openDemo(page);
  await expect(home.locator(".account-card h3")).toHaveText(expected);
});

test.describe("Home on touch screens", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("phone web scrubs the chart by touch", async ({ page }) => {
    await openDemo(page);
    const slider = page.getByRole("slider", {
      name: "Daily on-budget net worth",
    });
    const box = (await slider.boundingBox())!;
    await page.touchscreen.tap(
      box.x + box.width * 0.25,
      box.y + box.height / 2,
    );
    await expect(slider).not.toHaveAttribute("aria-valuetext", /9 Dec 2026/);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
  });

  test("the native shell starts on net worth and has compact account controls", async ({
    page,
  }) => {
    await openDemo(page, true);
    await expect(page.getByRole("tab", { name: "Balance" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const slider = page.getByRole("slider", {
      name: "Daily on-budget net worth",
    });
    const box = (await slider.boundingBox())!;
    await page.touchscreen.tap(
      box.x + box.width * 0.25,
      box.y + box.height / 2,
    );
    await expect(slider).not.toHaveAttribute("aria-valuetext", /9 Dec 2026/);
    await expect(page.locator(".m-mini-acc-card")).toHaveCount(4);
    await page.getByRole("button", { name: "Edit Home accounts" }).click();
    await expect(
      page.getByRole("group", { name: "Choose accounts to show on Home" }),
    ).toBeVisible();
  });
});

test("Arabic dark Home keeps the chart and account picker within the phone viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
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
  await expect(page.locator(".home-worth-scrubber")).toHaveCSS(
    "direction",
    "rtl",
  );
  await page
    .getByRole("button", { name: "تعديل حسابات الصفحة الرئيسية" })
    .click();
  await expect(
    page.getByRole("group", {
      name: "اختر الحسابات التي تظهر في الصفحة الرئيسية",
    }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});
