import assert from "node:assert/strict";
import test from "node:test";
import {
  handleAction,
  normalizeCode,
  parseMoveHoldings,
  parseSummary,
  SYNC_MAX_AGE_MS,
  type LinkContext,
  type LinkRow,
  type ZewarReply,
} from "../supabase/functions/zewar-link/logic.ts";
import {
  normalizeZewarCode,
  parseZewarStatus,
  zewarCostIn,
  zewarHoldingsKey,
  zewarMoveHoldings,
  zewarNeedsValuation,
  zewarPieceCount,
  zewarValueIn,
  type ZewarHolding,
} from "../src/zewarLink.ts";
import type { MetalPrices } from "../src/metalHoldings.ts";

const TOKEN = "zwt_" + "a".repeat(43);
const NEW_TOKEN = "zwt_" + "b".repeat(43);
const ITEM = "11111111-2222-4333-8444-555555555555";
const NOW = new Date("2026-12-14T10:00:00Z");

const GOLD_22K: ZewarHolding = { metal: "gold", fineness: 916, pieceCount: 3, weightMg: 30_000, stonesFils: 50_000, costFils: 700_000 };

function fakeContext(options: {
  row?: LinkRow | null;
  replies?: Record<string, ZewarReply | Error>;
  owns?: boolean;
}) {
  const calls: { action: string; payload: Record<string, unknown>; token?: string }[] = [];
  const state = { row: options.row ?? null, removed: false };
  const ctx: LinkContext = {
    now: NOW,
    async load() {
      return state.row ? { ...state.row } : null;
    },
    async save(row) {
      state.row = { ...row };
    },
    async remove() {
      state.row = null;
      state.removed = true;
    },
    async ownsItem() {
      return options.owns ?? true;
    },
    async zewar(action, payload, token) {
      calls.push({ action, payload, token });
      const reply = options.replies?.[action];
      if (reply instanceof Error) throw reply;
      return reply ?? { status: 500, body: null };
    },
  };
  return { ctx, calls, state };
}

const SUMMARY_REPLY: ZewarReply = {
  status: 200,
  body: { asOf: NOW.toISOString(), canImport: true, holdings: [GOLD_22K] },
};

