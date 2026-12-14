import assert from "node:assert/strict";
import test from "node:test";
import {
  emptyLedger,
  type Ledger,
  type RecurringSchedule,
  type SavingsGoal,
} from "../src/domain.ts";
import { buildGoalFundingPlans, validateSavingsGoal } from "../src/goals.ts";

const TODAY = "2026-06-15";
const forecast = (income: number, expense: number) => ({
  reportingCurrency: "AED",
  monthlyCommitment: {
    fixedExpense: expense,
    variableExpense: 0,
    totalExpense: expense,
    totalIncome: income,
    annualizedExpense: expense * 12,
  },
});

function schedule(overrides: Partial<RecurringSchedule> = {}): RecurringSchedule {
  return {
    id: "s-save",
    name: "To savings",
    type: "transfer",
    amount: 100_000,
    amount_type: "fixed",
    account_id: "cur",
    to_account_id: "sav",
    category_id: null,
    frequency: "monthly",
    start_date: "2026-01-10",
    end_date: null,
    status: "active",
    notes: "",
    ...overrides,
  };
}

function goal(overrides: Partial<SavingsGoal> = {}): SavingsGoal {
  return {
    id: "g1",
    name: "Emergency",
    target_amount: 1_000_000,
    current_amount: 400_000,
    target_date: "2026-12-15", // 183 days: 7 months, so 600,000 / 7 = 85,715/mo
    account_id: null,
    recurring_schedule_id: "s-save",
    color: "#1d5b48",
    kind: "savings",
    status: "active",
    notes: "",
    ...overrides,
  };
}

function ledger(over: Partial<Ledger>): Ledger {
  return {
    ...emptyLedger,
    accounts: [
      { id: "cur", name: "Current", type: "current", opening_balance: 0 },
      { id: "sav", name: "Savings", type: "savings", opening_balance: 0 },
    ] as Ledger["accounts"],
    ...over,
  };
}

test("covered plan: transfer and surplus both cover the monthly need; next date skips confirmed occurrences", () => {
  const l = ledger({
    goals: [goal()],
    recurring: [schedule()],
    recurring_occurrences: [
      { id: "o1", recurring_id: "s-save", occurrence_date: "2026-06-10", transaction_id: "t" },
    ],
  });
  const plan = buildGoalFundingPlans(l, forecast(500_000, 300_000), TODAY).get("g1")!;
  assert.equal(plan.status, "active");
  assert.equal(plan.plannedMonthly, 100_000);
  assert.equal(plan.monthlyNeeded, 85_715);
  assert.equal(plan.availableSurplus, 200_000);
  assert.equal(plan.scheduleCoversNeed, true);
  assert.equal(plan.surplusCoversNeed, true);
  assert.equal(plan.nextDate, "2026-07-10");
  assert.equal(plan.suggestedAmount, 100_000);
});

test("planning never changes saved amounts", () => {
  const g = goal();
  const l = ledger({ goals: [g], recurring: [schedule()] });
  buildGoalFundingPlans(l, forecast(500_000, 300_000), TODAY);
  assert.equal(g.current_amount, 400_000);
  assert.equal(l.goal_contributions?.length ?? 0, 0);
});

test("short plan: small transfer and other transfers/goals eat the surplus", () => {
  const l = ledger({
    goals: [
      goal({ id: "g1" }),
      goal({ id: "g2", recurring_schedule_id: "s-other-goal", target_date: null }),
    ],
    recurring: [
      schedule({ amount: 50_000 }),
      schedule({ id: "s-other-goal", amount: 60_000 }),
      schedule({ id: "s-loan", amount: 70_000, to_account_id: "loan" }),
    ],
  });
  const plan = buildGoalFundingPlans(l, forecast(500_000, 300_000), TODAY).get("g1")!;
  // 500,000 - 300,000 - 70,000 loan transfer - 60,000 other goal = 70,000
  assert.equal(plan.availableSurplus, 70_000);
  assert.equal(plan.scheduleCoversNeed, false);
  assert.equal(plan.surplusCoversNeed, false);
  // Suggest the per-occurrence amount the goal needs, not just the transfer amount.
  assert.equal(plan.suggestedAmount, 85_715);

  const flexible = buildGoalFundingPlans(l, forecast(500_000, 300_000), TODAY).get("g2")!;
  assert.equal(flexible.monthlyNeeded, null);
  assert.equal(flexible.scheduleCoversNeed, true);
});

test("weekly transfers convert to monthly; suggestion is capped at what remains", () => {
  const l = ledger({
    goals: [goal({ current_amount: 990_000 })],
    recurring: [schedule({ frequency: "weekly", amount: 12_000 })],
  });
  const plan = buildGoalFundingPlans(l, forecast(0, 0), TODAY).get("g1")!;
  assert.equal(plan.plannedMonthly, 52_000);
  assert.equal(plan.suggestedAmount, 10_000);
});

test("paused, ended and deleted schedules are reported, not counted", () => {
  const paused = buildGoalFundingPlans(
    ledger({ goals: [goal()], recurring: [schedule({ status: "paused" })] }),
    forecast(500_000, 0),
    TODAY,
  ).get("g1")!;
  assert.equal(paused.status, "inactive");
  assert.equal(paused.plannedMonthly, 0);
  assert.equal(paused.nextDate, null);

  const ended = buildGoalFundingPlans(
    ledger({ goals: [goal()], recurring: [schedule({ end_date: "2026-05-01" })] }),
    forecast(500_000, 0),
    TODAY,
  ).get("g1")!;
  assert.equal(ended.status, "inactive");

  const missing = buildGoalFundingPlans(
    ledger({ goals: [goal()], recurring: [] }),
    forecast(500_000, 0),
    TODAY,
  ).get("g1")!;
  assert.equal(missing.status, "missing");
  assert.equal(missing.schedule, null);
});

test("only active goals with a link get a plan", () => {
  const plans = buildGoalFundingPlans(
    ledger({
      goals: [goal({ status: "paused" }), goal({ id: "g3", recurring_schedule_id: null })],
      recurring: [schedule()],
    }),
    forecast(500_000, 0),
    TODAY,
  );
  assert.equal(plans.size, 0);
});

test("validateSavingsGoal only accepts an existing recurring transfer", () => {
  const l = ledger({ recurring: [schedule(), schedule({ id: "s-rent", type: "expense", to_account_id: null })] });
  assert.doesNotThrow(() => validateSavingsGoal(goal(), l));
  assert.throws(() => validateSavingsGoal(goal({ recurring_schedule_id: "s-rent" }), l), /recurring transfer/);
  assert.throws(() => validateSavingsGoal(goal({ recurring_schedule_id: "nope" }), l), /recurring transfer/);
  assert.doesNotThrow(() => validateSavingsGoal(goal({ recurring_schedule_id: null }), l));
});
