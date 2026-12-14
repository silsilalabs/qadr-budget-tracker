// The demo's made-up household: "Our flat", shared by you and a partner.
//
// The demo has no server, so everything the Household pages and the
// Me / Home / Everything switch read lives here: the household and its
// members, shared expenses with their parts, settle-ups and the activity
// feed. Its accounts, categories and budgets go into the demo ledger
// (demoHouseholdLedger). All names and emails are invented.

import type { ExpenseSharesInput } from "./backendTypes.ts";
import type {
  Account,
  Budget,
  Category,
  Household,
  HouseholdActivity,
  HouseholdExpense,
  HouseholdExpenseShare,
  HouseholdMember,
  HouseholdSettlement,
  RecurringOccurrenceRecord,
  RecurringSchedule,
  Transaction,
} from "./domain.ts";

export const DEMO_USER_ID = "demo-user";
export const DEMO_USER_EMAIL = "demo@qadr.local";
export const DEMO_HOUSEHOLD_ID = "demo-home";
export const DEMO_HOUSEHOLD_NAME = "Our flat";
export const DEMO_PARTNER_ID = "demo-partner";
export const DEMO_PARTNER_EMAIL = "sam@example.com";
export const DEMO_JOINT_ACCOUNT_ID = "demo-joint";

/** Categories the sample household owns (not any one member's). */
export const DEMO_HOME_CATEGORY = {
  rent: "demo-home-rent",
  utilities: "demo-home-utilities",
  groceries: "demo-home-groceries",
  supplies: "demo-home-supplies",
  contributions: "demo-home-contributions",
} as const;

export interface DemoHouseholdStore {
  households: Household[];
  members: HouseholdMember[];
  /** Shared expenses and settle-ups of the demo's households. */
  shared?: { expenses: HouseholdExpense[]; settlements: HouseholdSettlement[] };
}

export function createDemoHouseholdState(): DemoHouseholdStore {
  return { households: [], members: [] };
}

/**
 * The one demo household store. The Household pages change it; the rest of
 * the app (the scope switch, stats) follows it through subscribeDemoHousehold.
 */
export const demoHouseholdStore: DemoHouseholdStore = createDemoHouseholdState();
let demoVersion = 0;
const listeners = new Set<() => void>();

/** Call after changing demoHouseholdStore so everything showing it updates. */
export function notifyDemoHousehold() {
  demoVersion++;
  for (const listener of listeners) listener();
}

