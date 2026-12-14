import assert from "node:assert/strict";
import test from "node:test";
import type { CapturedAlert } from "../src/domain.ts";
import {
  capturedAlertQueueDetail,
  capturedAlertQueueLabel,
  capturedAlertQueueSources,
  summarizeCapturedAlertQueue,
} from "../src/triageInbox.ts";

export function makeAlert(patch: Partial<CapturedAlert> = {}): CapturedAlert {
  return {
    id: "alert-demo",
    source: "sms_native",
    subject: "Demo shop",
    raw_text: "",
    parsed_type: "expense",
    parsed_amount: 10000,
    parsed_date: "2026-06-15",
    parsed_payee: "Demo shop",
    parsed_notes: "",
    account_hint: "",
    status: "pending",
    created_at_iso: "2026-06-15T12:00:00Z",
    confidence: 0.9,
    ...patch,
  };
}

test("empty and absent queues have zero counts and a consistent label", () => {
  assert.deepEqual(summarizeCapturedAlertQueue(undefined), {
    pendingCount: 0,
    lowConfidenceCount: 0,
    unparsedCount: 0,
    totalNeedsReview: 0,
    bySource: { email: 0, shortcut: 0, sms_native: 0 },
    batchCount: 0,
    label: "Review 0 imports",
  });
  assert.deepEqual(
    summarizeCapturedAlertQueue([]),
    summarizeCapturedAlertQueue(undefined),
  );
});

test("counts only pending alerts, without counting low confidence twice", () => {
  const alerts = [
    makeAlert({ confidence: 0.85 }),
    makeAlert({ id: "low", confidence: 0.84 }),
    makeAlert({ id: "unknown", confidence: null }),
    makeAlert({ id: "missing", confidence: undefined }),
    makeAlert({ id: "imported", status: "imported", confidence: 0 }),
    makeAlert({ id: "dismissed", status: "dismissed", confidence: 0 }),
  ];
  const snapshot = structuredClone(alerts);
  const queue = summarizeCapturedAlertQueue(alerts, 3);
  assert.equal(queue.pendingCount, 4);
  assert.equal(queue.lowConfidenceCount, 3);
  assert.equal(queue.unparsedCount, 3);
  assert.equal(queue.totalNeedsReview, 7);
  assert.equal(queue.label, "Review 7 imports");
  assert.match(
    capturedAlertQueueDetail(queue),
    /4 pending · 3 low confidence · 3 unparsed/,
  );
  assert.deepEqual(alerts, snapshot);
});

test("groups pending sources and distinct named batches deterministically", () => {
  const alerts = [
    makeAlert({ batch_id: "batch-a" }),
    makeAlert({ id: "two", batch_id: "batch-a", source: "email" }),
    makeAlert({ id: "three", batch_id: "batch-b", source: "shortcut" }),
    makeAlert({ id: "four", batch_id: " " }),
    makeAlert({ id: "done", batch_id: "batch-c", status: "imported" }),
  ];
  const queue = summarizeCapturedAlertQueue(alerts);
  assert.deepEqual(queue.bySource, { email: 1, shortcut: 1, sms_native: 2 });
  assert.equal(queue.batchCount, 2);
  assert.equal(
    capturedAlertQueueSources(queue),
    "Email: 1 · Shortcut: 1 · SMS: 2",
  );
  assert.deepEqual(summarizeCapturedAlertQueue(alerts.toReversed()), queue);
});

test("unparsed-only queues and invalid counts remain well-defined", () => {
  assert.equal(summarizeCapturedAlertQueue([], 2).label, "Review 2 imports");
  for (const count of [-1, NaN, Infinity])
    assert.equal(summarizeCapturedAlertQueue([], count).unparsedCount, 0);
  assert.equal(summarizeCapturedAlertQueue([], 2.9).unparsedCount, 2);
  assert.equal(
    capturedAlertQueueLabel(3, (s) => s.replace("Review", "Check")),
    "Check 3 imports",
  );
});
