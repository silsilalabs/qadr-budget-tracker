import assert from "node:assert/strict";
import test from "node:test";
import {
  handleAction,
  parseHidden,
  parseSummary,
  type LinkContext,
  type LinkRow,
  type ZewarReply,
} from "../supabase/functions/zewar-link/logic.ts";
import { parseZewarStatus, type ZewarInvestment, type ZewarShares } from "../src/zewarLink.ts";
import {
  hasMortgageRecorded,
  planZewarInvestments,
  zewarItemDraft,
  zewarItemName,
  zewarLineState,
  zewarLookalikes,
  zewarNeedsReview,
} from "../src/zewarInvestments.ts";
import type { NetWorthItem } from "../src/netWorth.ts";
import type { Account } from "../src/domain.ts";

// Made-up holdings only.
const ETF = "aaaaaaaa-0000-4000-8000-000000000001";
const STOCK = "aaaaaaaa-0000-4000-8000-000000000002";
const HOME = "aaaaaaaa-0000-4000-8000-000000000003";
const TOKEN = "zwt_" + "a".repeat(43);
const NOW = new Date("2027-01-05T10:00:00Z");
const DAY = "2027-01-05";
const ALL: ZewarShares = { jewellery: true, investments: true, property: true };

const etf: ZewarInvestment = {
  id: ETF,
  kind: "etf",
  name: "Example World ETF",
  valueFils: 1_250_000,
  costFils: 1_100_000,
  priceAt: "2027-01-04T21:00:00.000Z",
};
const stock: ZewarInvestment = { id: STOCK, kind: "stock", name: "Sample Co", valueFils: null, costFils: 50_000, priceAt: null };
const home: ZewarInvestment = { id: HOME, kind: "property", name: "Test Villa", valueFils: 200_000_000, costFils: 150_000_000, priceAt: null };

function item(overrides: Partial<NetWorthItem>): NetWorthItem {
  return {
    id: "item-" + Math.random().toString(36).slice(2),
    name: "Thing",
    kind: "asset",
    category: "investment",
    current_value: 0,
    as_of_date: "2027-01-01",
    notes: "",
    color: "#000000",
    ...overrides,
  };
}

function row(overrides: Partial<LinkRow> = {}): LinkRow {
  return {
    token: TOKEN,
    item_id: null,
    summary: [],
    can_import: false,
    synced_at: null,
    shares: null,
    investments: [],
    hidden: [],
    ...overrides,
  };
}

function context(start: LinkRow | null, replies: Record<string, ZewarReply> = {}) {
  const state = { row: start };
  const ctx: LinkContext = {
    now: NOW,
    async load() {
      return state.row ? { ...state.row } : null;
    },
    async save(next) {
      state.row = { ...next };
    },
    async remove() {
      state.row = null;
    },
    async ownsItem() {
      return true;
    },
    async zewar(action) {
      return replies[action] ?? { status: 500, body: null };
    },
  };
  return { ctx, state };
}

const GOLD = { metal: "gold", fineness: 916, pieceCount: 2, weightMg: 20_000, stonesFils: 0, costFils: 500_000 };

test("Zewar's summary keeps investments and property for the kinds it shares", () => {
  const parsed = parseSummary({
    canImport: false,
    holdings: [GOLD],
    shares: { jewellery: true, investments: true, property: false },
    investments: [etf, { ...home }, { ...etf, name: "Same id twice" }],
  });
  assert.ok(parsed);
  assert.deepEqual(parsed.shares, { jewellery: true, investments: true, property: false });
  // Property isn't shared, so it's dropped even though it came; the repeated id is read once.
  assert.deepEqual(parsed.investments, [etf]);
  assert.equal(parsed.holdings.length, 1);
});

test("an older Zewar without shares is jewellery only", () => {
  const parsed = parseSummary({ holdings: [GOLD], investments: [etf] });
  assert.ok(parsed);
  assert.equal(parsed.shares, null);
  assert.deepEqual(parsed.investments, []);
});

test("jewellery that isn't shared gives no holdings", () => {
  const parsed = parseSummary({ holdings: [GOLD], shares: { jewellery: false, investments: true, property: true } });
  assert.ok(parsed);
  assert.deepEqual(parsed.holdings, []);
});