export function subscribeDemoHousehold(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Changes whenever the store does (for useSyncExternalStore). */
export function demoHouseholdVersion(): number {
  return demoVersion;
}

/** Fills the store with the sample household (the demo starts with it). */
export function seedDemoHousehold(today: string) {
  const sample = demoSampleHousehold(DEMO_USER_ID, DEMO_USER_EMAIL, today);
  demoHouseholdStore.households = sample.households;
  demoHouseholdStore.members = sample.members;
  demoHouseholdStore.shared = sample.shared;
  notifyDemoHousehold();
}

/** Empties the store, e.g. when the demo ends. */
export function clearDemoHousehold() {
  demoHouseholdStore.households = [];
  demoHouseholdStore.members = [];
  demoHouseholdStore.shared = undefined;
  notifyDemoHousehold();
}

/** What the rest of the app needs from the store: households for the switch, and shared expenses. */
export function demoHouseholdView(userId: string = DEMO_USER_ID): {
  households: { id: string; name: string }[];
  /** Households you can add accounts to (owner or editor). */
  accountHomes: { id: string; name: string }[];
  expenses: HouseholdExpense[];
} {
  const households = demoHouseholdStore.households.map((h) => ({
    id: h.id,
    name: h.name,
  }));
  const canEdit = (id: string) =>
    demoHouseholdStore.members.some(
      (m) =>
        m.household_id === id &&
        m.user_id === userId &&
        m.status === "active" &&
        (m.role === "owner" || m.role === "editor"),
    );
  return {
    households,
    accountHomes: households.filter((h) => canEdit(h.id)),
    expenses: demoHouseholdStore.shared?.expenses ?? [],
  };
}

/** YYYY-MM-DD, `back` days before `base`. */
const isoDay = (base: string, back: number) => {
  const d = new Date(`${base}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
};

/** A day this month, never later than today. */
const thisMonthDay = (today: string, day: number) =>
  `${today.slice(0, 7)}-${String(Math.min(day, Number(today.slice(8, 10)))).padStart(2, "0")}`;

/** A day of last month. */
const lastMonthDay = (today: string, day: number) => {
  const [y, m] = today.slice(0, 7).split("-").map(Number);
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  return `${prev}-${String(day).padStart(2, "0")}`;
};

/** Even parts for `people`, in minor units; the first ones carry any odd fils. */
export function evenShares(
  amount: number,
  people: readonly string[],
): HouseholdExpenseShare[] {
  if (!people.length) return [];
  const base = Math.floor(amount / people.length);
  let rest = amount - base * people.length;
  return people.map((user_id) => {
    const extra = rest > 0 ? 1 : 0;
    rest -= extra;
    return { user_id, amount: base + extra };
  });
}

/** The demo's version of choosing who shares an expense (the server does this when signed in). */
export function demoExpenseShares(
  expense: HouseholdExpense,
  shares: ExpenseSharesInput | null,
  memberIds: readonly string[],
): HouseholdExpenseShare[] {
  if (!shares) return evenShares(expense.amount, memberIds);
  if ("people" in shares) return evenShares(expense.amount, shares.people);
  return Object.entries(shares.amounts)
    .filter(([, amount]) => amount > 0)
    .map(([user_id, amount]) => ({ user_id, amount }));
}

/**
 * The sample household: you (owner) and Sam (editor) splitting costs evenly,
 * a pending invite, shared expenses over this month and last, and settle-ups.
 * Last month is settled; this month you owe Sam a little, so Settle up shows.
 */
export function demoSampleHousehold(
  userId: string,
  userEmail: string,
  today: string,
): Required<DemoHouseholdStore> {
  const hid = DEMO_HOUSEHOLD_ID;
  const both = [userId, DEMO_PARTNER_ID];
  const household: Household = {
    id: hid,
    name: DEMO_HOUSEHOLD_NAME,
    owner_id: userId,
    currency: "AED",
    settle_mode: "split",
  };
  const members: HouseholdMember[] = [
    {
      id: "demo-member-you",
      household_id: hid,
      user_id: userId,
      role: "owner",
      status: "active",
      member_email: userEmail,
      joined_at: `${isoDay(today, 90)}T09:00:00Z`,
    },
    {
      id: "demo-member-partner",
      household_id: hid,
      user_id: DEMO_PARTNER_ID,
      role: "editor",
      status: "active",
      member_email: DEMO_PARTNER_EMAIL,
      invited_by: userId,
      joined_at: `${isoDay(today, 88)}T18:30:00Z`,
    },
    {
      id: "demo-member-invite",
      household_id: hid,
      user_id: null,
      role: "viewer",
      status: "pending",
      invite_code: "FLATMATE",
      invite_email: "nadia@example.com",
      invited_by: userId,
      invite_expires_at: `${isoDay(today, -5)}T12:00:00Z`,
    },
  ];
  const expense = (
    id: string,
    paidBy: string,
    date: string,
    payee: string,
    amount: number,
    categoryId: string | null,
    label: string | null,
    note = "",
    shares: HouseholdExpenseShare[] = evenShares(amount, both),
  ): HouseholdExpense => ({
    id,
    household_id: hid,
    paid_by: paidBy,
    transaction_id: null,
    date,
    payee,
    amount,
    currency: "AED",
    category_id: categoryId,
    note,
    paid_from_account_id: null,
    paid_from_label: label,
    status: "open",
    shares,
  });
  const c = DEMO_HOME_CATEGORY;
  const expenses: HouseholdExpense[] = [
    // This month: you paid AED 891.50, Sam AED 1,667.00, and Sam's desk lamp
    // and shelf are mostly Sam's. With one settle-up, you owe Sam AED 126.50.
    expense("demo-shared-1", userId, thisMonthDay(today, 2), "Weekly groceries", 38450, c.groceries, "Everyday credit card"),
    expense("demo-shared-2", DEMO_PARTNER_ID, thisMonthDay(today, 3), "Electricity and water", 46200, c.utilities, null),
    expense("demo-shared-3", userId, thisMonthDay(today, 6), "Home internet", 37900, c.utilities, "Everyday account"),
    expense(
      "demo-shared-4",
      DEMO_PARTNER_ID,
      thisMonthDay(today, 8),
      "IKEA",
      64500,
      c.supplies,
      null,
      "Shelf for the hall, plus Sam's desk lamp",
      [
        { user_id: userId, amount: 16125 },
        { user_id: DEMO_PARTNER_ID, amount: 48375 },
      ],
    ),
    expense("demo-shared-5", DEMO_PARTNER_ID, thisMonthDay(today, 10), "Friday takeaway", 26000, c.groceries, null),
    expense("demo-shared-6", userId, thisMonthDay(today, 12), "Grocery top-up", 12800, c.groceries, "Everyday credit card"),
    expense("demo-shared-7", DEMO_PARTNER_ID, thisMonthDay(today, 14), "Cleaning service", 30000, c.supplies, null),
    // Last month: you paid AED 798.00, Sam AED 410.00; Sam paid you back AED 194.00.
    expense("demo-shared-8", DEMO_PARTNER_ID, lastMonthDay(today, 6), "Weekly groceries", 41000, c.groceries, null),
    expense("demo-shared-9", userId, lastMonthDay(today, 9), "Electricity and water", 44800, c.utilities, "Everyday account"),
    expense("demo-shared-10", userId, lastMonthDay(today, 17), "Plumber", 35000, c.supplies, "Everyday account", "Kitchen tap"),
  ];
  const settlements: HouseholdSettlement[] = [
    {
      id: "demo-settle-1",
      household_id: hid,
      created_by: DEMO_PARTNER_ID,
      from_user: DEMO_PARTNER_ID,
      to_user: userId,
      for_account_id: null,
      amount: 19400,
      currency: "AED",
      date: lastMonthDay(today, 27),
      transaction_id: null,
      note: "Last month's split",
    },
    {
      id: "demo-settle-2",
      household_id: hid,
      created_by: userId,
      from_user: userId,
      to_user: DEMO_PARTNER_ID,
      for_account_id: null,
      amount: 10000,
      currency: "AED",
      date: thisMonthDay(today, 9),
      transaction_id: null,
      note: "Towards IKEA",
    },
  ];
  return {
    households: [household],
    members,
    shared: { expenses, settlements },
  };
}

/**
 * The demo's activity feed, worked out from the store the way the server
 * logs it: joins, shared expenses and settle-ups, newest first.
 */
export function demoHouseholdActivity(
  householdId: string,
  store: DemoHouseholdStore = demoHouseholdStore,
): HouseholdActivity[] {
  const items: HouseholdActivity[] = [];
  for (const m of store.members) {
    if (m.household_id !== householdId || m.status !== "active" || !m.joined_at) continue;
    if (m.invited_by == null) continue; // whoever made it didn't "join"
    items.push({
      id: `demo-activity-join-${m.id}`,
      household_id: householdId,
      actor_id: m.user_id,
      kind: "member_joined",
      subject_id: m.user_id,
      details: { user_id: m.user_id, role: m.role },
      created: m.joined_at,
    });
  }
  for (const e of store.shared?.expenses ?? []) {
    if (e.household_id !== householdId || e.status !== "open") continue;
    items.push({
      id: `demo-activity-${e.id}`,
      household_id: householdId,
      actor_id: e.paid_by,
      kind: "expense_shared",
      subject_id: e.id,
      details: { payee: e.payee, amount: e.amount, currency: e.currency, date: e.date },
      created: `${e.date}T19:00:00Z`,
    });
  }
  for (const s of store.shared?.settlements ?? []) {
    if (s.household_id !== householdId) continue;
    items.push({
      id: `demo-activity-${s.id}`,
      household_id: householdId,
      actor_id: s.created_by,
      kind: "settled",
      subject_id: s.id,
      details: {
        from_user: s.from_user,
        to_user: s.to_user,
        amount: s.amount,
        currency: s.currency,
      },
      created: `${s.date}T20:00:00Z`,
    });
  }
  return items
    .sort((a, b) => b.created.localeCompare(a.created) || b.id.localeCompare(a.id))
    .slice(0, 30);
}

/**
 * The sample household's side of the demo ledger: a joint account the
 * household owns, its own categories and budgets, and the account's
 * transactions this month and last.
 */
export function demoHouseholdLedger(today: string): {
  accounts: Account[];
  categories: Category[];
  budgets: Budget[];
  transactions: Transaction[];
} {
  const hid = DEMO_HOUSEHOLD_ID;
  const c = DEMO_HOME_CATEGORY;
  const lastMonth = lastMonthDay(today, 1).slice(0, 7);
  const category = (id: string, name: string, description: string, color: string, emoji: string): Category => ({
    id,
    name,
    description,
    color,
    emoji,
    household_id: hid,
    household_owned: true,
  });
  const budget = (id: string, categoryId: string, amount: number): Budget => ({
    id,
    category_id: categoryId,
    amount,
    start_month: lastMonth,
    end_month: null,
    household_id: hid,
    household_owned: true,
  });
  const tx = (
    id: string,
    type: "income" | "expense",
    date: string,
    payee: string,
    amount: number,
    categoryId: string | null,
    notes = "",
  ): Transaction => ({
    id,
    type,
    amount,
    account_id: DEMO_JOINT_ACCOUNT_ID,
    to_account_id: null,
    category_id: categoryId,
    date,
    payee,
    notes,
  });
  return {
    accounts: [
      {
        id: DEMO_JOINT_ACCOUNT_ID,
        name: "Joint household account",
        type: "current",
        currency: "AED",
        opening_balance: 400000,
        opening_date: isoDay(today, 75),
        color: "#3f7d6e",
        household_id: hid,
        household_owned: true,
      },
    ],
    categories: [
      category(c.rent, "Rent", "The flat's rent", "#8a6f9e", "🏠"),
      category(c.utilities, "Utilities", "Electricity, water and internet", "#5f87a6", "💡"),
      category(c.groceries, "Home groceries", "Food and essentials for the flat", "#6c9b77", "🛒"),
      category(c.supplies, "Home supplies", "Furniture, cleaning and repairs", "#b0815a", "🧽"),
      category(c.contributions, "Contributions", "What each of you puts in", "#4f8a8b", "🤝"),
    ],
    budgets: [
      budget("demo-home-budget-rent", c.rent, 550000),
      budget("demo-home-budget-utilities", c.utilities, 120000),
      budget("demo-home-budget-groceries", c.groceries, 160000),
      budget("demo-home-budget-supplies", c.supplies, 80000),
    ],
    transactions: [
      tx("demo-joint-topup-prev", "income", lastMonthDay(today, 1), "Monthly top-up from both of us", 700000, c.contributions),
      tx("demo-joint-rent-prev", "expense", lastMonthDay(today, 3), "Monthly rent", 550000, c.rent),
      tx("demo-joint-groceries-prev", "expense", lastMonthDay(today, 20), "Carrefour", 52300, c.groceries),
      tx("demo-joint-topup", "income", thisMonthDay(today, 1), "Monthly top-up from both of us", 700000, c.contributions),
      tx("demo-joint-rent", "expense", thisMonthDay(today, 3), "Monthly rent", 550000, c.rent),
      tx("demo-joint-cooling", "expense", thisMonthDay(today, 5), "Empower district cooling", 28400, c.utilities),
      tx("demo-joint-groceries", "expense", thisMonthDay(today, 11), "Carrefour", 47650, c.groceries),
    ],
  };
}

/** Puts the sample household's accounts, categories, budgets and transactions into a ledger (once). */
export function withDemoHouseholdLedger<
  L extends {
    accounts: Account[];
    categories: Category[];
    budgets?: Budget[];
    transactions: Transaction[];
  },
>(ledger: L, today: string): L {
  const parts = demoHouseholdLedger(today);
  const missing = <T extends { id: string }>(have: readonly T[], add: T[]) =>
    add.filter((x) => !have.some((h) => h.id === x.id));
  return {
    ...ledger,
    accounts: [...ledger.accounts, ...missing(ledger.accounts, parts.accounts)],
    categories: [...ledger.categories, ...missing(ledger.categories, parts.categories)],
    budgets: [...(ledger.budgets ?? []), ...missing(ledger.budgets ?? [], parts.budgets)],
    transactions: [...ledger.transactions, ...missing(ledger.transactions, parts.transactions)],
  };
}

/**
 * Demo: what your ledger keeps once you leave or delete a household. What
 * the household owned (its accounts and their transactions, categories,
 * budgets) goes; what you shared into it becomes private again.
 */
export function withoutDemoHousehold<
  L extends {
    accounts: Account[];
    categories: Category[];
    budgets?: Budget[];
    transactions: Transaction[];
    recurring?: RecurringSchedule[];
    recurring_occurrences?: RecurringOccurrenceRecord[];
  },
>(ledger: L, householdId: string): L {
  const owned = <T extends { household_id?: string | null; household_owned?: boolean }>(x: T) =>
    x.household_owned === true && x.household_id === householdId;
  const release = <T extends { household_id?: string | null }>(x: T): T =>
    x.household_id === householdId ? { ...x, household_id: null } : x;
  const gone = new Set(ledger.accounts.filter(owned).map((a) => a.id));
  const goneCategories = new Set(ledger.categories.filter(owned).map((c) => c.id));
  const onGone = (x: { account_id: string; to_account_id?: string | null }) =>
    gone.has(x.account_id) || Boolean(x.to_account_id && gone.has(x.to_account_id));
  const keepCategory = <T extends { category_id: string | null }>(x: T): T =>
    x.category_id && goneCategories.has(x.category_id) ? { ...x, category_id: null } : x;
  const transactions = ledger.transactions.filter((t) => !onGone(t)).map(keepCategory);
  const next: L = {
    ...ledger,
    accounts: ledger.accounts.filter((a) => !owned(a)).map(release),
    categories: ledger.categories.filter((c) => !owned(c)).map(release),
    budgets: (ledger.budgets ?? []).filter((b) => !owned(b)).map(release),
    transactions,
  };
  // Recurring schedules on the home's accounts go with them, and so do the
  // links between schedules and the transactions they made.
  if (ledger.recurring || ledger.recurring_occurrences) {
    const recurring = (ledger.recurring ?? []).filter((r) => !onGone(r)).map(keepCategory);
    const schedules = new Set(recurring.map((r) => r.id));
    const kept = new Set(transactions.map((t) => t.id));
    next.recurring = recurring;
    next.recurring_occurrences = (ledger.recurring_occurrences ?? []).filter(
      (o) => schedules.has(o.recurring_id) && kept.has(o.transaction_id),
    );
  }
  return next;
}

/**
 * Demo: the ledger without anything a household owns, for a backup file.
 * Backups can't carry household-owned records yet, so the demo's backup is
 * your own data only.
 */
export function withoutHouseholdOwned<
  L extends {
    accounts: Account[];
    categories: Category[];
    budgets?: Budget[];
    transactions: Transaction[];
    recurring?: RecurringSchedule[];
    recurring_occurrences?: RecurringOccurrenceRecord[];
  },
>(ledger: L): L {
  const homes = new Set(
    [...ledger.accounts, ...ledger.categories, ...(ledger.budgets ?? [])]
      .filter((x) => x.household_owned === true && x.household_id)
      .map((x) => x.household_id as string),
  );
  let out = ledger;
  for (const id of homes) out = withoutDemoHousehold(out, id);
  return out;
}