function linked(overrides: Partial<LinkRow> = {}): LinkRow {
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

test("Zewar codes are read the way people type them", () => {
  assert.equal(normalizeCode("ZW-ABCD-EFGH-JKMN"), "ZW-ABCD-EFGH-JKMN");
  assert.equal(normalizeCode(" zw abcd efgh jkmn "), "ZW-ABCD-EFGH-JKMN");
  assert.equal(normalizeCode("abcdefghjkmn"), "ZW-ABCD-EFGH-JKMN");
  assert.equal(normalizeZewarCode("zw-2345-6789-abcd"), "ZW-2345-6789-ABCD");
  for (const bad of ["", "ZW-ABCD-EFGH", "ZW-ABCD-EFGH-JKMNP", "ZW-ABCD-EFGH-JKM0", "ZW-ABCD-EFGH-JKMI", 42, null]) {
    assert.equal(normalizeCode(bad), null, String(bad));
    if (typeof bad === "string") assert.equal(normalizeZewarCode(bad), null, bad);
  }
});

test("Zewar's summary is checked before it's kept", () => {
  assert.deepEqual(parseSummary(SUMMARY_REPLY.body), { holdings: [GOLD_22K], canImport: true, shares: null, investments: [] });
  assert.equal(parseSummary({ holdings: [{ ...GOLD_22K, metal: "copper" }] }), null);
  assert.equal(parseSummary({ holdings: [{ ...GOLD_22K, weightMg: -1 }] }), null);
  assert.equal(parseSummary({ holdings: [{ ...GOLD_22K, fineness: 1001 }] }), null);
  assert.equal(parseSummary({ holdings: [{ ...GOLD_22K, costFils: 1.5 }] }), null);
  assert.equal(parseSummary({ holdings: "lots" }), null);
  assert.equal(parseSummary(null), null);
});

test("connect trades the code for a token, keeps it here and never sends it back", async () => {
  const { ctx, calls, state } = fakeContext({
    replies: { exchange: { status: 200, body: { token: TOKEN } }, summary: SUMMARY_REPLY },
  });
  const result = await handleAction({ action: "connect", code: "zw abcd efgh jkmn" }, ctx);
  assert.equal(result.status, 200);
  assert.deepEqual(calls[0], { action: "exchange", payload: { code: "ZW-ABCD-EFGH-JKMN" }, token: undefined });
  assert.equal(calls[1].action, "summary");
  assert.equal(calls[1].token, TOKEN);
  assert.equal(state.row?.token, TOKEN);
  assert.deepEqual(state.row?.summary, [GOLD_22K]);
  assert.equal(state.row?.synced_at, NOW.toISOString());
  assert.equal(result.body.connected, true);
  assert.equal(result.body.canImport, true);
  assert.ok(!JSON.stringify(result.body).includes(TOKEN));
});

test("a wrong code shows Zewar's own message and stores nothing", async () => {
  const { ctx, state } = fakeContext({
    replies: { exchange: { status: 400, body: { error: "That code isn't right. Check it and try again." } } },
  });
  const result = await handleAction({ action: "connect", code: "ZW-ABCD-EFGH-JKMN" }, ctx);
  assert.equal(result.status, 400);
  assert.equal(result.body.error, "That code isn't right. Check it and try again.");
  assert.equal(state.row, null);

  const bad = await handleAction({ action: "connect", code: "hello" }, ctx);
  assert.equal(bad.status, 400);
  assert.match(String(bad.body.error), /code from Zewar/);
});

test("a token that doesn't look like Zewar's is refused", async () => {
  const { ctx, state } = fakeContext({ replies: { exchange: { status: 200, body: { token: "not a token" } } } });
  const result = await handleAction({ action: "connect", code: "ZW-ABCD-EFGH-JKMN" }, ctx);
  assert.equal(result.status, 502);
  assert.equal(state.row, null);
});

test("connecting again ends the old link and keeps the Net Worth item", async () => {
  const { ctx, calls, state } = fakeContext({
    row: linked({ item_id: ITEM }),
    replies: { exchange: { status: 200, body: { token: NEW_TOKEN } }, summary: SUMMARY_REPLY, revoke: { status: 200, body: {} } },
  });
  await handleAction({ action: "connect", code: "ZW-ABCD-EFGH-JKMN" }, ctx);
  const revoke = calls.find((c) => c.action === "revoke");
  assert.equal(revoke?.token, TOKEN);
  assert.equal(state.row?.token, NEW_TOKEN);
  assert.equal(state.row?.item_id, ITEM);
});

test("status uses the kept totals for 15 minutes, then asks Zewar again", async () => {
  const recent = new Date(NOW.getTime() - SYNC_MAX_AGE_MS + 60_000).toISOString();
  const fresh = fakeContext({ row: linked({ summary: [GOLD_22K], synced_at: recent }), replies: { summary: SUMMARY_REPLY } });
  const kept = await handleAction({ action: "status" }, fresh.ctx);
  assert.equal(fresh.calls.length, 0);
  assert.deepEqual(kept.body.holdings, [GOLD_22K]);

  const forced = await handleAction({ action: "status", refresh: true }, fresh.ctx);
  assert.equal(fresh.calls.length, 1);
  assert.equal(forced.body.syncedAt, NOW.toISOString());

  const old = new Date(NOW.getTime() - SYNC_MAX_AGE_MS).toISOString();
  const due = fakeContext({ row: linked({ synced_at: old }), replies: { summary: SUMMARY_REPLY } });
  await handleAction({ action: "status" }, due.ctx);
  assert.equal(due.calls.length, 1);
});

test("when Zewar can't be reached, status keeps the last totals and says so", async () => {
  const { ctx, state } = fakeContext({ row: linked({ summary: [GOLD_22K] }), replies: { summary: new Error("offline") } });
  const result = await handleAction({ action: "status" }, ctx);
  assert.equal(result.body.connected, true);
  assert.equal(result.body.stale, true);
  assert.deepEqual(result.body.holdings, [GOLD_22K]);
  assert.equal(state.row?.token, TOKEN);
});

test("a link ended in Zewar is removed here", async () => {
  const { ctx, state } = fakeContext({ row: linked(), replies: { summary: { status: 401, body: { error: "disconnected" } } } });
  const result = await handleAction({ action: "status" }, ctx);
  assert.deepEqual(result.body, { connected: false, ended: true });
  assert.equal(state.removed, true);
});

test("status without a link says so", async () => {
  const { ctx, calls } = fakeContext({});
  assert.deepEqual((await handleAction({ action: "status" }, ctx)).body, { connected: false });
  assert.equal(calls.length, 0);
});

test("attach takes only the person's own item", async () => {
  const mine = fakeContext({ row: linked(), owns: true });
  const ok = await handleAction({ action: "attach", itemId: ITEM.toUpperCase() }, mine.ctx);
  assert.equal(ok.status, 200);
  assert.equal(mine.state.row?.item_id, ITEM);

  const theirs = fakeContext({ row: linked(), owns: false });
  const refused = await handleAction({ action: "attach", itemId: ITEM }, theirs.ctx);
  assert.equal(refused.status, 403);
  assert.equal(theirs.state.row?.item_id, null);

  const bad = await handleAction({ action: "attach", itemId: "1; drop table" }, mine.ctx);
  assert.equal(bad.status, 400);
});

test("move sends checked holdings and reports only ids it sent", async () => {
  const other = "99999999-2222-4333-8444-555555555555";
  const { ctx, calls } = fakeContext({
    row: linked(),
    replies: { import: { status: 200, body: { ids: [ITEM, other, 7] } }, summary: SUMMARY_REPLY },
  });
  const result = await handleAction(
    {
      action: "move",
      holdings: [{ id: ITEM, name: "Bangle", metal: "gold", fineness: 916, weightMg: 12_500, costFils: 300_000, extra: "x" }],
    },
    ctx,
  );
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.moved, [ITEM]);
  assert.deepEqual(calls[0].payload, {
    holdings: [{ id: ITEM, name: "Bangle", metal: "gold", fineness: 916, weightMg: 12_500, costFils: 300_000 }],
  });
  assert.equal(calls[0].token, TOKEN);
});

