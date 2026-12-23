import assert from "node:assert/strict";
import test from "node:test";
import {
  emptyLedger,
  type Ledger,
  type RecurringSchedule,
  type SavingsGoal,
} from "../src/domain.ts";
import { buildReviewNext, filterReviewNextItems } from "../src/reviewNext.ts";
import { ARABIC_UI } from "../src/arabicUi.ts";

const date = "2026-06-15";

test("review copy translates templates before inserting counts", () => {
  const [item] = buildReviewNext(emptyLedger, date, {
    unparsedCount: 2,
    text: (phrase) => ARABIC_UI[phrase] ?? phrase,
  });
  assert.equal(item.title, "2 للمراجعة");
  assert.equal(item.actionLabel, "مراجعة");
  assert.match(item.detail, /2 رسائل تعذّرت قراءتها/);
});
const schedule: RecurringSchedule = {
  id: "rent",
  name: "Demo rent",
  type: "expense",
  amount: 10000,
  amount_type: "fixed",
  account_id: "cash",
  category_id: "bills",
  frequency: "monthly",
  start_date: "2026-06-01",
  end_date: null,
  status: "active",
  notes: "",
};
const goal: SavingsGoal = {
  id: "trip",
  name: "Demo trip",
  target_amount: 100000,
  current_amount: 0,
  target_date: "2026-07-01",
  account_id: null,
  color: "#123456",
  kind: "savings",
  status: "active",
  notes: "",
};
function ledger(patch: Partial<Ledger> = {}): Ledger {
  return {
    ...emptyLedger,
    accounts: [
      {
        id: "cash",
        name: "Demo cash",
        type: "cash",
        opening_balance: 0,
        opening_date: "2026-01-01",
        color: "#123456",
      },
    ],
    categories: [
      { id: "bills", name: "Demo bills", color: "#123456", description: "" },
    ],
    budgets: [
      {
        id: "budget",
        category_id: "bills",
        amount: 10000,
        start_month: "2026-06",
        end_month: null,
      },
    ],
    transactions: [],
    ...patch,
  };
}
function spending(amount: number, txDate = date): Ledger {
  return ledger({
    transactions: [
      {
        id: "expense",
        type: "expense",
        account_id: "cash",
        to_account_id: null,
        category_id: "bills",
        date: txDate,
        amount,
        payee: "Demo shop",
        notes: "",
      },
    ],
  });
}

test("empty ledger and resolved work produce no review items", () => {
  assert.deepEqual(buildReviewNext(emptyLedger, date), []);
  assert.deepEqual(
    buildReviewNext(
      ledger({
        goals: [{ ...goal, current_amount: goal.target_amount }],
        recurring: [{ ...schedule, status: "paused" }],
      }),
      date,
    ),
    [],
  );
});

test("priority is imports, overdue recurring, limit reached, near limit, goal pace", () => {
  const data = spending(10000);
  data.recurring = [schedule];
  data.goals = [goal];
  const items = buildReviewNext(data, date, { unparsedCount: 2 });
  assert.deepEqual(
    items.map((i) => i.kind),
    ["imports", "recurring", "budget", "goal"],
  );
  assert.deepEqual(
    items.map((i) => i.priority),
    [10, 20, 30, 60],
  );
  assert.deepEqual(
    items.map((i) => i.target),
    ["Inbox", "Recurring", "Budgets", "Goals"],
  );
  assert.deepEqual(buildReviewNext(data, date, { unparsedCount: 2 }), items);
});

test("overdue recurring occurrences disappear on confirmation and paused schedules stay out", () => {
  const data = ledger({ recurring: [schedule] });
  const [item] = buildReviewNext(data, date);
  assert.equal(item.id, "recurring:rent:2026-06-01");
  assert.equal(item.detail, "Overdue since 1 Jun");
  data.recurring_occurrences = [
    {
      id: "paid",
      recurring_id: "rent",
      occurrence_date: "2026-06-01",
      transaction_id: "tx",
    },
  ];
  assert.deepEqual(buildReviewNext(data, date), []);
  data.recurring = [{ ...schedule, status: "paused" }];
  assert.deepEqual(buildReviewNext(data, date), []);
});

