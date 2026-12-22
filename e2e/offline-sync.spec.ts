import { expect, test, type Page } from "@playwright/test";

// A fake Supabase behind the real offline layer. Its rows live in
// localStorage so they survive reloads; `fake-offline` in sessionStorage makes
// the browser report no connection and every server call fail.
const FAKE_BACKEND = `
  import { withOfflineCache as __wrap } from "/src/offline/offlineBackend.ts";
  import { NetworkError as __NetErr, normalizeRecord as __norm } from "/src/backendTypes.ts";
  import { demoLedger as __demo } from "/src/demo.ts";
  const __down = () => sessionStorage.getItem("fake-offline") === "1";
  const __db = () => JSON.parse(localStorage.getItem("fake-db") || "null");
  const __saveDb = (db) => localStorage.setItem("fake-db", JSON.stringify(db));
  if (!__db()) {
    const l = __demo();
    let clock = Date.parse("2026-12-01T00:00:00Z");
    const stamp = (rows) => rows.map((r) => ({ ...r, updated: new Date(clock += 1000).toISOString() }));
    __saveDb({ clock, tombstones: [], tables: {
      accounts: stamp(l.accounts), categories: stamp(l.categories), transactions: stamp(l.transactions),
      budgets: stamp(l.budgets || []), rules: [], user_settings: [] } });
  }
  window.fakeCalls = [];
  const call = (name) => { window.fakeCalls.push(name); if (__down()) throw new __NetErr(); };
  const rows = (t) => (__db().tables[t] || []);
  const write = (t, fn) => { const db = __db(); db.tables[t] = fn(db.tables[t] || [], db); __saveDb(db); };
  const tick = (db) => new Date(db.clock += 1000).toISOString();
  const session = { token: "fake", user: { id: "fixture-owner", email: "owner@example.test", verified: true } };
  const listeners = new Set();
  const inner = {
    kind: "supabase", url: "https://synthetic.invalid", mfaMethod: "totp",
    subscribe: (l) => { listeners.add(l); return () => listeners.delete(l); },
    signOut: () => listeners.forEach((l) => l(null)),
    async getSession() { call("getSession"); listeners.forEach((l) => l(session)); return session; },
    probeCollection: async () => true,
    list: async () => [],
    listCsvPresets: async () => [],
    loadCapturedAlerts: async () => { call("loadCapturedAlerts"); return { alerts: [], supported: true }; },
    async loadWorkspaceCore() {
      call("loadWorkspaceCore");
      const settings = rows("user_settings")[0];
      return { accounts: rows("accounts"), categories: rows("categories"), transactions: rows("transactions"),
        budgets: rows("budgets"), rules: rows("rules"), ...(settings ? { user_settings: settings } : {}) };
    },
    async loadWorkspaceSection() { call("loadWorkspaceSection"); return {}; },
    async load() { return this.loadWorkspaceCore(); },
    async save(t, value, id) {
      call("save");
      let out;
      write(t, (list, db) => {
        const prev = list.find((r) => r.id === id) || {};
        out = { ...prev, ...value, id: id || crypto.randomUUID(), user_id: session.user.id, updated: tick(db) };
        return [...list.filter((r) => r.id !== out.id), out];
      });
      return __norm(t, out);
    },
    async saveTransactionWithReceipt(value, id) { return this.save("transactions", value, id); },
    async remove(t, id) { call("remove"); write(t, (list, db) => { db.tombstones.push({ table_name: "qadr_" + t, row_id: id, deleted_at: tick(db) }); return list.filter((r) => r.id !== id); }); },
    async removeMany(t, ids, progress) { for (const id of ids) await this.remove(t, id); progress?.(ids); },
    async syncChangedRows(t, since, limit, after) {
      call("syncChangedRows");
      if (after) return [];
      return rows(t).filter((r) => Date.parse(r.updated) >= Date.parse(since));
    },
    async syncAllRows(t) { call("syncAllRows"); return rows(t); },
    async syncIds(t) { call("syncIds"); return rows(t).map((r) => r.id); },
    async syncRowsById(t, ids) { call("syncRowsById"); return rows(t).filter((r) => ids.includes(r.id)); },
    async syncTombstones(since) { call("syncTombstones"); return __db().tombstones.filter((x) => Date.parse(x.deleted_at) >= Date.parse(since)); },
    async syncLatestTombstone() { call("syncLatestTombstone"); const t = __db().tombstones; return t.length ? t[t.length - 1].deleted_at : null; },
    async syncInsert(t, id, value) { call("syncInsert"); window.fakeCalls.push("insert:" + (value.payee || value.name || "")); return this.save(t, value, id); },
    async syncUpdateIfUnchanged(t, id, patch, expected) {
      call("syncUpdateIfUnchanged");
      const row = rows(t).find((r) => r.id === id);
      if (!row || row.updated !== expected) return null;
      return this.save(t, patch, id);
    },
    async syncDeleteIfUnchanged(t, id) { call("syncDeleteIfUnchanged"); await this.remove(t, id); return true; },
  };
  export const backend = __wrap(inner, { storage: window.localStorage });
`;

