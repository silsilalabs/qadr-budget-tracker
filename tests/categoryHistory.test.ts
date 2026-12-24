import test from "node:test";
import assert from "node:assert/strict";
import {
  buildHistoryLookup,
  findInHistory,
  historyConfidence,
  historyFromRows,
  historyKey,
  historyToRows,
} from "../src/ledger/history.ts";
import { suggestCategory, withHistory } from "../src/ledger/learning.ts";
import { suggestCategoryForAlert } from "../src/captureAlerts.ts";
import type { CapturedAlert, Ledger, Transaction } from "../src/domain.ts";

const ids = new Set(["food", "shopping", "coffee", "home-food"]);
let n = 0;
const tx = (
  payee: string,
  category_id: string | null,
  date: string,
  extra: Partial<Transaction> = {},
): Transaction => ({
  id: `t${++n}`,
  type: "expense",
  amount: 5000,
  account_id: "card",
  to_account_id: null,
  category_id,
  date,
  payee,
  notes: "",
  ...extra,
});
const TODAY = "2026-12-20";

test("historyKey keeps letters in any script and drops digits and punctuation", () => {
  assert.equal(historyKey("Noon.com*4421 DXB"), "NOON COM DXB");
  assert.equal(historyKey("  مطعم   الفرح 12 "), "مطعم الفرح");
  assert.equal(historyKey(""), "");
  assert.equal(historyKey(null), "");
});

test("the newest choices for a payee decide, and old habits fade", () => {
  const lookup = buildHistoryLookup(
    [
      // Two years ago it was Shopping, which no longer counts.
      tx("Sample Mart", "shopping", "2024-10-01"),
      tx("Sample Mart", "shopping", "2024-10-02"),
      tx("Sample Mart", "home-food", "2026-11-01"),
      tx("Sample Mart", "home-food", "2026-11-15"),
      tx("Sample Mart", "home-food", "2026-12-01"),
    ],
    ids,
    TODAY,
  );
  const hit = lookup.get("SAMPLE MART");
  assert.ok(hit);
  assert.equal(hit.category_id, "home-food");
  assert.equal(hit.share, 1);
  assert.equal(hit.count, 3);
  assert.ok(historyConfidence(hit) > 0.9);
});

test("a changed habit wins once it is the most recent majority", () => {
  const rows = [
    tx("Cafe Test", "coffee", "2026-01-01"),
    tx("Cafe Test", "coffee", "2026-02-01"),
    tx("Cafe Test", "coffee", "2026-03-01"),
    ...Array.from({ length: 6 }, (_, i) =>
      tx("Cafe Test", "food", `2026-1${i % 3}-0${i + 1}`),
    ),
  ];
  const hit = buildHistoryLookup(rows, ids, TODAY).get("CAFE TEST");
  assert.equal(hit?.category_id, "food");
});

test("transfers, income, splits, uncategorised and deleted categories are skipped", () => {
  const lookup = buildHistoryLookup(
    [
      tx("A Shop", null, "2026-12-01"),
      tx("B Shop", "food", "2026-12-01", { type: "income" }),
      tx("C Shop", "food", "2026-12-01", { type: "transfer" }),
      tx("D Shop", "food", "2026-12-01", {
        splits: [{ category_id: "food", amount: 2500 }],
      } as Partial<Transaction>),
      tx("E Shop", "gone", "2026-12-01"),
    ],
    ids,
    TODAY,
  );
  assert.equal(lookup.size, 0);
});

test("bank text with extra words still finds the saved payee", () => {
  const lookup = buildHistoryLookup(
    [tx("Sample Mart", "home-food", "2026-12-01")],
    ids,
    TODAY,
  );
  assert.equal(
    findInHistory(lookup, "SAMPLE MART ONLINE DUBAI")?.category_id,
    "home-food",
  );
  // A short first word alone never matches.
  const short = buildHistoryLookup([tx("Al", "food", "2026-12-01")], ids, TODAY);
  assert.equal(findInHistory(short, "AL SOMETHING ELSE"), null);
});

