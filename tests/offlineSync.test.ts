import assert from "node:assert/strict";
import test from "node:test";
import { NetworkError, type SyncRow, type SyncTombstone, type Table } from "../src/backendTypes.ts";
import { OfflineEngine } from "../src/offline/offlineBackend.ts";
import { MemoryOfflineStore, type OutboxOp } from "../src/offline/store.ts";
import { coalesce, decideUpdate, diffPatch, overlay } from "../src/offline/sync.ts";

const USER = "00000000-0000-4000-8000-00000000000a";
let idCounter = 0;
const newId = () => `10000000-0000-4000-8000-${String(++idCounter).padStart(12, "0")}`;

/** A pretend Supabase: rows with server timestamps, tombstones, and a switch to go offline. */
class FakeServer {
  rows = new Map<string, Map<string, SyncRow>>();
  tombstones: SyncTombstone[] = [];
  clock = Date.parse("2026-12-01T00:00:00Z");
  down = false;
  calls: string[] = [];
  withTombstones = true;

  private tick() {
    this.clock += 1000;
    return new Date(this.clock).toISOString();
  }
  private check(name: string) {
    this.calls.push(name);
    if (this.down) throw new NetworkError();
  }
  table(t: string) {
    let m = this.rows.get(t);
    if (!m) this.rows.set(t, (m = new Map()));
    return m;
  }
  /** Change made on "another device". */
  put(t: string, row: Record<string, unknown>) {
    const saved = { ...this.table(t).get(String(row.id)), ...row, updated: this.tick() } as SyncRow;
    this.table(t).set(saved.id, saved);
    return saved;
  }
  del(t: string, id: string) {
    this.table(t).delete(id);
    this.tombstones.push({ table_name: `qadr_${t}`, row_id: id, deleted_at: this.tick() });
  }

  // QadrBackend bits the engine uses.
  async loadWorkspaceCore() {
    this.check("loadWorkspaceCore");
    const all = (t: string) => [...this.table(t).values()].map((r) => ({ ...r }));
    return {
      accounts: all("accounts"),
      categories: all("categories"),
      transactions: all("transactions"),
      budgets: all("budgets"),
      rules: all("rules"),
      user_settings: all("user_settings")[0],
    } as never;
  }
  async load() {
    return this.loadWorkspaceCore();
  }
  async save(t: Table, value: Record<string, unknown>, id?: string) {
    this.check("save");
    return this.put(t, { ...value, id: id ?? newId(), user_id: USER });
  }
  async saveTransactionWithReceipt(value: Record<string, unknown>, id?: string) {
    return this.save("transactions", value, id);
  }
  async remove(t: Table, id: string) {
    this.check("remove");
    this.del(t, id);
  }
  async removeMany(t: Table, ids: string[], progress?: (d: string[]) => void) {
    this.check("removeMany");
    for (const id of ids) this.del(t, id);
    progress?.(ids);
  }

  // SyncSource.
  /** Like Supabase's default, no response holds more than this many rows. */
  rowCap = 1000;
  async syncChangedRows(t: Table, since: string, limit: number, after?: { updated: string; id: string }) {
    this.check("syncChangedRows");
    const key = (r: SyncRow) => [Date.parse(r.updated!), r.id] as const;
    const past = (r: SyncRow) => {
      if (!after) return true;
      const [u, id] = key(r);
      const au = Date.parse(after.updated);
      return u > au || (u === au && id > after.id);
    };
    return [...this.table(t).values()]
      .filter((r) => Date.parse(r.updated!) >= Date.parse(since) && past(r))
      .sort((a, b) => key(a)[0] - key(b)[0] || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .slice(0, Math.min(limit, this.rowCap))
      .map((r) => ({ ...r }));
  }
  async syncAllRows(t: Table) {
    this.check("syncAllRows");
    return [...this.table(t).values()].map((r) => ({ ...r }));
  }
  async syncIds(t: Table) {
    this.check("syncIds");
    return [...this.table(t).keys()];
  }
  async syncRowsById(t: Table, ids: string[]) {
    this.check("syncRowsById");
    return ids.flatMap((id) => (this.table(t).has(id) ? [{ ...this.table(t).get(id)! }] : []));
  }
  async syncTombstones(since: string) {
    this.check("syncTombstones");
    if (!this.withTombstones) return null;
    return this.tombstones.filter((x) => Date.parse(x.deleted_at) >= Date.parse(since));
  }
  async syncLatestTombstone() {
    this.check("syncLatestTombstone");
    if (!this.withTombstones) return null;
    return this.tombstones[this.tombstones.length - 1]?.deleted_at ?? null;
  }
  async syncInsert(t: Table, id: string, value: Record<string, unknown>) {
    this.check("syncInsert");
    if (this.table(t).has(id)) return { ...this.table(t).get(id)! };
    return this.put(t, { ...value, id, user_id: USER });
  }
  async syncUpdateIfUnchanged(t: Table, id: string, patch: Record<string, unknown>, expected: string) {
    this.check("syncUpdateIfUnchanged");
    const row = this.table(t).get(id);
    if (!row || row.updated !== expected) return null;
    return this.put(t, { ...patch, id });
  }
  async syncDeleteIfUnchanged(t: Table, id: string, expected: string | null) {
    this.check("syncDeleteIfUnchanged");
    const row = this.table(t).get(id);
    if (!row) return true;
    if (expected && row.updated !== expected) return false;
    this.del(t, id);
    return true;
  }
}

function setup() {
  const server = new FakeServer();
  const store = new MemoryOfflineStore();
  let online = true;
  const engine = new OfflineEngine(server as never, {
    openStore: () => store,
    isOnline: () => online && !server.down,
    newId,
  });
  return {
    server,
    store,
    engine,
    goOffline() {
      online = false;
      server.down = true;
    },
    goOnline() {
      online = true;
      server.down = false;
    },
  };
}

const tx = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  user_id: USER,
  type: "expense",
  amount: 1000,
  account_id: "acc-1",
  category_id: null,
  date: "2026-12-01",
  payee: "Coffee",
  notes: "",
  tags: [],
  splits: [],
  ...extra,
});

