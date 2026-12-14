import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createBackup } from "../src/backup.ts";
import { budgetReport, ownedBudgetPartRouter } from "../src/budgets.ts";
import { balance, type Account, type Budget, type Category, type HouseholdExpense, type Ledger, type Transaction } from "../src/domain.ts";
import {
  accountPeriodBreakdown,
  applyPersonalSpendingExclusion,
  buildAttributionPreview,
  buildCategoryPickerGroups,
  findOwnedCategory,
  householdExpenseToVirtualTransaction,
  mergeDisplayCategories,
  openHouseholdExpensesInRange,
  splitHouseholdAccounts,
  splitHouseholdCategories,
  virtualHouseholdExpenseAccount,
  type OwnedHouseholdData,
} from "../src/householdWorkspaces.ts";
import { reportingTotals } from "../src/multiCurrency.ts";
import { scopeLedger } from "../src/scope.ts";

const HOME_1 = "home-1";
const HOME_2 = "home-2";
const USER_A = "user-a";
const USER_B = "user-b";

const personalCard: Account = {
  id: "card-a",
  name: "Everyday Card",
  type: "credit_card",
  opening_balance: 0,
  opening_date: "2026-01-01",
  color: "#1d5b48",
  currency: "AED",
  user_id: USER_A,
  share_name_with_household: false,
};

const sharedInPersonalAcc: Account = {
  id: "shared-in-acc",
  name: "Member Shared Wallet",
  type: "current",
  opening_balance: 50_000,
  opening_date: "2026-01-01",
  color: "#619a92",
  currency: "AED",
  user_id: USER_A,
  household_id: HOME_1,
  household_owned: false,
};

const ownedHomeAcc: Account = {
  id: "owned-home-acc",
  name: "Home Joint Account",
  type: "current",
  opening_balance: 100_000,
  opening_date: "2026-01-01",
  color: "#54245F",
  currency: "AED",
  user_id: USER_A,
  household_id: HOME_1,
  household_owned: true,
};

const personalGroceries: Category = {
  id: "cat-personal-groceries",
  name: "Groceries",
  description: "",
  color: "#1d5b48",
  user_id: USER_A,
};

const sharedInDining: Category = {
  id: "cat-shared-dining",
  name: "Dining",
  description: "",
  color: "#b08448",
  user_id: USER_A,
  household_id: HOME_1,
  household_owned: false,
};

const ownedHomeGroceries: Category = {
  id: "cat-owned-groceries",
  name: "Groceries",
  description: "",
  color: "#54245F",
  household_id: HOME_1,
  household_owned: true,
};

const ownedHomeUtilities: Category = {
  id: "cat-owned-utilities",
  name: "Utilities",
  description: "",
  color: "#696198",
  household_id: HOME_1,
  household_owned: true,
};

const households = [
  { id: HOME_1, name: "Home" },
  { id: HOME_2, name: "Second Home" },
];

const ownedByHome: Record<string, OwnedHouseholdData> = {
  [HOME_1]: {
    enabled: true,
    can_write: true,
    can_assign_expenses: true,
    can_attribute_personal_expenses: true,
    categories: [ownedHomeGroceries, ownedHomeUtilities],
  },
  [HOME_2]: {
    enabled: false,
    can_write: false,
    can_assign_expenses: false,
    can_attribute_personal_expenses: false,
    categories: [],
  },
};