test("unconfirmed due today and next seven days are actionable, distant dates are excluded", () => {
  for (const start_date of [date, "2026-06-22"]) {
    const [item] = buildReviewNext(
      ledger({ recurring: [{ ...schedule, start_date }] }),
      date,
    );
    assert.equal(item.priority, 40);
    assert.match(item.detail, /Unconfirmed/);
  }
  assert.deepEqual(
    buildReviewNext(
      ledger({ recurring: [{ ...schedule, start_date: "2026-06-23" }] }),
      date,
    ),
    [],
  );
});

test("one oldest unresolved occurrence per schedule keeps the list compact", () => {
  const items = buildReviewNext(
    ledger({ recurring: [{ ...schedule, start_date: "2026-01-01" }] }),
    date,
  );
  assert.equal(items.length, 1);
  assert.equal(items[0].id, "recurring:rent:2026-01-01");
});

test("budget thresholds include exactly 80% and 100%, and use only the current month", () => {
  assert.deepEqual(buildReviewNext(spending(7999), date), []);
  for (const amount of [8000, 9999])
    assert.equal(buildReviewNext(spending(amount), date)[0].priority, 50);
  for (const amount of [10000, 12000])
    assert.equal(buildReviewNext(spending(amount), date)[0].priority, 30);
  assert.equal(
    buildReviewNext(spending(10000), date)[0].id,
    "budget:bills:2026-06",
  );
  assert.deepEqual(buildReviewNext(spending(12000, "2026-05-15"), date), []);
  const zero = spending(1);
  zero.budgets![0] = { ...zero.budgets![0], amount: 0 };
  assert.equal(
    buildReviewNext(zero, date)[0].detail,
    "Spending against a zero budget",
  );
});

test("only active behind-pace goals appear, and funding or pace improvements resolve them", () => {
  assert.equal(
    buildReviewNext(ledger({ goals: [goal] }), date)[0].kind,
    "goal",
  );
  for (const patch of [
    { status: "paused" },
    { status: "completed" },
    { target_date: null },
    { current_amount: 100000 },
  ] as Partial<SavingsGoal>[]) {
    assert.deepEqual(
      buildReviewNext(ledger({ goals: [{ ...goal, ...patch }] }), date),
      [],
    );
  }
  assert.deepEqual(
    buildReviewNext(
      ledger({
        goals: [{ ...goal, current_amount: 90000 }],
        goal_contributions: [
          {
            id: "saved",
            goal_id: "trip",
            amount: 90000,
            date: "2026-06-01",
            transaction_id: null,
            notes: "",
          },
        ],
      }),
      date,
    ),
    [],
  );
});

test("one review item counts new bank messages, unread messages and foreign amounts once", () => {
  const data = ledger({
    captured_alerts: [
      {
        id: "alert",
        source: "sms_native",
        subject: "Demo",
        raw_text: "",
        parsed_type: "expense",
        parsed_amount: 100,
        parsed_date: date,
        parsed_payee: "Demo",
        parsed_notes: "",
        account_hint: "",
        status: "pending",
        created_at_iso: date,
        confidence: 0.4,
      },
    ],
  });
  const [item] = buildReviewNext(data, date, { unparsedCount: 2, foreignCount: 1 });
  assert.equal(item.title, "4 to review");
  assert.equal(item.actionLabel, "Review");
  assert.equal(item.detail, "1 new from bank messages · 2 messages we couldn't read · 1 foreign amount to confirm");
  data.captured_alerts![0].status = "imported";
  assert.deepEqual(buildReviewNext(data, date), []);
});

test("dismissal filtering happens before the five-item limit and ties are stable", () => {
  const goals = Array.from({ length: 8 }, (_, i) => ({
    ...goal,
    id: `goal-${i}`,
  }));
  const data = ledger({ goals });
  const original = structuredClone(data);
  const items = buildReviewNext(data, date);
  assert.equal(items.length, 5);
  assert.deepEqual(
    buildReviewNext(ledger({ goals: goals.toReversed() }), date),
    items,
  );
  const next = buildReviewNext(data, date, { dismissedIds: [items[0].id] });
  assert.equal(next.length, 5);
  assert.equal(next[0].id, "goal:goal-1");
  assert.equal(next[4].id, "goal:goal-5");
  assert.deepEqual(
    filterReviewNextItems(
      items,
      items.map((i) => i.id),
    ),
    [],
  );
  assert.deepEqual(data, original);
});