test("history beats the generic guess but not the user's own corrections", () => {
  const history = buildHistoryLookup(
    [
      tx("Sample Mart", "home-food", "2026-12-01"),
      tx("Sample Mart", "home-food", "2026-12-05"),
      tx("Sample Mart", "home-food", "2026-12-09"),
    ],
    ids,
    TODAY,
  );
  const personal = withHistory(null, history);
  const s = suggestCategory(personal, null, { Shopping: "shopping" }, "SAMPLE MART", 50);
  assert.equal(s.category_id, "home-food");
  assert.equal(s.decidedBy, "your history");
  assert.equal(s.needsReview, false);
  assert.equal(s.payee, "Sample Mart");

  const corrected = withHistory(
    {
      lookup: new Map([
        ["SAMPLE MART", { category_id: "coffee", share: 1, count: 3, payee: "Sample" }],
      ]),
      classifier: null,
      stats: {
        examples: 3,
        holdout: 0,
        personalAccuracy: null,
        baselineAccuracy: null,
        usesClassifier: false,
      },
    },
    history,
  );
  const c = suggestCategory(corrected, null, {}, "SAMPLE MART", 50);
  assert.equal(c.category_id, "coffee");
  assert.equal(c.decidedBy, "your corrections");
});

test("a single mixed past choice is only a suggestion to review", () => {
  const history = buildHistoryLookup(
    [
      tx("Zorblax Qwerty", "food", "2026-12-01"),
      tx("Zorblax Qwerty", "coffee", "2026-12-02"),
    ],
    ids,
    TODAY,
  );
  const s = suggestCategory(withHistory(null, history), null, {}, "ZORBLAX QWERTY", 10);
  assert.equal(s.decidedBy, "your history");
  assert.equal(s.needsReview, true);
});

test("history rows survive JSON for the Android engine", () => {
  const lookup = buildHistoryLookup(
    [tx("Sample Mart", "food", "2026-12-01"), tx("Cafe Test", "coffee", "2026-12-01")],
    ids,
    TODAY,
  );
  const back = historyFromRows(JSON.parse(JSON.stringify(historyToRows(lookup))));
  const sorted = (m: Map<string, unknown>) =>
    [...m].sort((a, b) => a[0].localeCompare(b[0]));
  assert.deepEqual(sorted(back), sorted(lookup));
  assert.equal(historyFromRows("nope").size, 0);
  assert.equal(historyFromRows([[1, 2, 3]]).size, 0);
});

test("the user's rule beats the AI's guess for a captured alert", () => {
  const ledger = {
    accounts: [],
    categories: [
      { id: "shopping", name: "Shopping", description: "", color: "#000" },
      { id: "food", name: "Food", description: "", color: "#000" },
    ],
    transactions: [],
    rules: [
      {
        id: "r1",
        name: "Sample Mart is food",
        enabled: true,
        priority: 1,
        match_field: "payee",
        match_type: "contains",
        pattern: "sample mart",
        set_category_id: "food",
      },
    ],
  } as unknown as Ledger;
  const alert = {
    id: "a1",
    source: "shortcut",
    status: "pending",
    raw_text: "",
    subject: "",
    created_at_iso: "2026-12-01T10:00:00.000Z",
    parsed_type: "expense",
    parsed_amount: 5000,
    parsed_date: "2026-12-01",
    parsed_payee: "Sample Mart",
    parsed_notes: "",
    account_hint: "",
  } as CapturedAlert;
  const res = suggestCategoryForAlert(alert, ledger, () => ({
    category_id: "shopping",
    canonical: "Shopping",
    confidence: 0.95,
    decidedBy: "model",
    needsReview: false,
    payee: null,
  }));
  assert.equal(res.category_id, "food");
});