async function open(page: Page) {
  await page.addInitScript(() => {
    const offline = () => sessionStorage.getItem("fake-offline") === "1";
    Object.defineProperty(Navigator.prototype, "onLine", { get: () => !offline(), configurable: true });
  });
  await page.route("**/src/client.ts*", async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    const body = source.replace(/export const backend = [\s\S]*?;\n/, FAKE_BACKEND);
    await route.fulfill({ response, body });
  });
  await page.goto("http://127.0.0.1:4184/?login=1");
}

async function setOffline(page: Page, offline: boolean) {
  await page.evaluate((value) => {
    if (value) sessionStorage.setItem("fake-offline", "1");
    else sessionStorage.removeItem("fake-offline");
    window.dispatchEvent(new Event(value ? "offline" : "online"));
  }, offline);
}

const calls = (page: Page) => page.evaluate(() => (window as unknown as { fakeCalls: string[] }).fakeCalls);
const nav = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Workspace navigation" }).getByRole("button", { name, exact: true }).click();

test("adds a transaction offline, reopens offline from the device copy, and syncs on reconnect", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await open(page);
  await nav(page, "Activity");
  await expect(page.locator(".workspace-skeleton")).toHaveCount(0);
  expect(await calls(page)).toContain("loadWorkspaceCore");

  // A second open reads the device copy and asks only for changes.
  await page.reload();
  await nav(page, "Activity");
  await expect(page.locator(".workspace-skeleton")).toHaveCount(0);
  await expect.poll(() => calls(page)).toContain("syncChangedRows");
  expect(await calls(page)).not.toContain("loadWorkspaceCore");

  await setOffline(page, true);
  await expect(page.getByText("You're offline. Changes are saved on this device")).toBeVisible();

  await page.locator(".page-heading").getByRole("button", { name: "Add transaction", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add transaction" });
  await dialog.getByLabel("Amount").fill("12.75");
  await dialog.getByLabel("Payee").fill("Offline Corner Shop");
  await dialog.getByRole("button", { name: "Add expense" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Offline Corner Shop").first()).toBeVisible();
  await expect(page.getByText("1 change is waiting to sync.")).toBeVisible();

  // Reopen with no connection at all: the saved sign-in and device copy still open the app.
  await page.reload();
  await nav(page, "Activity");
  await expect(page.getByText("Offline Corner Shop").first()).toBeVisible();
  await expect(page.getByText("1 change is waiting to sync.")).toBeVisible();

  await page.screenshot({ path: "test-results/offline-sync-offline.png" });

  await setOffline(page, false);
  await expect.poll(() => calls(page)).toContain("insert:Offline Corner Shop");
  await expect(page.getByText(/waiting to sync|Syncing/)).toHaveCount(0);
  await expect(page.getByText("You're offline.")).toHaveCount(0);
  const stored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("fake-db")!).tables.transactions.some(
      (t: { payee: string }) => t.payee === "Offline Corner Shop",
    ),
  );
  expect(stored).toBe(true);
});

test("an edit that clashes with another device waits for the person to pick", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await open(page);
  await nav(page, "Activity");
  await expect(page.locator(".workspace-skeleton")).toHaveCount(0);
  const target = await page.evaluate(() => JSON.parse(localStorage.getItem("fake-db")!).tables.transactions[0]);

  await setOffline(page, true);
  await page.getByRole("button", { name: new RegExp(`Edit ${target.payee}`, "i") }).first().click();
  const editor = page.getByRole("dialog");
  await editor.getByLabel("Payee").fill("Mine offline");
  await editor.getByRole("button", { name: /save/i }).click();
  await expect(editor).toBeHidden();

  // Meanwhile another device renamed it.
  await page.evaluate((id) => {
    const db = JSON.parse(localStorage.getItem("fake-db")!);
    const row = db.tables.transactions.find((t: { id: string }) => t.id === id);
    row.payee = "Theirs online";
    row.updated = new Date((db.clock += 1000)).toISOString();
    localStorage.setItem("fake-db", JSON.stringify(db));
  }, target.id);

  await setOffline(page, false);
  await expect(page.getByText("1 offline change needs a look before it can sync.")).toBeVisible();
  await page.getByRole("button", { name: "Review", exact: true }).click();
  const review = page.getByRole("dialog", { name: "Offline changes to review" });
  await expect(review.getByRole("cell", { name: "Mine offline" })).toBeVisible();
  await expect(review.getByRole("cell", { name: "Theirs online" })).toBeVisible();
  await page.screenshot({ path: "test-results/offline-sync-review.png" });
  await review.getByRole("button", { name: "Keep mine" }).click();
  await expect(page.getByText("needs a look")).toHaveCount(0);
  await expect.poll(() =>
    page.evaluate((id) => JSON.parse(localStorage.getItem("fake-db")!).tables.transactions.find(
      (t: { id: string }) => t.id === id).payee, target.id),
  ).toBe("Mine offline");
});