test("a line that can't be read keeps the last summary instead of reading as sold", () => {
  const shares = ALL;
  for (const bad of [
    { ...etf, id: "not-a-uuid" },
    { ...etf, kind: "bond" },
    { ...etf, valueFils: -1 },
    { ...etf, valueFils: 1.5 },
    { ...etf, name: 42 },
  ]) {
    assert.equal(parseSummary({ holdings: [], shares, investments: [bad] }), null, JSON.stringify(bad));
  }
  assert.equal(parseSummary({ holdings: [], shares: "all", investments: [] }), null);
  assert.equal(parseSummary({ holdings: [], shares, investments: "lots" }), null);
  // No price yet is kept as null, never as zero; long names are cut to 120.
  const parsed = parseSummary({ holdings: [], shares, investments: [{ ...stock, name: "x".repeat(200) }] });
  assert.equal(parsed?.investments[0].valueFils, null);
  assert.equal(parsed?.investments[0].name.length, 120);
});

test("status passes on what Zewar shares, and the hidden lines", async () => {
  const { ctx, state } = context(row(), {
    summary: { status: 200, body: { holdings: [], shares: ALL, investments: [etf, home] } },
  });
  const result = await handleAction({ action: "status", refresh: true }, ctx);
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.shares, ALL);
  assert.deepEqual(result.body.investments, [etf, home]);
  assert.deepEqual(result.body.hidden, []);
  assert.deepEqual(state.row?.investments, [etf, home]);
  assert.equal(JSON.stringify(result.body).includes(TOKEN), false);
});

test("hide keeps removed lines away, and connecting again keeps them hidden", async () => {
  const { ctx, state } = context(row(), {
    exchange: { status: 200, body: { token: "zwt_" + "c".repeat(43) } },
    summary: { status: 200, body: { holdings: [], shares: ALL, investments: [etf] } },
    revoke: { status: 200, body: {} },
  });
  const hidden = await handleAction({ action: "hide", ids: [ETF.toUpperCase(), "jewellery", ETF] }, ctx);
  assert.equal(hidden.status, 200);
  assert.deepEqual(state.row?.hidden, [ETF, "jewellery"].sort());
  await handleAction({ action: "connect", code: "ZW-ABCD-EFGH-JKMN" }, ctx);
  assert.deepEqual(state.row?.hidden, [ETF, "jewellery"].sort());
  const bad = await handleAction({ action: "hide", ids: ["anything"] }, ctx);
  assert.equal(bad.status, 400);
  assert.equal(typeof parseHidden("nope"), "string");
});

test("the browser reads investments defensively", () => {
  const status = parseZewarStatus({
    connected: true,
    syncedAt: NOW.toISOString(),
    holdings: [],
    shares: ALL,
    investments: [etf, { ...stock, valueFils: "12" }, { id: HOME, kind: "car", name: "x" }],
    hidden: [STOCK, 5],
  });
  assert.equal(status.connected, true);
  if (!status.connected) return;
  assert.deepEqual(status.investments, [etf]);
  assert.deepEqual(status.hidden, [STOCK]);
  const older = parseZewarStatus({ connected: true, syncedAt: NOW.toISOString(), holdings: [] });
  assert.equal(older.connected && older.shares, null);
});

test("each priced line gets an item; unpriced ones wait; values are used as sent", () => {
  const plan = planZewarInvestments({ shares: ALL, investments: [etf, stock, home], hidden: [] }, [], "AED", DAY);
  assert.deepEqual(
    plan.fresh.map((f) => [f.entry.id, f.value]),
    [
      [ETF, 1_250_000],
      [HOME, 200_000_000],
    ],
  );
  assert.deepEqual(plan.unpriced.map((e) => e.id), [STOCK]);
  assert.deepEqual([plan.revalue, plan.rename, plan.gone], [[], [], []]);
});

test("an item takes Zewar's new value and name, and keeps its last value without a price", () => {
  const etfItem = item({ zewar_id: ETF, name: "Example World ETF", current_value: 1_000_000 });
  const stockItem = item({ zewar_id: STOCK, name: "Old name", current_value: 40_000 });
  const plan = planZewarInvestments({ shares: ALL, investments: [etf, stock], hidden: [] }, [etfItem, stockItem], "AED", DAY);
  assert.deepEqual(plan.revalue.map((r) => [r.item.id, r.value]), [[etfItem.id, 1_250_000]]);
  assert.deepEqual(plan.rename.map((r) => [r.item.id, r.name]), [[stockItem.id, "Sample Co"]]);
  assert.deepEqual(plan.fresh, []);
});

