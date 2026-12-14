import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fetchMetalPrices,
  holdingGain,
  holdingValueAed,
  holdingValueIn,
  holdingsToReprice,
  mergeMetalPrices,
  normalizeMetalHolding,
  parseGrams,
  parseMetalChart,
  parseMetalSpot,
  purityLabel,
  validateMetalHolding,
  type MetalPrices,
} from "../src/metalHoldings.ts";

const prices: MetalPrices = {
  filsPerFineGram: { gold: 40000, silver: 500 },
  fetchedAt: "2026-12-14T00:00:00.000Z",
  source: "test",
};

test("a holding is worth its fine metal at the price per fine gram", () => {
  // 10 g of 22K: 10 × 0.916 × 400 AED = 3,664 AED.
  assert.equal(holdingValueAed({ metal: "gold", fineness: 916, weight_mg: 10000 }, prices), 366400);
  assert.equal(holdingValueAed({ metal: "platinum", fineness: 950, weight_mg: 10000 }, prices), null);
  assert.equal(holdingValueIn({ metal: "gold", fineness: 916, weight_mg: 10000 }, prices, "AED", "2026-12-14"), 366400);
  assert.equal(holdingGain(366400, 300000), 66400);
  assert.equal(holdingGain(366400, null), null);
});

test("grams typed by a person become whole milligrams", () => {
  assert.equal(parseGrams("12.5"), 12500);
  assert.equal(parseGrams("12,5"), 12500);
  assert.equal(parseGrams("0.001"), 1);
  assert.equal(parseGrams("0"), null);
  assert.equal(parseGrams("abc"), null);
  assert.equal(parseGrams("1.2345"), null);
});

test("holdings with an unknown metal or purity are dropped on load", () => {
  assert.deepEqual(
    normalizeMetalHolding({ id: "h", item_id: "i", metal: "silver", fineness: "925", weight_mg: "31103", cost: "" }),
    { id: "h", item_id: "i", metal: "silver", fineness: 925, weight_mg: 31103, cost: null },
  );
  assert.equal(normalizeMetalHolding({ item_id: "i", metal: "tin", fineness: 999, weight_mg: 1 }), null);
  assert.equal(normalizeMetalHolding({ item_id: "i", metal: "gold", fineness: 925, weight_mg: 1 }), null);
  assert.equal(normalizeMetalHolding({ item_id: "i", metal: "gold", fineness: 916, weight_mg: 0 }), null);
  assert.equal(purityLabel("gold", 875), "21K");
});

test("validation explains what's wrong", () => {
  const ok = { item_id: "i", metal: "gold" as const, fineness: 916, weight_mg: 1000, cost: null };
  validateMetalHolding(ok);
  assert.throws(() => validateMetalHolding({ ...ok, fineness: 925 }), /purity/);
  assert.throws(() => validateMetalHolding({ ...ok, weight_mg: 0 }), /grams/);
  assert.throws(() => validateMetalHolding({ ...ok, cost: -1 }), /paid/);
});

test("xaus.com responses are read, and implausible prices are refused", () => {
  assert.deepEqual(
    parseMetalSpot({ xau: { price: 495.5, currency: "AED", unit: "gram" }, silver_usd_oz: 31.1034768 }),
    { gold: 49550, silver: 367 },
  );
  assert.equal(parseMetalSpot({ xau: { price: 5, currency: "AED", unit: "gram" } }), null);
  assert.equal(parseMetalSpot({ data_state: { status: "unavailable" } }), null);
  assert.equal(
    parseMetalChart({ currency: "USD", points: [{ c: 900 }, { c: 1000 }, { c: null }] }, "platinum"),
    Math.round(((1000 * 3.6725) / 31.1034768) * 100),
  );
  assert.equal(parseMetalChart({ currency: "EUR", points: [{ c: 1000 }] }, "platinum"), null);
});

test("a metal whose price failed keeps its last known price", () => {
  const next: MetalPrices = { filsPerFineGram: { gold: 41000 }, fetchedAt: "2026-12-15T00:00:00.000Z", source: "test" };
  assert.deepEqual(mergeMetalPrices(prices, next).filsPerFineGram, { gold: 41000, silver: 500 });
  assert.equal(mergeMetalPrices(null, next), next);
});

test("fetching needs gold, and adds the other metals when they load", async () => {
  const fetcher = (async (input: RequestInfo | URL) => {
    const url = String(input);
    const body = url.includes("/spot")
      ? { xau: { price: 400, currency: "AED", unit: "gram" }, silver_usd_oz: 31.1034768 }
      : url.includes("palladium")
        ? null
        : { currency: "USD", points: [{ c: 1000 }] };
    if (body === null) return new Response("nope", { status: 500 });
    return new Response(JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
  const fetched = await fetchMetalPrices(fetcher, new Date("2026-12-14T08:00:00Z"));
  assert.equal(fetched.filsPerFineGram.gold, 40000);
  assert.equal(fetched.filsPerFineGram.silver, 367);
  assert.ok(fetched.filsPerFineGram.platinum);
  assert.equal(fetched.filsPerFineGram.palladium, undefined);
  const failing = (async () => new Response("down", { status: 503 })) as typeof fetch;
  await assert.rejects(fetchMetalPrices(failing), /503/);
});

test("items valued by weight take today's price once a day", () => {
  const items = [
    { id: "a", current_value: 100, as_of_date: "2026-12-13" },
    { id: "b", current_value: 100, as_of_date: "2026-12-14" },
    { id: "c", current_value: 100, as_of_date: "2026-12-01" },
  ];
  const holdings = [
    { item_id: "a", metal: "gold" as const, fineness: 916, weight_mg: 10000, cost: null },
    { item_id: "b", metal: "gold" as const, fineness: 916, weight_mg: 10000, cost: null },
  ];
  const due = holdingsToReprice(items, holdings, (h) => holdingValueAed(h, prices), "2026-12-14");
  assert.deepEqual(due.map((d) => [d.item.id, d.value]), [["a", 366400]]);
  assert.deepEqual(holdingsToReprice(items, holdings, () => null, "2026-12-14"), []);
});