test("move refuses holdings that aren't complete", () => {
  assert.equal(typeof parseMoveHoldings([]), "string");
  assert.equal(typeof parseMoveHoldings([{ id: "x", metal: "gold", fineness: 916, weightMg: 1 }]), "string");
  assert.equal(typeof parseMoveHoldings([{ id: ITEM, metal: "gold", fineness: 916, weightMg: 0 }]), "string");
  assert.equal(typeof parseMoveHoldings([{ id: ITEM, metal: "gold", fineness: 916, weightMg: 1, costFils: -5 }]), "string");
  assert.equal(typeof parseMoveHoldings(Array.from({ length: 201 }, () => ({}))), "string");
  const ok = parseMoveHoldings([
    { id: ITEM, metal: "silver", fineness: 925, weightMg: 1000, costFils: null },
    { id: ITEM, metal: "silver", fineness: 925, weightMg: 1000 },
  ]);
  assert.ok(Array.isArray(ok));
  assert.equal(ok.length, 1);
});

test("when Zewar won't take the holdings, nothing is reported as moved", async () => {
  const { ctx } = fakeContext({
    row: linked(),
    replies: { import: { status: 400, body: { error: "This link can no longer add pieces. Connect again to move them." } } },
  });
  const result = await handleAction(
    { action: "move", holdings: [{ id: ITEM, name: "", metal: "gold", fineness: 916, weightMg: 1000 }] },
    ctx,
  );
  assert.equal(result.status, 400);
  assert.equal(result.body.moved, undefined);
  assert.match(String(result.body.error), /Connect again/);
});

test("disconnect ends the link in Zewar and removes the token here", async () => {
  const { ctx, calls, state } = fakeContext({ row: linked(), replies: { revoke: new Error("offline") } });
  const result = await handleAction({ action: "disconnect" }, ctx);
  assert.deepEqual(result.body, { connected: false });
  assert.equal(calls[0].action, "revoke");
  assert.equal(state.removed, true);
});

test("an unknown action is refused", async () => {
  const { ctx } = fakeContext({});
  assert.equal((await handleAction({ action: "drop" }, ctx)).status, 400);
});

