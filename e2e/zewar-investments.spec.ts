import { expect, test, type Page } from "@playwright/test";

// A fake signed-in backend with a fake Zewar link, so the whole flow runs in the real app.
// Everything here is made up. The fake keeps its rows in localStorage, so they survive reloads,
// and `fake-zewar` holds what Zewar shares.
const FAKE_BACKEND = `
  import { normalizeRecord as __norm } from "/src/backendTypes.ts";
  import { parseZewarStatus as __parse } from "/src/zewarLink.ts";
  import { demoLedger as __demo } from "/src/demo.ts";
  const __db = () => JSON.parse(localStorage.getItem("fake-db") || "null");
  const __save = (db) => localStorage.setItem("fake-db", JSON.stringify(db));
  if (!__db()) {
    const l = __demo();
    __save({ ledger: { ...l, net_worth_metal_holdings: [] }, hidden: [], connected: true });
  }
  window.fakeCalls = [];
  const session = { token: "fake", user: { id: "fixture-owner", email: "owner@example.test", verified: true } };
  const listeners = new Set();
  const today = () => new Date().toISOString().slice(0, 10);
  const snapshotsOf = (db, id) => db.ledger.net_worth_snapshots.filter((s) => s.item_id === id);
  function addSnapshot(db, id, value, date, notes) {
    const revision = Math.max(0, ...snapshotsOf(db, id).map((s) => s.revision || 0)) + 1;
    db.ledger.net_worth_snapshots.push({ id: crypto.randomUUID(), item_id: id, value, date, notes, revision });
    const latest = snapshotsOf(db, id).sort((a, b) => b.date.localeCompare(a.date) || (b.revision || 0) - (a.revision || 0))[0];
    const item = db.ledger.net_worth_items.find((i) => i.id === id);
    item.current_value = latest.value;
    item.as_of_date = latest.date;
    return { item: __norm("net_worth_items", item), snapshots: snapshotsOf(db, id) };
  }
  function linkBody(db) {
    if (!db.connected) return { connected: false };
    const zewar = JSON.parse(localStorage.getItem("fake-zewar") || "{}");
    return { connected: true, itemId: db.itemId || null, holdings: [], canImport: false,
      syncedAt: new Date().toISOString(), shares: zewar.shares, investments: zewar.investments || [], hidden: db.hidden, canHide: true };
  }
  export const backend = {
    kind: "supabase", url: "https://synthetic.invalid", mfaMethod: "totp",
    subscribe: (l) => { listeners.add(l); return () => listeners.delete(l); },
    signOut: () => listeners.forEach((l) => l(null)),
    async getSession() { listeners.forEach((l) => l(session)); return session; },
    probeCollection: async () => true,
    list: async () => [],
    listCsvPresets: async () => [],
    loadCapturedAlerts: async () => ({ alerts: [], supported: true }),
    async load() { return __db().ledger; },
    async remove(t, id) {
      window.fakeCalls.push("remove:" + t);
      const db = __db();
      db.ledger[t] = (db.ledger[t] || []).filter((r) => r.id !== id);
      __save(db);
    },
    async saveNetWorthItemAtomic(draft, id) {
      const db = __db();
      if (!id && draft.zewar_id) {
        const existing = db.ledger.net_worth_items.find((i) => i.zewar_id === draft.zewar_id);
        if (existing) return { item: existing, snapshots: snapshotsOf(db, existing.id) };
      }
      let item = id && db.ledger.net_worth_items.find((i) => i.id === id);
      if (item) {
        const changed = draft.current_value !== item.current_value || draft.as_of_date !== item.as_of_date;
        Object.assign(item, { ...draft, zewar_id: item.zewar_id, id });
        __save(db);
        if (!changed) return { item, snapshots: snapshotsOf(db, id) };
        const out = addSnapshot(db, id, draft.current_value, draft.as_of_date, "Edited valuation");
        __save(db);
        return out;
      }
      item = { ...draft, id: crypto.randomUUID() };
      db.ledger.net_worth_items.push(item);
      const out = addSnapshot(db, item.id, draft.current_value, draft.as_of_date, "Initial valuation");
      __save(db);
      return out;
    },
    async saveNetWorthValuationAtomic(itemId, value, date, notes) {
      window.fakeCalls.push("value:" + notes);
      const db = __db();
      const out = addSnapshot(db, itemId, value, date, notes);
      __save(db);
      return out;
    },
    async zewarLink(request) {
      window.fakeCalls.push("zewar:" + request.action);
      const db = __db();
      if (request.action === "hide") db.hidden = request.ids;
      if (request.action === "attach") db.itemId = request.itemId;
      if (request.action === "disconnect") db.connected = false;
      __save(db);
      return __parse(linkBody(db));
    },
  };
`;