test("first open downloads everything; the next open reads the device and fetches only changes", async () => {
  const { server, engine } = setup();
  server.put("accounts", { id: "acc-1", name: "Card", user_id: USER, opening_balance: 0 });
  server.put("transactions", tx("t-1"));
  const first = await engine.loadCore(USER);
  assert.equal(first.transactions.length, 1);
  assert.ok(server.calls.includes("loadWorkspaceCore"));
  await engine.sync();

  server.put("transactions", tx("t-2", { payee: "Bakery" }));
  server.calls = [];
  const second = await engine.loadCore(USER);
  assert.ok(!server.calls.includes("loadWorkspaceCore"), "no full download the second time");
  await engine.sync();
  const third = await engine.loadCore(USER);
  assert.deepEqual(third.transactions.map((t) => t.payee).sort(), ["Bakery", "Coffee"]);
  assert.ok(second.transactions.length >= 1);
});

test("deletes on another device reach this one through tombstones", async () => {
  const { server, engine } = setup();
  server.put("transactions", tx("t-1"));
  server.put("transactions", tx("t-2"));
  await engine.loadCore(USER);
  server.del("transactions", "t-1");
  await engine.sync();
  const ledger = await engine.loadCore(USER);
  assert.deepEqual(ledger.transactions.map((t) => t.id), ["t-2"]);
});

test("without a tombstone table, deletes are found by comparing ids", async () => {
  const { server, engine } = setup();
  server.withTombstones = false;
  server.put("transactions", tx("t-1"));
  server.put("transactions", tx("t-2"));
  await engine.loadCore(USER);
  server.table("transactions").delete("t-1");
  await engine.sync();
  const ledger = await engine.loadCore(USER);
  assert.deepEqual(ledger.transactions.map((t) => t.id), ["t-2"]);
});

test("offline adds, edits and deletes wait in the outbox and sync in order", async () => {
  const { server, engine, goOffline, goOnline } = setup();
  server.put("transactions", tx("t-1"));
  server.put("transactions", tx("t-2"));
  await engine.loadCore(USER);
  goOffline();

  const added = await engine.save("transactions", { ...tx(""), id: undefined, payee: "Taxi" });
  await engine.save("transactions", { ...tx("t-1"), amount: 2500 }, "t-1");
  await engine.remove("transactions", "t-2");
  assert.equal(engine.getStatus().pending, 3);

  const offlineView = await engine.loadCore(USER);
  assert.deepEqual(
    offlineView.transactions.map((t) => [t.payee, t.amount]).sort(),
    [["Coffee", 2500], ["Taxi", 1000]],
    "the person sees their changes while offline",
  );

  goOnline();
  await engine.sync();
  assert.equal(engine.getStatus().pending, 0);
  assert.equal(server.table("transactions").get(added.id)?.payee, "Taxi");
  assert.equal(server.table("transactions").get("t-1")?.amount, 2500);
  assert.ok(!server.table("transactions").has("t-2"));
});

test("an offline add that's edited and then deleted never reaches the server", async () => {
  const { server, engine, goOffline, goOnline } = setup();
  await engine.loadCore(USER);
  goOffline();
  const added = await engine.save("categories", { name: "Snacks" });
  await engine.save("categories", { name: "Treats" }, added.id);
  await engine.remove("categories", added.id);
  assert.equal(engine.getStatus().pending, 0);
  goOnline();
  await engine.sync();
  assert.equal(server.table("categories").size, 0);
});