const PRICES: MetalPrices = {
  filsPerFineGram: { gold: 50_000, silver: 500 },
  fetchedAt: NOW.toISOString(),
  source: "test",
};

test("Zewar's totals are valued with this app's own metal price", () => {
  // 30 g of 22K at 500 AED per fine gram is 13,740 AED, plus 500 AED of stones.
  assert.equal(zewarValueIn([GOLD_22K], PRICES, "AED", "2026-12-14"), 1_374_000 + 50_000);
  assert.equal(zewarValueIn([], PRICES, "AED", "2026-12-14"), 0);
  // Platinum has no price here, so the total waits rather than leaving it out.
  assert.equal(
    zewarValueIn([GOLD_22K, { ...GOLD_22K, metal: "platinum" }], PRICES, "AED", "2026-12-14"),
    null,
  );
  assert.equal(zewarValueIn([GOLD_22K], null, "AED", "2026-12-14"), null);
  assert.equal(zewarCostIn([GOLD_22K, GOLD_22K], "AED", "2026-12-14"), 1_400_000);
  assert.equal(zewarPieceCount([GOLD_22K, { ...GOLD_22K, pieceCount: 2 }]), 5);
});

test("the Zewar item is valued once a day and again when the pieces change", () => {
  const key = zewarHoldingsKey([GOLD_22K]);
  const today = "2026-12-14";
  const item = { current_value: 100, as_of_date: today };
  assert.equal(zewarNeedsValuation({ ...item, as_of_date: "2026-12-13" }, 100, today, key, null), true);
  assert.equal(zewarNeedsValuation(item, 100, today, key, null), false);
  assert.equal(zewarNeedsValuation(item, 120, today, key, `${today}|${key}`), false);
  const changed = zewarHoldingsKey([{ ...GOLD_22K, pieceCount: 4, weightMg: 40_000 }]);
  assert.equal(zewarNeedsValuation(item, 140, today, changed, `${today}|${key}`), true);
  assert.equal(
    zewarHoldingsKey([GOLD_22K, { ...GOLD_22K, metal: "silver" }]),
    zewarHoldingsKey([{ ...GOLD_22K, metal: "silver" }, GOLD_22K]),
  );
});

test("metal holdings here are ready to move with their item's id and name", () => {
  const moved = zewarMoveHoldings(
    [
      { item_id: ITEM, metal: "gold", fineness: 916, weight_mg: 12_500, cost: 300_000 },
      { item_id: "other", metal: "silver", fineness: 925, weight_mg: 1000, cost: null },
    ],
    new Map([[ITEM, "Bangle"]]),
    "AED",
    "2026-12-14",
  );
  assert.deepEqual(moved, [
    { id: ITEM, name: "Bangle", metal: "gold", fineness: 916, weightMg: 12_500, costFils: 300_000 },
    { id: "other", name: "", metal: "silver", fineness: 925, weightMg: 1000, costFils: null },
  ]);
});

test("the function's answer is read defensively", () => {
  assert.deepEqual(parseZewarStatus(null), { connected: false });
  assert.deepEqual(parseZewarStatus({ connected: false, ended: true }), { connected: false, ended: true });
  const status = parseZewarStatus({
    connected: true,
    itemId: ITEM,
    holdings: [GOLD_22K, { metal: "copper", fineness: 1, weightMg: 1 }],
    canImport: true,
    syncedAt: NOW.toISOString(),
    moved: [ITEM, 4],
    token: TOKEN,
  });
  assert.equal(status.connected, true);
  if (!status.connected) return;
  assert.deepEqual(status.holdings, [GOLD_22K]);
  assert.equal(status.ready, true);
  assert.deepEqual(status.moved, [ITEM]);
  assert.ok(!JSON.stringify(status).includes(TOKEN));
});

test("an empty portfolio is told apart from totals Zewar hasn't sent yet", () => {
  const waiting = parseZewarStatus({ connected: true, itemId: null, holdings: [], canImport: true, syncedAt: null, stale: true });
  assert.equal(waiting.connected && waiting.ready, false);
  const empty = parseZewarStatus({ connected: true, itemId: null, holdings: [], canImport: false, syncedAt: NOW.toISOString() });
  assert.equal(empty.connected && empty.ready, true);
});
