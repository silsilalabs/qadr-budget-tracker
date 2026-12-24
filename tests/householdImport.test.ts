import test from "node:test";
import assert from "node:assert/strict";
import {
  attributableCategories,
  splitHouseholdRows,
  withAttributableCategories,
} from "../src/householdImport.ts";
import type { Account, Category } from "../src/domain.ts";
import type { OwnedHouseholdData } from "../src/householdWorkspaces.ts";
import type { ImportTransaction } from "../src/csv.ts";
import { groupStagedAlertsByMerchant } from "../src/triageInbox.ts";

const food: Category = {
  id: "home-food",
  name: "Food",
  description: "",
  color: "#000",
  household_owned: true,
  household_id: "home",
};
const owned = (can = true): Record<string, OwnedHouseholdData> => ({
  home: {
    enabled: true,
    can_write: can,
    can_assign_expenses: can,
    can_attribute_personal_expenses: can,
    categories: [food],
  },
});
const accounts = [
  { id: "card", name: "Card", type: "credit_card", user_id: "me" },
  { id: "joint", name: "Joint", type: "current", household_owned: true, household_id: "home" },
  { id: "shared", name: "Shared", type: "current", user_id: "me", household_id: "home" },
] as Account[];
const row = (over: Partial<ImportTransaction> = {}): ImportTransaction => ({
  type: "expense",
  amount: 4200,
  account_id: "card",
  to_account_id: null,
  category_id: "home-food",
  date: "2026-12-20",
  payee: "Sample Mart",
  notes: "",
  ...over,
});

test("only households you can add expenses to offer their categories", () => {
  assert.deepEqual(attributableCategories(owned()).map((c) => c.id), ["home-food"]);
  assert.equal(attributableCategories(owned(false)).length, 0);
  const ledger = withAttributableCategories({ categories: [] as Category[] }, owned());
  assert.deepEqual(ledger.categories.map((c) => c.id), ["home-food"]);
});

test("a personal-card row for a household category is saved personal, then moved", () => {
  const { rows, moves } = splitHouseholdRows([row()], accounts, owned(), "me", () => "new-id");
  assert.equal(rows[0].category_id, null);
  assert.equal(rows[0].id, "new-id");
  assert.deepEqual(moves, [
    { transactionId: "new-id", householdId: "home", categoryId: "home-food", shareAmount: 4200 },
  ]);
  // An SMS row keeps its own id, so a replay moves the same transaction.
  const sms = splitHouseholdRows([{ ...row(), id: "sms-1" }], accounts, owned(), "me");
  assert.equal(sms.moves[0].transactionId, "sms-1");
});

test("rows that can't be moved lose the household category instead of failing", () => {
  const cases = [
    row({ type: "income" }),
    row({ account_id: "joint" }),
    row({ account_id: "shared" }),
    row({ splits: [{ category_id: null, amount: 4200 }] }),
  ];
  const { rows, moves } = splitHouseholdRows(cases, accounts, owned(), "me");
  assert.equal(moves.length, 0);
  assert.ok(rows.every((r) => r.category_id === null));
  const viewer = splitHouseholdRows([row()], accounts, owned(false), "me");
  assert.equal(viewer.moves.length, 0);
  assert.equal(viewer.rows[0].category_id, null);
});

test("personal categories pass through untouched", () => {
  const r = row({ category_id: "groceries" });
  const { rows, moves } = splitHouseholdRows([r], accounts, owned(), "me");
  assert.equal(rows[0], r);
  assert.equal(moves.length, 0);
});

test("To review groups follow your rule to a household category", () => {
  const ledger = {
    accounts,
    categories: [
      { id: "shopping", name: "Shopping", description: "", color: "#000" },
      food,
    ],
    transactions: [],
    rules: [
      {
        id: "r1",
        name: "Sample Mart",
        enabled: true,
        priority: 1,
        match_field: "payee",
        match_type: "contains",
        pattern: "sample mart",
        set_category_id: "home-food",
      },
    ],
    captured_alerts: [
      {
        id: "a1",
        source: "sms",
        status: "pending",
        raw_text: "",
        subject: "",
        created_at_iso: "2026-12-20T10:00:00.000Z",
        parsed_type: "expense",
        parsed_amount: 4200,
        parsed_date: "2026-12-20",
        parsed_payee: "SAMPLE MART",
        parsed_notes: "",
        account_hint: "",
        account_id: "card",
        suggested_category_id: "shopping",
        confidence: 0.9,
      },
    ],
  } as never;
  const groups = groupStagedAlertsByMerchant(
    (ledger as { captured_alerts: never }).captured_alerts,
    ledger,
    () => ({
      category_id: "shopping",
      canonical: "Shopping",
      confidence: 0.95,
      decidedBy: "model",
      needsReview: false,
      payee: null,
    }),
  );
  assert.equal(groups[0]?.suggestedCategoryId, "home-food");
  assert.equal(groups[0]?.decidedBy, "user rule");
});

