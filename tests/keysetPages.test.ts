import assert from "node:assert/strict";
import test from "node:test";
import {
  idBoundary,
  idPosition,
  readAllByKeyset,
  sliceBounds,
  type KeysetBounds,
  type KeysetProgress,
} from "../src/keysetPages.ts";

/** Deterministic pseudo-random UUIDs (mulberry32), so the test needs no crypto. */
function fakeIds(count: number, seed = 7): string[] {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0).toString(16).padStart(8, "0");
  };
  const ids = new Set<string>();
  while (ids.size < count) {
    const out = next() + next() + next() + next();
    ids.add(`${out.slice(0, 8)}-${out.slice(8, 12)}-${out.slice(12, 16)}-${out.slice(16, 20)}-${out.slice(20)}`);
  }
  return [...ids].sort();
}

function fakeTable(ids: string[]) {
  const calls: KeysetBounds[] = [];
  const fetchPage = async (b: KeysetBounds, limit: number) => {
    calls.push(b);
    return ids
      .filter((id) =>
        (!b.after || id > b.after) && (!b.from || id >= b.from) && (!b.before || id < b.before)
      )
      .slice(0, limit)
      .map((id) => ({ id }));
  };
  return { calls, fetchPage };
}

test("a small table is read in one request", async () => {
  const ids = fakeIds(120);
  const table = fakeTable(ids);
  const rows = await readAllByKeyset(table.fetchPage, { pageSize: 500 });
  assert.deepEqual(rows.map((r) => r.id), ids);
  assert.equal(table.calls.length, 1);
});

test("a large table comes back complete, in id order, with no duplicates", async () => {
  for (const count of [500, 501, 1999, 6572, 12000]) {
    const ids = fakeIds(count, count);
    const table = fakeTable(ids);
    const progress: KeysetProgress[] = [];
    const rows = await readAllByKeyset(table.fetchPage, {
      pageSize: 500,
      onProgress: (p) => progress.push(p),
    });
    assert.deepEqual(rows.map((r) => r.id), ids, `count ${count}`);
    assert.equal(progress.at(-1)?.fraction, 1);
    assert.equal(progress.at(-1)?.loaded, count);
    for (let i = 1; i < progress.length; i++) {
      assert.ok(progress[i].loaded >= progress[i - 1].loaded);
    }
  }
});

test("6,572 rows take 3 rounds of requests instead of 14", async () => {
  const ids = fakeIds(6572);
  const table = fakeTable(ids);
  // Each request waits one tick of a fake clock; parallel requests share a tick.
  let rounds = 0;
  let pending: Array<() => void> = [];
  const tick = () => {
    const ready = pending;
    pending = [];
    if (ready.length) rounds++;
    ready.forEach((resolve) => resolve());
  };
  const timer = setInterval(tick, 2);
  try {
    await readAllByKeyset(async (b, limit) => {
      await new Promise<void>((resolve) => pending.push(resolve));
      return table.fetchPage(b, limit);
    }, { pageSize: 500 });
  } finally {
    clearInterval(timer);
  }
  assert.equal(rounds, 3);
  assert.ok(table.calls.length <= 1 + 8 * 2, `requests: ${table.calls.length}`);
});

test("slice bounds cover the rest of the id space without gaps", () => {
  const last = "1f000000-0000-4000-8000-000000000000";
  const bounds = sliceBounds(last, 4);
  assert.equal(bounds.length, 4);
  assert.equal(bounds[0].after, last);
  assert.equal(bounds.at(-1)?.before, undefined);
  for (let i = 1; i < bounds.length; i++) {
    assert.equal(bounds[i].from, bounds[i - 1].before);
  }
  assert.equal(idPosition(idBoundary(0xabcdef01)), 0xabcdef01);
});

test("the very end of the id space still yields one open slice", () => {
  const bounds = sliceBounds("ffffffff-ffff-4fff-bfff-fffffffffff0", 8);
  assert.deepEqual(bounds, [{ after: "ffffffff-ffff-4fff-bfff-fffffffffff0" }]);
});

test("tables without UUID ids fall back to sequential keyset pages", async () => {
  const ids = Array.from({ length: 1234 }, (_, i) => `row-${String(i).padStart(5, "0")}`);
  const table = fakeTable(ids);
  const rows = await readAllByKeyset(table.fetchPage, { pageSize: 500 });
  assert.deepEqual(rows.map((r) => r.id), ids);
  assert.equal(table.calls.length, 3);
});
