import { expect, test, type Page } from "@playwright/test";
import { openHouseholdTab } from "./householdTabs";

/**
 * Layout guard: card content must not touch the card's edges, and no control may
 * fall back to the browser's default look (a sign of a class name with no CSS).
 *
 * Rule being checked: a `.panel` is a frame with no padding. Each direct child must
 * bring its own inset (`.panel-heading`, `.panel-body`, `.panel-footer`, a padded
 * list) or be marked `.panel-bleed` when it is meant to span the card (tables).
 */

const MIN_INSET = 12;
const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 1000 },
  { name: "phone", width: 390, height: 844 },
] as const;

async function openDemo(page: Page) {
  await page.goto("/?login=1");
  await page.getByRole("button", { name: /explore the demo/i }).click();
  await expect(page.getByRole("heading", { name: "Home", exact: true })).toBeVisible();
}

/**
 * Runs in the browser. Returns one line per problem found on the current screen.
 * With `scope` (a dialog), only cards inside that dialog are checked, and the
 * dialog's own children must sit at least `minInset` from its edges too.
 */
function auditScreen([minInset, scope]: [number, string | null]): string[] {
  const problems: string[] = [];
  const describe = (el: Element) =>
    `${el.tagName.toLowerCase()}${[...el.classList].map((c) => `.${c}`).join("")}`;
  const visible = (el: Element) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
  };
  const px = (v: string) => parseFloat(v) || 0;

  const root = scope ? document.querySelector(scope) : document;
  if (!root) return [`${scope} is not on the screen`];
  const frames = [...root.querySelectorAll(".panel, .card, .stat, .account-card, .horizon-card")].filter(
    (card) => scope || !card.closest(".modal, .mobile-sheet, [role='dialog']"),
  );
  // A dialog pads itself: its padding counts toward its children's inset.
  if (scope && root instanceof Element) frames.unshift(root);

  for (const card of frames) {
    if (!visible(card)) continue;
    const cr = card.getBoundingClientRect();
    const cs = getComputedStyle(card);
    const innerLeft = cr.left + px(cs.borderLeftWidth);
    const innerRight = cr.right - px(cs.borderRightWidth);
    for (const child of card.children) {
      if (!visible(child) || child.classList.contains("panel-bleed")) continue;
      const s = getComputedStyle(child);
      if (s.position === "absolute" || s.position === "fixed") continue;
      const r = child.getBoundingClientRect();
      const contentLeft = r.left + px(s.borderLeftWidth) + px(s.paddingLeft);
      const contentRight = r.right - px(s.borderRightWidth) - px(s.paddingRight);
      const left = Math.round(contentLeft - innerLeft);
      const right = Math.round(innerRight - contentRight);
      if (left < minInset || right < minInset) {
        problems.push(`${describe(card)} > ${describe(child)} is ${left}px / ${right}px from the card edge`);
      }
    }
  }

  for (const el of document.querySelectorAll(
    'button, select, progress, input[type="checkbox"], input[type="radio"]',
  )) {
    if (!visible(el)) continue;
    const s = getComputedStyle(el);
    const native =
      el.tagName !== "BUTTON"
        ? s.appearance !== "none"
        : s.borderTopStyle === "outset" ||
          s.backgroundColor === "rgb(239, 239, 239)" ||
          s.backgroundColor === "rgb(240, 240, 240)";
    if (native) {
      const label = (el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 40);
      problems.push(`${describe(el)} "${label}" has the browser's default look`);
    }
  }
  return problems;
}

type Screen = {
  name: string;
  open: (page: Page) => Promise<void>;
  /** CSS selector of a dialog to check instead of the page's cards. */
  dialog?: string;
};

function navTo(label: string): Screen["open"] {
  return async (page) => {
    await page
      .getByRole("navigation", { name: "Workspace navigation" })
      .getByRole("button", { name: new RegExp(`^${label}`) })
      .first()
      .click();
    await expect(page.locator("h1").first()).toBeVisible();
  };
}