const ETF = "aaaaaaaa-0000-4000-8000-000000000001";
const FUND = "aaaaaaaa-0000-4000-8000-000000000002";
const HOME = "aaaaaaaa-0000-4000-8000-000000000003";
const UNPRICED = "aaaaaaaa-0000-4000-8000-000000000004";

const priceAt = new Date(Date.now() - 2 * 86_400_000).toISOString();
const ZEWAR = {
  shares: { jewellery: false, investments: true, property: true },
  investments: [
    { id: ETF, kind: "etf", name: "Example World ETF", valueFils: 1_250_000, costFils: 1_100_000, priceAt },
    { id: FUND, kind: "stock", name: "Sample Shares Co", valueFils: 420_000, costFils: 400_000, priceAt },
    { id: HOME, kind: "property", name: "Test Villa", valueFils: 200_000_000, costFils: 150_000_000, priceAt: null },
    { id: UNPRICED, kind: "stock", name: "Unpriced Ltd", valueFils: null, costFils: 10_000, priceAt: null },
  ],
};

async function open(page: Page, zewar: unknown = ZEWAR) {
  // Metal prices are down for the whole test: investments must not wait for them.
  await page.route(/gold-api|metal/i, (route) =>
    route.request().resourceType() === "fetch" || route.request().resourceType() === "xhr" ? route.abort() : route.continue(),
  );
  await page.route("**/src/client.ts*", async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    const body = source.replace(/export const backend = [\s\S]*?;\n/, FAKE_BACKEND);
    await route.fulfill({ response, body });
  });
  await page.addInitScript((value) => {
    if (!sessionStorage.getItem("keep-zewar")) localStorage.setItem("fake-zewar", value);
  }, JSON.stringify(zewar));
  await page.goto("http://127.0.0.1:4184/?login=1");
}

