import { test } from "node:test";
import assert from "node:assert/strict";
import { formatDate, formatDayHeading, formatShortDate } from "../src/dates.ts";

test("formatDate gives day, short month and year", () => {
  assert.equal(formatDate("2026-12-18"), "18 Dec 2026");
  assert.equal(formatDate("2025-01-05"), "5 Jan 2025");
});

test("formatDate reads timestamps as the UAE calendar day", () => {
  // 22:30 UTC on 17 Dec is already 18 Dec in Dubai.
  assert.equal(formatDate("2026-12-17T22:30:00Z"), "18 Dec 2026");
});

test("formatShortDate drops the year only inside the current year", () => {
  assert.equal(formatShortDate("2026-12-18", "2026-12-23"), "18 Dec");
  assert.equal(formatShortDate("2025-12-18", "2026-12-23"), "18 Dec 2025");
});

test("formatDayHeading names the weekday", () => {
  assert.match(formatDayHeading("2026-12-18"), /^Friday,? 18 December 2026$/);
});