test("edits to different fields on two devices both survive", async () => {
  const { server, engine, goOffline, goOnline } = setup();
  server.put("transactions", tx("t-1"));
  await engine.loadCore(USER);
  goOffline();
  await engine.save("transactions", { ...tx("t-1"), amount: 4200 }, "t-1");
  server.down = false;
  server.put("transactions", { id: "t-1", notes: "from the laptop" });
  goOnline();
  await engine.sync();
  const row = server.table("transactions").get("t-1")!;
  assert.equal(row.amount, 4200);
  assert.equal(row.notes, "from the laptop");
  assert.equal(engine.getStatus().conflicts.length, 0);
});

test("the same field changed differently is held as a clash until the person picks", async () => {
  const { server, engine, goOffline, goOnline } = setup();
  server.put("transactions", tx("t-1"));
  await engine.loadCore(USER);
  goOffline();
  await engine.save("transactions", { ...tx("t-1"), amount: 4200 }, "t-1");
  server.down = false;
  server.put("transactions", { id: "t-1", amount: 3900 });
  goOnline();
  await engine.sync();
  const [clash] = engine.getStatus().conflicts;
  assert.ok(clash);
  assert.deepEqual(clash.conflictFields, ["amount"]);
  assert.equal(server.table("transactions").get("t-1")?.amount, 3900, "nothing overwritten yet");

  await engine.resolve(clash.seq!, "mine");
  await engine.sync();
  assert.equal(server.table("transactions").get("t-1")?.amount, 4200);
  assert.equal(engine.getStatus().conflicts.length, 0);
});

test("keeping the other device's version drops the queued edit", async () => {
  const { server, engine, goOffline, goOnline } = setup();
  server.put("transactions", tx("t-1"));
  await engine.loadCore(USER);
  goOffline();
  await engine.save("transactions", { ...tx("t-1"), payee: "Mine" }, "t-1");
  server.down = false;
  server.put("transactions", { id: "t-1", payee: "Theirs" });
  goOnline();
  await engine.sync();
  const [clash] = engine.getStatus().conflicts;
  await engine.resolve(clash.seq!, "theirs");
  const ledger = await engine.loadCore(USER);
  assert.equal(ledger.transactions[0].payee, "Theirs");
  assert.equal(server.table("transactions").get("t-1")?.payee, "Theirs");
});

test("an edit to a row deleted elsewhere is a clash; keeping mine adds it back", async () => {
  const { server, engine, goOffline, goOnline } = setup();
  server.put("transactions", tx("t-1"));
  await engine.loadCore(USER);
  goOffline();
  await engine.save("transactions", { ...tx("t-1"), payee: "Edited" }, "t-1");
  server.down = false;
  server.del("transactions", "t-1");
  goOnline();
  await engine.sync();
  const [clash] = engine.getStatus().conflicts;
  assert.ok(clash && clash.theirs === null);
  await engine.resolve(clash.seq!, "mine");
  await engine.sync();
  assert.equal(server.table("transactions").get("t-1")?.payee, "Edited");
});

test("a server refusal marks the change failed and lets later changes through", async () => {
  const { server, engine, goOffline, goOnline } = setup();
  await engine.loadCore(USER);
  goOffline();
  const bad = await engine.save("rules", { name: "Broken" });
  await engine.save("categories", { name: "Fine" });
  const realInsert = server.syncInsert.bind(server);
  server.syncInsert = async (t, id, value) => {
    if (t === "rules") throw new Error("Rule needs a condition.");
    return realInsert(t, id, value);
  };
  goOnline();
  await engine.sync();
  const status = engine.getStatus();
  assert.equal(status.failed.length, 1);
  assert.equal(status.failed[0].id, bad.id);
  assert.equal(status.failed[0].error, "Rule needs a condition.");
  assert.equal(server.table("categories").size, 1);
  await engine.discard(status.failed[0].seq!);
  assert.equal(engine.getStatus().failed.length, 0);
});

test("saving while online goes straight to the server and into the device copy", async () => {
  const { server, engine } = setup();
  await engine.loadCore(USER);
  const saved = await engine.save("accounts", { name: "Wallet", opening_balance: 0 });
  assert.ok(server.table("accounts").has(saved.id));
  assert.equal(engine.getStatus().pending, 0);
  const ledger = await engine.loadCore(USER);
  assert.equal(ledger.accounts[0].name, "Wallet");
});

test("losing the connection mid-save queues the change instead of failing", async () => {
  const { server, engine } = setup();
  server.put("transactions", tx("t-1"));
  await engine.loadCore(USER);
  server.down = true; // navigator still says online
  const saved = await engine.save("transactions", { ...tx("t-1"), amount: 1 }, "t-1");
  assert.equal(saved.amount, 1);
  assert.equal(engine.getStatus().pending, 1);
});