const nav = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Workspace navigation" }).getByRole("button", { name, exact: true }).click();
const card = (page: Page, name: string) => page.locator(".nw-card").filter({ has: page.getByRole("heading", { name, exact: true }) });
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/zewar-${name}.png`, fullPage: true });

test("Zewar investments are reviewed, listed by name, fold into one line, and can be removed one by one", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await open(page);
  await nav(page, "Net Worth");

  // Lookalikes here (a typed-in ETF) and a property with no mortgage are held for review.
  const panel = page.getByRole("region", { name: "From Zewar" });
  await expect(panel.getByText("3 new lines from Zewar may already be here.")).toBeVisible();
  await expect(panel.getByText("1 has no price in Zewar yet, so it isn't counted.")).toBeVisible();
  await expect(card(page, "Example World ETF")).toHaveCount(0);
  await shot(page, "waiting");

  await panel.getByRole("button", { name: "Review" }).click();
  const dialog = page.getByRole("dialog", { name: "New from Zewar" });
  await expect(dialog.getByText("Zewar counts the full value of a property.")).toBeVisible();
  await dialog.getByLabel("In Net Worth").first().selectOption({ label: "Add it, replacing Global ETF Portfolio from today" }).catch(async () => {
    // SelectField renders a custom picker; pick by clicking.
    await dialog.getByLabel("In Net Worth").first().click();
    await page.getByRole("option", { name: "Add it, replacing Global ETF Portfolio from today" }).click();
  });
  await expect(dialog.getByText("The old item keeps its past values and counts as zero from today.")).toBeVisible();
  await shot(page, "review");
  await dialog.screenshot({ path: "test-results/zewar-review-dialog.png" });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  await expect(card(page, "Example World ETF")).toBeVisible();
  await expect(card(page, "Example World ETF").getByText("From Zewar")).toBeVisible();
  await expect(card(page, "Example World ETF").getByText(/Price from/)).toBeVisible();
  await expect(card(page, "Example World ETF").getByRole("button", { name: /^Edit/ })).toHaveCount(0);
  await expect(card(page, "Sample Shares Co")).toBeVisible();
  await expect(card(page, "Test Villa")).toBeVisible();
  // The typed-in ETF keeps its history and counts nothing from today.
  await expect(card(page, "Global ETF Portfolio").locator(".nw-value")).toHaveText(/^AED\s*0\.00$/);
  await shot(page, "listed");

  // Fold into one line and back.
  await panel.getByRole("button", { name: "Show as one line" }).click();
  await expect(card(page, "Investments")).toBeVisible();
  await expect(card(page, "Example World ETF")).toHaveCount(0);
  await expect(card(page, "Investments").getByText("2 items from Zewar")).toBeVisible();
  // Property stays its own row.
  await expect(card(page, "Test Villa")).toBeVisible();
  await shot(page, "folded");
  await card(page, "Investments").getByRole("button", { name: "Show each one" }).click();
  await expect(card(page, "Example World ETF")).toBeVisible();

  // Removing one line hides it and keeps Zewar connected.
  await card(page, "Test Villa").getByRole("button", { name: "Delete Test Villa" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(card(page, "Test Villa")).toHaveCount(0);
  const calls = await page.evaluate(() => (window as unknown as { fakeCalls: string[] }).fakeCalls);
  expect(calls).toContain("zewar:hide");
  expect(calls).not.toContain("zewar:disconnect");
  await page.reload();
  await nav(page, "Net Worth");
  await expect(card(page, "Example World ETF")).toBeVisible();
  await expect(card(page, "Test Villa")).toHaveCount(0);
});

test("a sold line drops to zero and a kind that's turned off keeps its last value", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await open(page);
  await nav(page, "Net Worth");
  await page.getByRole("region", { name: "From Zewar" }).getByRole("button", { name: "Review" }).click();
  await page.getByRole("dialog", { name: "New from Zewar" }).getByRole("button", { name: "Save" }).click();
  await expect(card(page, "Test Villa")).toBeVisible();

  // In Zewar: the ETF is sold and property is no longer shared.
  await page.evaluate(
    ({ zewar, fund }) => {
      localStorage.setItem(
        "fake-zewar",
        JSON.stringify({
          shares: { jewellery: false, investments: true, property: false },
          investments: zewar.investments.filter((i: { id: string; kind: string }) => i.id === fund),
        }),
      );
    },
    { zewar: ZEWAR, fund: FUND },
  );
  await page.evaluate(() => sessionStorage.setItem("keep-zewar", "1"));
  await page.reload();
  await nav(page, "Net Worth");
  await expect(card(page, "Example World ETF").getByText(/No longer in Zewar/)).toBeVisible();
  await expect(card(page, "Example World ETF").locator(".nw-value")).toHaveText(/^AED\s*0\.00$/);
  await expect(card(page, "Test Villa").getByText(/No longer shared from Zewar/)).toBeVisible();
  await expect(card(page, "Test Villa").locator(".nw-value")).not.toHaveText(/^AED\s*0\.00$/);
  await shot(page, "sold-and-unshared");

  // Arabic, right to left, at phone width.
  await page.getByRole("button", { name: "Switch language" }).click();
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(card(page, "Test Villa").getByText("لم تعد مشاركته من Zewar")).toBeVisible();
  await shot(page, "arabic-phone");
});
