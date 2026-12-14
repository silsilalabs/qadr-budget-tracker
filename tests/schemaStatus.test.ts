import assert from "node:assert/strict";
import test from "node:test";
import { MissingCollectionError } from "../src/backend.ts";
import {
  EXPECTED_COLLECTIONS,
  checkSchemaStatus,
  collectionName,
  formatMissingCollections,
  summarizeSchemaStatus,
} from "../src/schemaStatus.ts";

test("summarizeSchemaStatus reports ok when all collections exist", () => {
  assert.equal(EXPECTED_COLLECTIONS.length, 22);
  for (const required of [
    "notification_prefs",
    "notification_log",
    "capture_tokens",
    "captured_alerts",
    "push_subscriptions",
    "households",
    "household_members",
  ] as const) {
    assert.ok(
      EXPECTED_COLLECTIONS.includes(required),
      `Missing ${required} in EXPECTED_COLLECTIONS`,
    );
  }
  const status = summarizeSchemaStatus(
    EXPECTED_COLLECTIONS.map((table) => ({ table, exists: true })),
  );
  assert.equal(status.checked, true);
  assert.equal(status.ok, true);
  assert.deepEqual(status.missing, []);
});

test("summarizeSchemaStatus lists missing qadr_* collections", () => {
  const status = summarizeSchemaStatus([
    { table: "accounts", exists: true },
    { table: "budgets", exists: false },
    { table: "ml_settings", exists: false },
  ]);
  assert.equal(status.checked, true);
  assert.equal(status.ok, false);
  assert.deepEqual(status.missing, ["qadr_budgets", "qadr_ml_settings"]);
});

test("formatMissingCollections truncates lists longer than 3", () => {
  assert.equal(formatMissingCollections([]), "");
  assert.equal(
    formatMissingCollections(["qadr_budgets", "qadr_ml_settings"]),
    "qadr_budgets, qadr_ml_settings",
  );
  assert.equal(
    formatMissingCollections([
      "qadr_a",
      "qadr_b",
      "qadr_c",
      "qadr_d",
      "qadr_e",
    ]),
    "qadr_a, qadr_b, qadr_c (+2 more)",
  );
});

test("checkSchemaStatus catches MissingCollectionError and reports missing tables", async () => {
  const status = await checkSchemaStatus(
    async (table) => {
      if (table === "budgets") {
        throw new MissingCollectionError("Not found", 404);
      }
      return table !== "csv_presets";
    },
    ["accounts", "budgets", "csv_presets"],
  );
  assert.equal(status.checked, true);
  assert.equal(status.ok, false);
  assert.deepEqual(status.missing, ["qadr_budgets", "qadr_csv_presets"]);
});

test("checkSchemaStatus returns unchecked ok on unexpected network error", async () => {
  const status = await checkSchemaStatus(
    async () => {
      throw new Error("Network error");
    },
    ["accounts", "budgets"],
  );
  assert.equal(status.checked, false);
  assert.equal(status.ok, true);
  assert.deepEqual(status.missing, []);
});

test("collectionName prefixes qadr_", () => {
  assert.equal(collectionName("transactions"), "qadr_transactions");
});