const SCREENS: Screen[] = [
  { name: "Home", open: navTo("Home") },
  { name: "Activity", open: navTo("Activity") },
  { name: "Accounts", open: navTo("Accounts") },
  { name: "Insights", open: navTo("Insights") },
  { name: "To review", open: navTo("To review") },
  { name: "Budgets", open: navTo("Budgets") },
  ...["Schedules", "Suggestions", "Upcoming", "History", "Insights"].map<Screen>((tab) => ({
    name: `Recurring > ${tab}`,
    open: async (page) => {
      await navTo("Recurring")(page);
      await page.locator(".recurring-tab-btn", { hasText: tab }).first().click();
    },
  })),
  {
    name: "Goals (activity open)",
    open: async (page) => {
      await navTo("Goals")(page);
      // Each click turns "Show activity" into "Hide activity", so always take the first one left.
      const toggles = page.getByRole("button", { name: /show activity/i });
      while (await toggles.count()) await toggles.first().click();
    },
  },
  { name: "Net Worth", open: navTo("Net Worth") },
  { name: "Categories", open: navTo("Categories") },
  {
    name: "To review > Foreign amounts",
    open: async (page) => {
      await navTo("To review")(page);
      await page.getByRole("radio", { name: /^Foreign amounts/ }).click();
    },
  },
  { name: "Profile", open: sidebarButton("Profile") },
  { name: "Help", open: sidebarButton("Help") },
  // The sample household is added on the first Household tab, so these come after the
  // personal pages above.
  ...["Members", "Shared expenses", "Joint accounts", "Shared budgets", "Shared categories"].map<Screen>(
    (tab) => ({
      name: `Household > ${tab}`,
      open: async (page) => {
        await openHouseholdTab(page, tab);
        const sample = page.getByRole("button", { name: "Try a sample household" });
        if (await sample.isVisible()) {
          await sample.click();
          await expect(page.getByText("Added a sample household.", { exact: false })).toBeVisible();
          await openHouseholdTab(page, tab);
        }
        await expect(page.locator("h1").first()).toBeVisible();
      },
    }),
  ),
  {
    name: "Settings dialog",
    dialog: "dialog[open]",
    open: async (page) => {
      await page.locator("main").getByRole("button", { name: "Settings", exact: true }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
    },
  },
  {
    name: "Add transaction dialog",
    dialog: "dialog[open]",
    open: async (page) => {
      await navTo("Activity")(page);
      await page.locator(".page-heading").getByRole("button", { name: "Add transaction" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
    },
  },
  {
    name: "Add budget dialog",
    dialog: "dialog[open]",
    open: async (page) => {
      await navTo("Budgets")(page);
      await page.getByRole("button", { name: "Add budget" }).first().click();
      await expect(page.getByRole("dialog")).toBeVisible();
    },
  },
];

/** Opens a page from a sidebar button outside the main navigation (Profile, Help). */
function sidebarButton(label: string): Screen["open"] {
  return async (page) => {
    await page.locator("aside").getByRole("button", { name: label, exact: true }).click();
    await expect(page.locator("h1").first()).toBeVisible();
  };
}

for (const theme of ["light", "dark"] as const) {
  test(`cards keep their padding and no control looks native (${theme})`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize(VIEWPORTS[0]);
    await openDemo(page);
    await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
    const problems: string[] = [];
    for (const screen of SCREENS) {
      await page.setViewportSize(VIEWPORTS[0]);
      await screen.open(page);
      for (const viewport of VIEWPORTS) {
        await page.setViewportSize(viewport);
        await page.waitForTimeout(150);
        const args: [number, string | null] = [MIN_INSET, screen.dialog ?? null];
        for (const p of await page.evaluate(auditScreen, args)) {
          problems.push(`[${screen.name} @ ${viewport.name}] ${p}`);
        }
      }
      if (screen.dialog) {
        await page.keyboard.press("Escape");
        await expect(page.locator(screen.dialog)).toHaveCount(0);
      }
    }
    const unique = [...new Set(problems)];
    expect(unique, `Layout problems:\n${unique.join("\n")}`).toEqual([]);
  });
}
