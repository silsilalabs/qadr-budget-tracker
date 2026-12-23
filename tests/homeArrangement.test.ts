import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cardsPerRow,
  fitRows,
  fitSpans,
  moveHomeItem,
  normalizeHomeList,
  stepHomeItem,
  toggleHomeItem,
} from "../src/homeArrangement.ts";

const ids = ["a", "b", "c", "d"];

test("a missing or broken saved layout falls back to the default order", () => {
  assert.deepEqual(normalizeHomeList(undefined, ids), { order: ids, hidden: [] });
  assert.deepEqual(normalizeHomeList("junk", ids), { order: ids, hidden: [] });
  assert.deepEqual(normalizeHomeList({ order: 3, hidden: {} }, ids), {
    order: ids,
    hidden: [],
  });
});

test("a saved layout drops unknown ids and keeps new sections near their default place", () => {
  const list = normalizeHomeList(
    { order: ["c", "gone", "a", "c"], hidden: ["gone", "a", 4] },
    ids,
  );
  // b follows a, as it does by default; d follows c.
  assert.deepEqual(list.order, ["c", "d", "a", "b"]);
  assert.deepEqual(list.hidden, ["a"]);
  assert.deepEqual(normalizeHomeList({ order: ["d"] }, ids).order, ["a", "b", "c", "d"]);
});

test("moving and stepping reorder the list", () => {
  assert.deepEqual(moveHomeItem(ids, "a", "c", "after"), ["b", "c", "a", "d"]);
  assert.deepEqual(moveHomeItem(ids, "d", "a", "before"), ["d", "a", "b", "c"]);
  assert.deepEqual(moveHomeItem(ids, "a", "a", "after"), ids);
  assert.deepEqual(moveHomeItem(ids, "a", "zz", "after"), ids);
  assert.deepEqual(stepHomeItem(ids, "b", -1), ["b", "a", "c", "d"]);
  assert.deepEqual(stepHomeItem(ids, "d", 1), ids);
});

test("hiding and showing keep the order", () => {
  const list = { order: ids, hidden: [] };
  const hidden = toggleHomeItem(list, "b", true);
  assert.deepEqual(hidden, { order: ids, hidden: ["b"] });
  assert.deepEqual(toggleHomeItem(hidden, "b", false), list);
});

test("cards per row follows the width, within the cap", () => {
  assert.equal(cardsPerRow(0, 200, 16, 6), 1);
  assert.equal(cardsPerRow(390, 200, 16, 6), 1);
  assert.equal(cardsPerRow(432, 200, 16, 6), 2);
  assert.equal(cardsPerRow(1240, 200, 16, 6), 5);
  assert.equal(cardsPerRow(4000, 200, 16, 6), 6);
});

test("cards split into even rows that fill the width", () => {
  assert.deepEqual(fitRows(3, 4), [3]);
  assert.deepEqual(fitRows(4, 4), [4]);
  assert.deepEqual(fitRows(5, 4), [3, 2]);
  assert.deepEqual(fitRows(8, 6), [4, 4]);
  assert.deepEqual(fitRows(3, 2), [2, 1]);
  assert.deepEqual(fitRows(3, 2, true), [1, 2]);
  assert.deepEqual(fitRows(0, 4), []);
  assert.deepEqual(fitSpans(5, 4), [3, 3, 3, 2, 2]);
  assert.deepEqual(fitSpans(3, 2, true), [1, 2, 2]);
});

test("sections hidden by default stay hidden until a layout is saved, then follow it", () => {
  const ids = ["a", "b", "c"];
  assert.deepEqual(normalizeHomeList(undefined, ids, ["c"]), { order: ids, hidden: ["c"] });
  assert.deepEqual(normalizeHomeList({ order: ids, hidden: [] }, ids, ["c"]).hidden, []);
  assert.deepEqual(normalizeHomeList({ order: ids }, ids, ["c", "gone"]).hidden, ["c"]);
});