test("Android never auto-saves an SMS whose rule points at a household category", async () => {
  const { demoLedger } = await import("../src/demo.ts");
  const { createDefaultSmsLink } = await import("../src/mobile/smsLinks.ts");
  const { prepareEngineState, processSingleSms } = await import("../src/mobile/smsPipeline.ts");
  const ledger = demoLedger();
  const acc = ledger.accounts[0]!;
  const link = { id: "l1", created_at: "2026-11-01T00:00:00Z", ...createDefaultSmsLink(acc.id, ["ADCB"], "ADCB") };
  const personalCat = ledger.categories[0]!.id;
  const ctx = (target: string, householdCategoryIds?: string[]) => ({
    links: [link],
    accounts: ledger.accounts.map((a) => ({ id: a.id, name: a.name, type: a.type, opening_date: a.opening_date, currency: a.currency })),
    categories: ledger.categories.map((c) => ({ id: c.id, name: c.name, color: c.color, emoji: c.emoji })),
    rules: [{ id: "r", name: "r", enabled: true, priority: 1, match_field: "payee" as const, match_type: "contains" as const, pattern: "sample mart", set_category_id: target }],
    learningSettings: null,
    learningExamples: [],
    categoryMap: {},
    baseModel: null,
    existingKeys: [],
    householdCategoryIds,
  });
  const sms = {
    id: "s1",
    sender: "ADCB",
    body: "AED 48.50 spent on your ADCB Card XX4512 at SAMPLE MART, DUBAI-AE on 07/11/2026. Avl Bal is AED 4,210.50.",
    timestampMs: Date.UTC(2026, 10, 7, 10, 0, 0),
  };
  const toHome = ctx("home-food", ["home-food"]);
  const home = processSingleSms(sms, toHome, prepareEngineState(toHome));
  assert.equal(home.action, "needs_review");
  assert.equal(home.transaction?.category_id, null);
  assert.equal(home.decidedBy, "user rule");
  // No personal guess is stored beside it to win on review.
  assert.deepEqual(home.topSuggestions, []);

  const toMine = ctx(personalCat);
  const mine = processSingleSms(sms, toMine, prepareEngineState(toMine));
  assert.equal(mine.transaction?.category_id, personalCat);
});

test("a rule with an amount limit only decides a group when every alert meets it", () => {
  const alert = (id: string, amount: number) => ({
    id,
    source: "sms",
    status: "pending",
    raw_text: "",
    subject: "",
    created_at_iso: "2026-12-20T10:00:00.000Z",
    parsed_type: "expense",
    parsed_amount: amount,
    parsed_date: "2026-12-20",
    parsed_payee: "SAMPLE MART",
    parsed_notes: "",
    account_hint: "",
    account_id: "card",
  });
  const make = (alerts: unknown[]) =>
    ({
      accounts,
      categories: [food],
      transactions: [],
      rules: [
        {
          id: "r1",
          name: "Small Sample Mart",
          enabled: true,
          priority: 1,
          match_field: "payee",
          match_type: "contains",
          pattern: "sample mart",
          max_amount: 10000,
          set_category_id: "home-food",
        },
      ],
      captured_alerts: alerts,
    }) as never;
  const mixed = make([alert("a1", 2000), alert("a2", 16000)]);
  const g1 = groupStagedAlertsByMerchant((mixed as { captured_alerts: never }).captured_alerts, mixed);
  assert.notEqual(g1[0]?.suggestedCategoryId, "home-food");
  const small = make([alert("a1", 2000), alert("a2", 3000)]);
  const g2 = groupStagedAlertsByMerchant((small as { captured_alerts: never }).captured_alerts, small);
  assert.equal(g2[0]?.suggestedCategoryId, "home-food");
});
