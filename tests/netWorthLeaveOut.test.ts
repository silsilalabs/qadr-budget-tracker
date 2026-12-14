import assert from "node:assert/strict";
import test from "node:test";
import { normalizeRecord } from "../src/backendTypes.ts";
import {
  buildNetWorthSeries,
  computeNetWorthBreakdown,
  computeNetWorthSummary,
  countsInNetWorth,
  validateNetWorthItem,
  type NetWorthItem,
  type NetWorthSnapshot,
} from "../src/netWorth.ts";

const gold: NetWorthItem = {
  id: "gold",
  name: "Gold bangles",
  kind: "asset",
  category: "gold",
  current_value: 500_000,
  as_of_date: "2026-02-01",
  notes: "",
  color: "#b8860b",
};
const car: NetWorthItem = {
  id: "car",
  name: "Car",
  kind: "asset",
  category: "vehicle",
  current_value: 300_000,
  as_of_date: "2026-02-01",
  notes: "",
  color: "#1d5b48",
};
const snapshots: NetWorthSnapshot[] = [
  { id: "s1", item_id: "gold", value: 500_000, date: "2026-02-01", notes: "" },
  { id: "s2", item_id: "car", value: 300_000, date: "2026-02-01", notes: "" },
];

test("items count in Net Worth unless they were left out", () => {
  assert.equal(countsInNetWorth(gold), true);
  assert.equal(countsInNetWorth({ include_in_net_worth: true }), true);
  assert.equal(countsInNetWorth({ include_in_net_worth: false }), false);
});

test("a left-out item keeps its value but adds nothing to the totals", () => {
  const leftOut = { ...gold, include_in_net_worth: false };
  const breakdown = computeNetWorthBreakdown([], [], [leftOut, car], "2026-02-28");
  assert.equal(breakdown.summary.trackedAssets, 300_000);
  assert.equal(breakdown.summary.netWorth, 300_000);
  assert.equal(breakdown.summary.excludedItemCount, 1);
  assert.deepEqual(breakdown.assets.map((e) => e.itemId), ["car"]);
  assert.equal(breakdown.excludedItems.length, 1);
  assert.equal(breakdown.excludedItems[0].itemId, "gold");
  assert.equal(breakdown.excludedItems[0].amount, 500_000);
  assert.equal(breakdown.excludedItems[0].sourceLabel, "Left out of Net Worth");

  const all = computeNetWorthSummary([], [], [gold, car], "2026-02-28");
  assert.equal(all.netWorth, 800_000);
  assert.equal(all.excludedItemCount, 0);
});

test("the Net Worth history leaves out the same items", () => {
  const leftOut = { ...gold, include_in_net_worth: false };
  const series = buildNetWorthSeries([], [], [leftOut, car], snapshots, 2, "2026-02-28");
  const feb = series.find((p) => p.month === "2026-02")!;
  assert.equal(feb.trackedAssets, 300_000);
  assert.equal(feb.netWorth, 300_000);
});

test("only a true or false switch is accepted", () => {
  validateNetWorthItem({ ...gold, include_in_net_worth: false });
  assert.throws(
    () => validateNetWorthItem({ ...gold, include_in_net_worth: "no" as unknown as boolean }),
    /counts in Net Worth/,
  );
});

test("rows keep the switch only when it is off", () => {
  const row = { ...gold, include_in_net_worth: false };
  assert.equal(normalizeRecord("net_worth_items", row).include_in_net_worth, false);
  const counted = normalizeRecord("net_worth_items", { ...gold, include_in_net_worth: true });
  assert.equal("include_in_net_worth" in counted, false);
});
