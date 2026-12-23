import { expect, test, type Page } from "@playwright/test";
import { selectField } from "./selectField";

async function openDemo(page: Page, native = false) {
  await page.clock.setFixedTime(new Date("2026-12-09T06:30:00Z"));
  await page.goto(native ? "http://127.0.0.1:4184/?apk=1" : "/?login=1");
  await page.getByRole("button", { name: /explore the demo/i }).click();
  await expect(
    page.getByRole("slider", { name: "Daily on-budget net worth" }),
  ).toBeVisible();
}

const sectionOrder = (page: Page) =>
  page
    .locator(".home-layout > .home-block[data-reorder-id]")
    .evaluateAll((blocks) => blocks.map((b) => (b as HTMLElement).dataset.reorderId));

test("Home edit mode hides and moves sections, and remembers the layout", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openDemo(page);
  await page.getByRole("button", { name: "Customize Home" }).click();
  const bar = page.getByRole("region", { name: "Customize Home" });
  await expect(bar).toBeVisible();

  await page.getByRole("button", { name: "Hide Where it went" }).click();
  const grip = page.getByRole("button", { name: "Drag to move Recent activity" });
  for (let i = 0; i < 4; i += 1) await grip.press("ArrowUp");
  expect((await sectionOrder(page))[0]).toBe("recent");

  await bar.getByRole("button", { name: "Done" }).click();
  await expect(bar).toHaveCount(0);
  await expect(page.locator(".panel.spending")).toHaveCount(0);
  await expect(
    page.locator(".home-layout > .home-block").first().locator(".panel.recent"),
  ).toHaveCount(1);

  await openDemo(page);
  await expect(page.locator(".panel.spending")).toHaveCount(0);
  await expect(
    page.locator(".home-layout > .home-block").first().locator(".panel.recent"),
  ).toHaveCount(1);

  await page.getByRole("button", { name: "Customize Home" }).click();
  const again = page.getByRole("region", { name: "Customize Home" });
  await again.getByRole("button", { name: "Reset layout" }).click();
  await again.getByRole("button", { name: "Done" }).click();
  await expect(page.locator(".panel.spending")).toHaveCount(1);
});

test("a section can be dragged to a new place by its grip", async ({ page }) => {
  // Tall enough that both grips sit on screen, away from the edges that
  // scroll the page while dragging.
  await page.setViewportSize({ width: 1440, height: 1800 });
  await openDemo(page);
  await page.getByRole("button", { name: "Customize Home" }).click();
  const grip = page.getByRole("button", { name: "Drag to move Your accounts" });
  const target = page.locator('.home-layout > .home-block[data-reorder-id="netWorth"]');
  const from = (await grip.boundingBox())!;
  const to = (await target.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + 12, { steps: 10 });
  await page.mouse.up();
  await expect.poll(async () => (await sectionOrder(page))[0]).toBe("accounts");
});

test("summary cards open Activity with the matching filter", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openDemo(page);
  await page.getByRole("button", { name: "See this period's income" }).click();
  await expect(selectField(page, "Filter type")).toHaveValue("income");

  await openDemo(page);
  await page.getByRole("button", { name: "See this period's expenses" }).click();
  await expect(selectField(page, "Filter type")).toHaveValue("expense");

  await openDemo(page);
  // The net balance card repeats the net worth figure, so it starts hidden.
  const openAll = page.getByRole("button", { name: "See this period's activity" });
  await expect(openAll).toHaveCount(0);
  await page.getByRole("button", { name: "Customize Home" }).click();
  await page.getByRole("button", { name: "Show Total net balance" }).click();
  await page.getByRole("region", { name: "Customize Home" }).getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Hide amounts" }).click();
  await expect(page.getByRole("button", { name: "Show amounts" })).toBeVisible();
  await openAll.click();
  await expect(selectField(page, "Filter type")).toHaveValue("");
});

test("three account cards stretch to fill the row", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openDemo(page);
  const home = page.getByRole("region", { name: /your accounts/i });
  await home.getByRole("button", { name: "Edit Home accounts" }).click();
  const picker = home.getByRole("group", { name: "Choose accounts to show on Home" });
  await picker.locator("input:checked").last().uncheck();
  await picker.getByRole("button", { name: "Save", exact: true }).click();
  const cards = home.locator(".account-card");
  await expect(cards).toHaveCount(3);
  const grid = (await home.locator(".account-grid").boundingBox())!;
  const boxes = await cards.evaluateAll((els) =>
    els.map((el) => el.getBoundingClientRect()).map((r) => ({ y: r.top, right: r.right, left: r.left })),
  );
  expect(new Set(boxes.map((b) => Math.round(b.y))).size).toBe(1);
  expect(Math.abs(Math.max(...boxes.map((b) => b.right)) - (grid.x + grid.width))).toBeLessThan(2);
  expect(Math.abs(Math.min(...boxes.map((b) => b.left)) - grid.x)).toBeLessThan(2);
});

test.describe("Home in the Android app", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("hides a section in edit mode and opens income from the summary", async ({ page }) => {
    await openDemo(page, true);
    const bankMessages = page.locator(".m-sms-strip").filter({ hasText: /Review/ });
    await expect(bankMessages).toHaveCount(1);
    await page.getByRole("button", { name: "Customize Home" }).click();
    await page.getByRole("button", { name: "Hide Bank messages" }).click();
    await page
      .getByRole("region", { name: "Customize Home" })
      .getByRole("button", { name: "Done" })
      .click();
    await expect(bankMessages).toHaveCount(0);

    await page.locator(".m-cf-open").first().click();
    await expect(page.locator(".sl-chip.sl-chip--selected")).toHaveText("Income");
  });
});