test("a line gone from a shared kind is zero from today; a kind turned off keeps its last value", () => {
  const sold = item({ zewar_id: STOCK, current_value: 40_000 });
  const house = item({ zewar_id: HOME, category: "property", current_value: 9_000_000 });
  const link = { shares: { jewellery: true, investments: true, property: false }, investments: [etf], hidden: [] };
  const plan = planZewarInvestments(link, [sold, house], "AED", DAY);
  assert.deepEqual(plan.gone.map((i) => i.id), [sold.id]);
  assert.equal(zewarLineState(sold, link), "gone");
  assert.equal(zewarLineState(house, link), "not_shared");
  assert.equal(zewarLineState(house, null), "disconnected");
  // Already at zero: nothing more to record.
  assert.deepEqual(planZewarInvestments(link, [{ ...sold, current_value: 0 }], "AED", DAY).gone, []);
  // An older Zewar shares nothing but jewellery, so nothing is zeroed.
  assert.deepEqual(planZewarInvestments({ shares: null, investments: [], hidden: [] }, [sold], "AED", DAY).gone, []);
});

test("a line removed here isn't added again", () => {
  const plan = planZewarInvestments({ shares: ALL, investments: [etf], hidden: [ETF] }, [], "AED", DAY);
  assert.deepEqual(plan.fresh, []);
});

test("lookalikes are offered, likeliest first, and decide whether to ask", () => {
  const typed = item({ name: "World ETF at broker", current_value: 900_000 });
  const other = item({ name: "Pension", current_value: 300_000 });
  const fromZewar = item({ name: "Example World ETF", zewar_id: STOCK, current_value: 1 });
  const empty = item({ name: "Closed fund", current_value: 0 });
  const broker: Account = { id: "acc-broker", name: "Broker cash", type: "other", off_budget: true } as Account;
  const looks = zewarLookalikes(etf, [other, typed, fromZewar, empty], [broker], new Set());
  assert.deepEqual(looks.items.map((i) => i.name), ["World ETF at broker", "Pension"]);
  assert.deepEqual(looks.accounts.map((a) => a.id), ["acc-broker"]);
  assert.equal(zewarNeedsReview(looks, etf, true), true);
  const none = zewarLookalikes(etf, [], [], new Set());
  assert.equal(zewarNeedsReview(none, etf, true), false);
  // Property without a mortgage on record is asked about, to remind about the loan.
  const homeLooks = zewarLookalikes(home, [typed], [broker], new Set());
  assert.deepEqual([homeLooks.items, homeLooks.accounts], [[], []]);
  assert.equal(zewarNeedsReview(homeLooks, home, false), true);
  assert.equal(zewarNeedsReview(homeLooks, home, true), false);
  assert.equal(hasMortgageRecorded([item({ kind: "liability", category: "mortgage" })], []), true);
  assert.equal(hasMortgageRecorded([], []), false);
});

test("items for Zewar lines fit the 80-character names here", () => {
  assert.equal(zewarItemName("  Example   World ETF "), "Example World ETF");
  const long = zewarItemName("y".repeat(120));
  assert.equal(long.length, 80);
  assert.ok(long.endsWith("…"));
  const draft = zewarItemDraft(home, 200_000_000, DAY);
  assert.equal(draft.category, "property");
  assert.equal(draft.zewar_id, HOME);
  assert.equal(draft.kind, "asset");
  assert.equal(draft.linked_account_id, null);
});

test("before the database update, the link works as before and passes on no investments", async () => {
  const { ctx, state } = context(row({ summary: [GOLD as never] }), {
    summary: { status: 200, body: { holdings: [GOLD], shares: ALL, investments: [etf, home] } },
  });
  ctx.investmentsStored = () => false;
  const status = await handleAction({ action: "status", refresh: true }, ctx);
  assert.equal(status.body.connected, true);
  assert.deepEqual(status.body.holdings, [GOLD]);
  assert.equal(status.body.shares, null);
  assert.deepEqual(status.body.investments, []);
  assert.equal(status.body.canHide, false);
  const hide = await handleAction({ action: "hide", ids: [ETF] }, ctx);
  assert.equal(hide.status, 400);
  assert.deepEqual(state.row?.hidden, []);
  const parsed = parseZewarStatus(status.body);
  assert.equal(parsed.connected && parsed.canHide, false);
});

test("before the database update, jewellery that isn't shared keeps its last totals", async () => {
  const { ctx, state } = context(row({ summary: [GOLD as never], synced_at: "2027-01-01T00:00:00.000Z" }), {
    summary: { status: 200, body: { holdings: [], shares: { jewellery: false, investments: true, property: true } } },
  });
  ctx.investmentsStored = () => false;
  const status = await handleAction({ action: "status", refresh: true }, ctx);
  assert.deepEqual(status.body.holdings, [GOLD]);
  assert.equal(status.body.stale, true);
  assert.deepEqual(state.row?.summary, [GOLD]);
});

test("after the database update, hiding is offered", async () => {
  const { ctx } = context(row(), { summary: { status: 200, body: { holdings: [], shares: ALL } } });
  const status = await handleAction({ action: "status", refresh: true }, ctx);
  assert.equal(status.body.canHide, true);
});
