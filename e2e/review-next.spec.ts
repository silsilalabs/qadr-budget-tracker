import { expect, test, type Page } from "@playwright/test";

async function demo(page: Page, native = false, arabic = false) {
  await page.clock.setFixedTime(new Date("2026-12-10T06:00:00Z"));
  await page.goto(native ? `${process.env.QADR_TEST_DEV_URL ?? "http://127.0.0.1:4184"}/?apk=1` : "/?login=1");
  await (native ? page : page.locator(".auth-form"))
    .getByRole("button", {
      name: arabic ? /تجريب|عرض|استكشف/ : /explore the demo/i,
    })
    .first()
    .click();
  await expect(
    page.locator(native ? ".m-dock-pill" : ".review-next"),
  ).toBeVisible();
}

test("one review number on Home, the sidebar and the review page; dismissal survives navigation within the session", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await demo(page);
  const card = page.getByRole("region", { name: "Review next" });
  // 7 new bank messages + 3 unread messages + 2 foreign amounts.
  await expect(card.getByText("12 to review", { exact: true })).toBeVisible();
  await expect(
    card.getByText("7 new from bank messages · 3 messages we couldn't read · 2 foreign amounts to confirm"),
  ).toBeVisible();
  const action = card.getByRole("button", { name: "Review", exact: true });
  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  await expect(nav.getByRole("button", { name: "To review: 12 to review" })).toBeVisible();
  await action.click();
  await expect(page.getByRole("heading", { level: 1, name: "To review" })).toBeVisible();
  await expect(page.getByText("12 to review", { exact: true })).toBeVisible();
  await nav.getByRole("button", { name: "Home", exact: true }).click();
  await card
    .getByRole("button", { name: "Dismiss for this session: 12 to review" })
    .click();
  await expect(action).toHaveCount(0);
  await nav.getByRole("button", { name: /^To review:/ }).click();
  await nav.getByRole("button", { name: "Home", exact: true }).click();
  await expect(action).toHaveCount(0);
  // Dismissal only hides the reminder, never the underlying items.
  await expect(nav.getByRole("button", { name: "To review: 12 to review" })).toBeVisible();
});

for (const theme of ["light", "dark"] as const) {
  for (const locale of ["en", "ar"] as const) {
    test(`review card fits desktop and phone in ${locale}, ${theme}`, async ({
      page,
    }) => {
      await page.addInitScript(
        ({ locale, theme }) => {
          localStorage.setItem("qadr.locale", locale);
          localStorage.setItem("qadr-theme", theme);
        },
        { locale, theme },
      );
      await demo(page, false, locale === "ar");
      await expect(page.locator("html")).toHaveAttribute(
        "dir",
        locale === "ar" ? "rtl" : "ltr",
      );
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.locator("#review-next-title")).toHaveText(
        locale === "ar" ? "المراجعة التالية" : "Review next",
      );
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        const violations = await page
          .locator(".review-next")
          .evaluate((card) => {
            const frame = card.getBoundingClientRect();
            return [...card.querySelectorAll("button, strong, p")]
              .filter((el) => {
                const r = el.getBoundingClientRect();
                return r.left < frame.left + 12 || r.right > frame.right - 12;
              })
              .map((el) => el.textContent);
          });
        expect(violations).toEqual([]);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
      }
    });
  }
}

test("mobile Home, More and the review screen show the same number", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await demo(page, true);
  await expect(page.getByText("12 to review", { exact: true })).toBeVisible();
  await page.getByText("12 to review", { exact: true }).click();
  await expect(page.locator(".m-sms-topbar")).toContainText("12 to review");
  await expect(
    page.getByText("7 new from bank messages · 3 messages we couldn't read · 2 foreign amounts to confirm"),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Couldn't read (3)" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Foreign amounts (2)" })).toBeVisible();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page
    .locator(".m-dock-pill")
    .getByRole("button", { name: "More", exact: true })
    .click();
  const row = page.getByRole("button", { name: /^To review/ });
  await expect(row).toContainText("12");
});