test("offline with no device copy explains that one download is needed", async () => {
  const { engine, goOffline } = setup();
  goOffline();
  await assert.rejects(engine.loadCore(USER), /doesn't have a copy/);
});

test("cached reads answer offline from the last good answer", async () => {
  const { engine, goOffline } = setup();
  await engine.loadCore(USER);
  let calls = 0;
  const fetch = async () => {
    calls++;
    if (calls > 1) throw new NetworkError();
    return { households: ["Home"] };
  };
  assert.deepEqual(await engine.cachedRead("loadHouseholds:[]", fetch), { households: ["Home"] });
  goOffline();
  assert.deepEqual(await engine.cachedRead("loadHouseholds:[]", fetch), { households: ["Home"] });
});

test("signing out forgets the device copy unless changes still wait", async () => {
  const { server, engine, store, goOffline } = setup();
  server.put("transactions", tx("t-1"));
  await engine.loadCore(USER);
  await engine.signOut();
  assert.equal((await store.getRows("transactions")).length, 0);

  await engine.loadCore(USER);
  goOffline();
  await engine.save("transactions", { ...tx("t-1"), amount: 5 }, "t-1");
  await engine.signOut();
  assert.equal((await store.listOps()).length, 1, "the waiting change is kept for next sign-in");
});

test("an edit made while an earlier change is uploading is still sent", async () => {
  const { server, engine, goOffline, goOnline } = setup();
  server.put("transactions", tx("t-1"));
  await engine.loadCore(USER);
  goOffline();
  await engine.save("transactions", { ...tx("t-1"), amount: 2000 }, "t-1");
  goOnline();
  // Hold the first upload until a second edit has been made.
  const realUpdate = server.syncUpdateIfUnchanged.bind(server);
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  let held = false;
  server.syncUpdateIfUnchanged = async (...args) => {
    if (!held) {
      held = true;
      await gate;
    }
    return realUpdate(...args);
  };
  const running = engine.sync();
  await new Promise((r) => setTimeout(r, 10));
  await engine.save("transactions", { ...tx("t-1"), amount: 3000 }, "t-1");
  release();
  await running;
  await engine.sync();
  assert.equal(server.table("transactions").get("t-1")?.amount, 3000);
  assert.equal(engine.getStatus().pending, 0);
});

test("a save whose response is lost is retried with the same id, not added twice", async () => {
  const { server, engine } = setup();
  await engine.loadCore(USER);
  const realInsert = server.syncInsert.bind(server);
  let first = true;
  server.syncInsert = async (t, id, value) => {
    const row = await realInsert(t, id, value);
    if (first) {
      first = false;
      throw new NetworkError(); // stored, but the answer never arrived
    }
    return row;
  };
  const saved = await engine.save("transactions", { ...tx(""), id: undefined, payee: "Once" });
  await engine.sync();
  const copies = [...server.table("transactions").values()].filter((r) => r.payee === "Once");
  assert.equal(copies.length, 1);
  assert.equal(copies[0].id, saved.id);
});

test("more changed rows than one response holds, all with one timestamp, all arrive", async () => {
  const { server, engine } = setup();
  await engine.loadCore(USER);
  const stamp = new Date(server.clock + 1000).toISOString();
  for (let i = 0; i < 1500; i++) {
    const id = `20000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
    server.table("transactions").set(id, { ...tx(id), updated: stamp } as SyncRow);
  }
  await engine.sync();
  const ledger = await engine.loadCore(USER);
  assert.equal(ledger.transactions.length, 1500);
});

test("helpers: patch, coalesce, overlay, merge", () => {
  assert.deepEqual(diffPatch({ a: 1, b: "", c: null }, { a: 1, b: null, c: "x", updated: "t" }), { c: "x" });
  const base: OutboxOp = { seq: 1, table: "transactions", kind: "insert", id: "n", patch: { a: 1 }, createdAt: "", status: "pending" };
  const folded = coalesce([base], { table: "transactions", kind: "update", id: "n", patch: { b: 2 }, createdAt: "", status: "pending" });
  assert.deepEqual(folded.replace[0].patch, { a: 1, b: 2 });
  assert.deepEqual(
    overlay("transactions", [{ id: "x", a: 1 }], [{ ...base, kind: "update", id: "x", patch: { a: 2 } }], USER),
    [{ id: "x", a: 2 }],
  );
  const op: OutboxOp = {
    table: "transactions",
    kind: "update",
    id: "x",
    patch: { amount: 5, payee: "Same" },
    base: { id: "x", amount: 1, payee: "Old", updated: "t1" },
    createdAt: "",
    status: "pending",
  };
  assert.deepEqual(decideUpdate(op, { id: "x", amount: 1, payee: "Same", updated: "t2" }), {
    kind: "apply",
    patch: { amount: 5 },
    expected: "t2",
  });
});