describe("householdWorkspaces", () => {
  it("separates owned vs shared-from-personal accounts and categories without mutating records", () => {
    const accSplit = splitHouseholdAccounts(
      [personalCard, sharedInPersonalAcc, ownedHomeAcc],
      HOME_1,
    );
    assert.deepEqual(
      accSplit.owned.map((a) => a.id),
      [ownedHomeAcc.id],
    );
    assert.deepEqual(
      accSplit.sharedIn.map((a) => a.id),
      [sharedInPersonalAcc.id],
    );

    const catSplit = splitHouseholdCategories(
      ownedByHome[HOME_1].categories,
      [personalGroceries, sharedInDining],
      HOME_1,
    );
    assert.deepEqual(
      catSplit.owned.map((c) => c.id),
      [ownedHomeGroceries.id, ownedHomeUtilities.id],
    );
    assert.deepEqual(
      catSplit.sharedIn.map((c) => c.id),
      [sharedInDining.id],
    );
    // Same-name "Groceries" exists distinctly across Personal and Home.
    assert.equal(personalGroceries.name, ownedHomeGroceries.name);
    assert.notEqual(personalGroceries.id, ownedHomeGroceries.id);
  });

  it("groups category picker by workspace and excludes pilot-off households and viewer-only households", () => {
    const groups = buildCategoryPickerGroups({
      account: personalCard,
      kind: "expense",
      hasSplits: false,
      userId: USER_A,
      legacyCategories: [personalGroceries, sharedInDining],
      households,
      ownedByHome,
    });
    assert.equal(groups.length, 3);
    assert.equal(groups[0].id, "personal");
    assert.equal(groups[1].id, `owned:${HOME_1}`);
    assert.equal(groups[1].categories.length, 2);
    assert.equal(groups[2].id, "shared-in");
    // Second Home (pilot off) does not appear.
    assert.equal(
      groups.some((g) => g.householdId === HOME_2),
      false,
    );

    // Split transactions cannot pick household-owned categories.
    const splitGroups = buildCategoryPickerGroups({
      account: personalCard,
      kind: "expense",
      hasSplits: true,
      userId: USER_A,
      legacyCategories: [personalGroceries, sharedInDining],
      households,
      ownedByHome,
    });
    assert.equal(
      splitGroups.some((g) => g.owned),
      false,
    );

    // Viewer cannot attribute personal expenses to Home.
    const viewerGroups = buildCategoryPickerGroups({
      account: { ...personalCard, user_id: USER_B },
      kind: "expense",
      hasSplits: false,
      userId: USER_B,
      legacyCategories: [personalGroceries],
      households,
      ownedByHome: {
        [HOME_1]: {
          enabled: true,
          can_write: false,
          can_assign_expenses: false,
          can_attribute_personal_expenses: false,
          categories: [ownedHomeGroceries],
        },
      },
    });
    assert.equal(
      viewerGroups.some((g) => g.owned),
      false,
    );
  });

  it("builds a pre-save attribution preview respecting card-name privacy", () => {
    const hiddenCardPreview = buildAttributionPreview(
      ownedHomeGroceries,
      personalCard,
      households,
    );
    assert.ok(hiddenCardPreview);
    assert.equal(hiddenCardPreview.householdName, "Home");
    assert.equal(hiddenCardPreview.categoryName, "Groceries");
    assert.equal(hiddenCardPreview.showsCardName, false);

    const namedCardPreview = buildAttributionPreview(
      ownedHomeGroceries,
      { ...personalCard, share_name_with_household: true },
      households,
    );
    assert.ok(namedCardPreview);
    assert.equal(namedCardPreview.showsCardName, true);

    // Personal category or household-owned account returns null preview.
    assert.equal(
      buildAttributionPreview(personalGroceries, personalCard, households),
      null,
    );
    assert.equal(
      buildAttributionPreview(ownedHomeGroceries, ownedHomeAcc, households),
      null,
    );
  });

  it("avoids double-counting across Me, Home, and Everything while keeping card balance intact", () => {
    const personalCoffee: Transaction = {
      id: "tx-coffee",
      type: "expense",
      amount: 3_000, // AED 30
      account_id: personalCard.id,
      to_account_id: null,
      category_id: personalGroceries.id,
      date: "2026-06-05",
      payee: "Local Cafe",
      notes: "private note",
    };
    const attributedGroceries: Transaction = {
      id: "tx-home-groceries",
      type: "expense",
      amount: 12_000, // AED 120
      account_id: personalCard.id,
      to_account_id: null,
      category_id: ownedHomeGroceries.id,
      date: "2026-06-06",
      payee: "Market",
      notes: "private receipt note",
      share_household_id: HOME_1,
      share_amount: 12_000,
    };
    const partiallyAttributed: Transaction = {
      id: "tx-partial",
      type: "expense",
      amount: 10_000, // AED 100 total: AED 60 Home, AED 40 Me
      account_id: personalCard.id,
      to_account_id: null,
      category_id: ownedHomeUtilities.id,
      date: "2026-06-07",
      payee: "Hardware Store",
      notes: "",
      share_household_id: HOME_1,
      share_amount: 6_000,
    };
    const homeJointExpense: Transaction = {
      id: "tx-joint",
      type: "expense",
      amount: 5_000, // AED 50 paid from Home Joint Account
      account_id: ownedHomeAcc.id,
      to_account_id: null,
      category_id: ownedHomeGroceries.id,
      date: "2026-06-08",
      payee: "Bakery",
      notes: "",
    };

    const ledger: Ledger = {
      accounts: [personalCard, ownedHomeAcc],
      categories: [personalGroceries],
      transactions: [
        personalCoffee,
        attributedGroceries,
        partiallyAttributed,
        homeJointExpense,
      ],
      budgets: [],
    };

    const sharedExpenses: HouseholdExpense[] = [
      {
        id: "hx-1",
        household_id: HOME_1,
        transaction_id: attributedGroceries.id,
        paid_by: USER_A,
        paid_from_account_id: null,
        paid_from_label: "",
        date: attributedGroceries.date,
        payee: attributedGroceries.payee,
        amount: 12_000,
        currency: "AED",
        category_id: ownedHomeGroceries.id,
        status: "open",
      },
      {
        id: "hx-2",
        household_id: HOME_1,
        transaction_id: partiallyAttributed.id,
        paid_by: USER_A,
        paid_from_account_id: null,
        paid_from_label: "",
        date: partiallyAttributed.date,
        payee: partiallyAttributed.payee,
        amount: 6_000,
        currency: "AED",
        category_id: ownedHomeUtilities.id,
        status: "open",
      },
      // Voided row must never count.
      {
        id: "hx-void",
        household_id: HOME_1,
        transaction_id: "tx-old",
        paid_by: USER_A,
        paid_from_account_id: null,
        paid_from_label: "",
        date: "2026-06-09",
        payee: "Removed",
        amount: 9_900,
        currency: "AED",
        category_id: ownedHomeGroceries.id,
        status: "void",
      },
    ];

    // 1. Personal card balance reflects ALL charges on the card (30 + 120 + 100 = -250).
    assert.equal(balance(personalCard, ledger.transactions), -25_000);

    // 2. Personal card period breakdown: Personal = 30 + 40 = 70; Household = 120 + 60 = 180; Total = 250.
    const breakdown = accountPeriodBreakdown(personalCard, ledger.transactions, {
      from: "2026-06-01",
      to: "2026-07-01",
    });
    assert.equal(breakdown.personal, 7_000);
    assert.equal(breakdown.household, 18_000);
    assert.equal(breakdown.total, 25_000);

    // 3. Me workspace excludes household portions: 30 + 40 = 70.
    const meLedger = scopeLedger(ledger, "me", USER_A);
    const meTxs = applyPersonalSpendingExclusion(
      meLedger.transactions,
      new Set([ownedHomeGroceries.id, ownedHomeUtilities.id]),
    );
    const meSummary = reportingTotals(meTxs, ledger.accounts, "AED");
    assert.equal(meSummary.expense, 7_000);

    // 4. Home workspace counts joint account (50) + projected personal-card expenses (120 + 60) = 230, ONCE.
    const homeLedger = scopeLedger(ledger, HOME_1, USER_A);
    const homeProjected = openHouseholdExpensesInRange(sharedExpenses, HOME_1, {
      from: "2026-06-01",
      to: "2026-07-01",
    });
    const homeTxs = [
      ...homeLedger.transactions,
      ...homeProjected.map(householdExpenseToVirtualTransaction),
    ];
    const homeAccs = [
      ...ledger.accounts,
      virtualHouseholdExpenseAccount("AED"),
    ];
    const homeSummary = reportingTotals(homeTxs, homeAccs, "AED");
    assert.equal(homeSummary.expense, 23_000);

    // 5. Everything counts every transaction ONCE: 30 + 120 + 100 + 50 = 300 (= Me 70 + Home 230!).
    const allSummary = reportingTotals(
      ledger.transactions,
      ledger.accounts,
      "AED",
    );
    assert.equal(allSummary.expense, 30_000);
    assert.equal(meSummary.expense + homeSummary.expense, allSummary.expense);

    // 6. Home household-owned budget for Groceries counts Joint (50) + Personal-card attributed (120) = 170 once!
    const homeGroceriesBudget: Budget = {
      id: "b-home-groceries",
      category_id: ownedHomeGroceries.id,
      amount: 50_000,
      start_month: "2026-06",
      end_month: null,
      household_id: HOME_1,
      household_owned: true,
    };
    const router = ownedBudgetPartRouter(
      homeAccs,
      [ownedHomeGroceries, ownedHomeUtilities],
      new Set([HOME_1]),
    );
    const progress = budgetReport(
      {
        accounts: homeAccs,
        categories: [ownedHomeGroceries, ownedHomeUtilities],
        transactions: homeTxs,
        budgets: [homeGroceriesBudget],
      },
      "2026-06",
      "2026-06",
      {
        reportingCurrency: "AED",
        includePart: (tx, catId) => router(tx, catId) === HOME_1,
      },
    );
    assert.equal(progress.rows.length, 1);
    assert.equal(progress.rows[0].actual, 17_000);
    assert.equal(progress.unbudgeted, 6_000); // Utilities AED 60
  });

  it("refuses portable JSON backup when a personal-card transaction links to a household-owned category", () => {
    const ledgerWithOwnedLink: Ledger = {
      accounts: [personalCard],
      categories: [personalGroceries],
      transactions: [
        {
          id: "tx-owned-link",
          type: "expense",
          amount: 5_000,
          account_id: personalCard.id,
          to_account_id: null,
          category_id: ownedHomeGroceries.id, // missing from legacy ledger.categories
          date: "2026-06-10",
          payee: "Market",
          notes: "",
          share_household_id: HOME_1,
          share_amount: 5_000,
        },
      ],
      budgets: [],
    };
    assert.throws(
      () => createBackup(ledgerWithOwnedLink, []),
      /ownership-aware backups/i,
    );
  });

  it("merges display categories and finds owned categories across households", () => {
    const merged = mergeDisplayCategories([personalGroceries], ownedByHome);
    assert.equal(merged.length, 3);
    assert.equal(
      findOwnedCategory(ownedHomeGroceries.id, ownedByHome)?.name,
      "Groceries",
    );
    assert.equal(
      findOwnedCategory(personalGroceries.id, ownedByHome),
      undefined,
    );
  });
});
