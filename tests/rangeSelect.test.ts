import { test } from "node:test";
import assert from "node:assert/strict";
import { rangeTargets, shiftHeld, toggleWithRange } from "../src/rangeSelect.ts";

const order = ["a", "b", "c", "d", "e"];

test("shift-click selects everything between the last click and this one", () => {
  assert.deepEqual([...toggleWithRange(new Set(["b"]), order, "b", "d", true)].sort(), ["b", "c", "d"]);
  assert.deepEqual([...toggleWithRange(new Set(["d"]), order, "d", "a", true)].sort(), ["a", "b", "c", "d"]);
});

test("shift-click on a checked row clears the range", () => {
  const all = new Set(order);
  assert.deepEqual([...toggleWithRange(all, order, "b", "d", true)].sort(), ["a", "e"]);
});

test("a plain click, a missing anchor or a row no longer listed changes one row", () => {
  assert.deepEqual(rangeTargets(order, "b", "d", false), ["d"]);
  assert.deepEqual(rangeTargets(order, null, "d", true), ["d"]);
  assert.deepEqual(rangeTargets(order, "gone", "d", true), ["d"]);
});

test("reads Shift from the click behind a checkbox change", () => {
  assert.equal(shiftHeld({ nativeEvent: { shiftKey: true } }), true);
  assert.equal(shiftHeld({ nativeEvent: {} }), false);
  assert.equal(shiftHeld({}), false);
});
