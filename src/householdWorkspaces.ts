import { mainCurrency } from "./currency.ts";
import type {
  Account,
  Category,
  HouseholdExpense,
  Transaction,
} from "./domain.ts";
import type { ScopeHousehold } from "./scope.ts";
import { CATEGORY_GROUP_LABELS } from "./categoryOptions.ts";

export interface OwnedHouseholdData {
  enabled: boolean;
  can_write: boolean;
  can_assign_expenses?: boolean;
  can_attribute_personal_expenses?: boolean;
  categories: Category[];
}

export interface AccountPeriodBreakdown {
  personal: number;
  household: number;
  total: number;
  personalCount: number;
  householdCount: number;
  totalCount: number;
  byHousehold: Array<{ householdId: string; amount: number; count: number }>;
}

export interface CategoryPickerGroup {
  id: string;
  label: string;
  householdId: string | null;
  owned: boolean;
  categories: Category[];
}

export interface AttributionPreview {
  householdId: string;
  householdName: string;
  categoryName: string;
  accountName: string;
  showsCardName: boolean;
}

/**
 * Separates a household workspace's accounts into household-owned (default)
 * and existing personal accounts shared into the household (secondary).
 */
export function splitHouseholdAccounts(
  accounts: readonly Account[],
  householdId: string,
): { owned: Account[]; sharedIn: Account[] } {
  const owned: Account[] = [];
  const sharedIn: Account[] = [];
  for (const account of accounts) {
    if (account.household_id !== householdId) continue;
    if (account.household_owned === true) owned.push(account);
    else sharedIn.push(account);
  }
  return { owned, sharedIn };
}

/**
 * Separates a household workspace's categories into household-owned (default)
 * and existing personal categories shared into the household (secondary).
 */
export function splitHouseholdCategories(
  ownedCategories: readonly Category[],
  legacyCategories: readonly Category[],
  householdId: string,
): { owned: Category[]; sharedIn: Category[] } {
  const owned = ownedCategories.filter(
    (category) =>
      category.household_owned === true &&
      category.household_id === householdId,
  );
  const sharedIn = legacyCategories.filter(
    (category) =>
      category.household_owned !== true &&
      category.household_id === householdId,
  );
  return { owned, sharedIn };
}

/** Household-attributed minor units of an expense (0 if not attributed). */
export function householdPortionOfExpense(
  tx: Pick<Transaction, "type" | "amount" | "share_household_id" | "share_amount">,
  householdId?: string,
): number {
  if (tx.type !== "expense" || !tx.share_household_id) return 0;
  if (householdId && tx.share_household_id !== householdId) return 0;
  const raw = tx.share_amount == null ? tx.amount : tx.share_amount;
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return Math.min(tx.amount, Math.trunc(raw));
}

/** Personal minor units of an expense (full amount minus household share). */
export function personalPortionOfExpense(
  tx: Pick<Transaction, "type" | "amount" | "share_household_id" | "share_amount">,
): number {
  if (tx.type !== "expense") return tx.amount;
  return Math.max(0, tx.amount - householdPortionOfExpense(tx));
}

/**
 * Computes Personal / Household / Total expense spending on one account
 * for a selected date period [from, to). Invariant: personal + household === total.
 */
export function accountPeriodBreakdown(
  account: Pick<Account, "id">,
  transactions: readonly Transaction[],
  range?: { from?: string; to?: string },
): AccountPeriodBreakdown {
  let personal = 0;
  let household = 0;
  let personalCount = 0;
  let householdCount = 0;
  let totalCount = 0;
  const byHome = new Map<string, { amount: number; count: number }>();

  for (const tx of transactions) {
    if (tx.account_id !== account.id || tx.type !== "expense") continue;
    if (range?.from && tx.date < range.from) continue;
    if (range?.to && tx.date >= range.to) continue;
    totalCount++;
    const hhPart = householdPortionOfExpense(tx);
    const mePart = Math.max(0, tx.amount - hhPart);
    personal += mePart;
    household += hhPart;
    if (mePart > 0) personalCount++;
    if (hhPart > 0 && tx.share_household_id) {
      householdCount++;
      const prev = byHome.get(tx.share_household_id);
      if (prev) {
        prev.amount += hhPart;
        prev.count++;
      } else {
        byHome.set(tx.share_household_id, { amount: hhPart, count: 1 });
      }
    }
  }

  return {
    personal,
    household,
    total: personal + household,
    personalCount,
    householdCount,
    totalCount,
    byHousehold: [...byHome.entries()].map(([householdId, data]) => ({
      householdId,
      amount: data.amount,
      count: data.count,
    })),
  };
}

/**
 * Excludes the household-attributed portion of personal-card expenses for
 * Personal ("Me") spending and budgets, without altering account balances.
 */
export function applyPersonalSpendingExclusion(
  transactions: readonly Transaction[],
  ownedCategoryIds: ReadonlySet<string> = new Set(),
): Transaction[] {
  const out: Transaction[] = [];
  for (const tx of transactions) {
    if (tx.type !== "expense" || !tx.share_household_id) {
      out.push(tx);
      continue;
    }
    const mePart = personalPortionOfExpense(tx);
    if (mePart <= 0) continue;
    if (mePart === tx.amount) {
      out.push(tx);
      continue;
    }
    out.push({
      ...tx,
      amount: mePart,
      splits: [],
      category_id:
        tx.category_id && ownedCategoryIds.has(tx.category_id)
          ? null
          : tx.category_id,
    });
  }
  return out;
}

/** Prefix for virtual currency-carrying account IDs used when summing projected household expenses. */
export const HOUSEHOLD_EXPENSE_ACCOUNT_PREFIX = "__hx_curr__:";

export function virtualHouseholdExpenseAccount(currency: string): Account {
  return {
    id: `${HOUSEHOLD_EXPENSE_ACCOUNT_PREFIX}${currency}`,
    name: "Personal card",
    type: "credit_card",
    opening_balance: 0,
    opening_date: "1970-01-01",
    color: "#54245F",
    currency,
  };
}

/**
 * Converts an open qadr_household_expenses projection row into a read-only
 * Transaction shape for household budgets and Home spending summaries.
 */
export function householdExpenseToVirtualTransaction(
  expense: HouseholdExpense,
): Transaction {
  return {
    id: `hx:${expense.id}`,
    type: "expense",
    amount: expense.amount,
    account_id: `${HOUSEHOLD_EXPENSE_ACCOUNT_PREFIX}${expense.currency || mainCurrency()}`,
    to_account_id: null,
    category_id: expense.category_id,
    date: expense.date,
    payee: expense.payee,
    notes: "",
    splits: [],
    share_household_id: expense.household_id,
    share_amount: expense.amount,
  };
}

/** Open projected household expenses for a household within an optional [from, to) date range. */
export function openHouseholdExpensesInRange(
  expenses: readonly HouseholdExpense[],
  householdId: string,
  range?: { from?: string; to?: string },
): HouseholdExpense[] {
  return expenses.filter((expense) => {
    if (expense.status !== "open" || expense.household_id !== householdId) {
      return false;
    }
    if (range?.from && expense.date < range.from) return false;
    if (range?.to && expense.date >= range.to) return false;
    return true;
  });
}

/**
 * Merges legacy categories with loaded household-owned categories for display
 * lookups only (never passed to legacy write endpoints).
 */
export function mergeDisplayCategories(
  legacyCategories: readonly Category[],
  ownedByHome: Record<string, OwnedHouseholdData>,
): Category[] {
  const byId = new Map<string, Category>();
  for (const c of legacyCategories) byId.set(c.id, c);
  for (const data of Object.values(ownedByHome)) {
    for (const c of data.categories) {
      byId.set(c.id, c);
    }
  }
  return [...byId.values()];
}

/**
 * Builds workspace-grouped category picker options for the transaction editor
 * and quick add. Same-name categories in different workspaces stay distinct.
 */
export function buildCategoryPickerGroups({
  account,
  kind,
  hasSplits,
  userId,
  legacyCategories,
  households,
  ownedByHome,
  currentCategoryId,
  translate = (s) => s,
}: {
  account?: Account;
  kind: "expense" | "income" | "transfer";
  hasSplits: boolean;
  userId?: string;
  legacyCategories: readonly Category[];
  households: readonly ScopeHousehold[];
  ownedByHome: Record<string, OwnedHouseholdData>;
  currentCategoryId?: string | null;
  translate?: (s: string) => string;
}): CategoryPickerGroup[] {
  if (kind === "transfer") return [];

  const nonOwned = legacyCategories.filter((c) => !c.household_owned);
  const personalCats = nonOwned.filter((c) => !c.household_id);
  const sharedInCats = nonOwned.filter((c) => !!c.household_id);
  const groups: CategoryPickerGroup[] = [];

  const isOwnedAccount = account?.household_owned === true && !!account.household_id;
  const isPersonalAccount =
    !!account &&
    !account.household_owned &&
    (!account.user_id || !userId || account.user_id === userId);

  if (isOwnedAccount && account.household_id) {
    const homeId = account.household_id;
    const homeName =
      households.find((h) => h.id === homeId)?.name ?? translate("Household");
    const ownedData = ownedByHome[homeId];
    const allowOwned =
      kind === "expense" &&
      !hasSplits &&
      ownedData?.enabled === true &&
      ownedData.can_assign_expenses === true;
    const ownedCats = allowOwned
      ? ownedData.categories.filter(
          (c) => c.household_owned === true && c.household_id === homeId,
        )
      : [];
    if (ownedCats.length > 0) {
      groups.push({
        id: `owned:${homeId}`,
        label: `${homeName} · ${translate("Owned by this household")}`,
        householdId: homeId,
        owned: true,
        categories: ownedCats,
      });
    }
    const homeShared = sharedInCats.filter((c) => c.household_id === homeId);
    if (homeShared.length > 0) {
      groups.push({
        id: `shared:${homeId}`,
        label: `${homeName} · ${translate("Shared from a personal workspace")}`,
        householdId: homeId,
        owned: false,
        categories: homeShared,
      });
    }
    if (personalCats.length > 0) {
      groups.push({
        id: "personal",
        label: translate(CATEGORY_GROUP_LABELS.personal),
        householdId: null,
        owned: false,
        categories: personalCats,
      });
    }
  } else {
    if (personalCats.length > 0) {
      groups.push({
        id: "personal",
        label: translate(CATEGORY_GROUP_LABELS.personal),
        householdId: null,
        owned: false,
        categories: personalCats,
      });
    }
    if (kind === "expense" && !hasSplits && isPersonalAccount) {
      for (const home of households) {
        if (account.household_id === home.id) continue;
        const ownedData = ownedByHome[home.id];
        if (
          !ownedData?.enabled ||
          !(
            ownedData.can_attribute_personal_expenses ??
            ownedData.can_assign_expenses
          )
        ) {
          continue;
        }
        const ownedCats = ownedData.categories.filter(
          (c) => c.household_owned === true && c.household_id === home.id,
        );
        if (ownedCats.length > 0) {
          groups.push({
            id: `owned:${home.id}`,
            label: `${home.name} · ${translate("Owned by this household")}`,
            householdId: home.id,
            owned: true,
            categories: ownedCats,
          });
        }
      }
    }
    if (sharedInCats.length > 0) {
      groups.push({
        id: "shared-in",
        label: translate("Shared from a personal workspace"),
        householdId: null,
        owned: false,
        categories: sharedInCats,
      });
    }
  }

  // Keep an existing owned category selectable/visible if the pilot was later
  // disabled or the user is viewing an already-attributed expense.
  if (
    currentCategoryId &&
    !groups.some((g) => g.categories.some((c) => c.id === currentCategoryId))
  ) {
    const existing = mergeDisplayCategories(legacyCategories, ownedByHome).find(
      (c) => c.id === currentCategoryId,
    );
    if (existing) {
      const homeName =
        households.find((h) => h.id === existing.household_id)?.name ??
        translate("Household");
      groups.unshift({
        id: `current:${existing.id}`,
        label: existing.household_owned
          ? `${homeName} · ${translate("Owned by this household")}`
          : translate("Current category"),
        householdId: existing.household_id ?? null,
        owned: existing.household_owned === true,
        categories: [existing],
      });
    }
  }

  return groups;
}

/** Finds an owned household category by ID across all loaded household workspaces. */
export function findOwnedCategory(
  categoryId: string | null | undefined,
  ownedByHome: Record<string, OwnedHouseholdData>,
  legacyCategories: readonly Category[] = [],
): Category | undefined {
  if (!categoryId) return undefined;
  for (const data of Object.values(ownedByHome)) {
    const hit = data.categories.find(
      (c) => c.id === categoryId && c.household_owned === true,
    );
    if (hit) return hit;
  }
  return legacyCategories.find(
    (c) => c.id === categoryId && c.household_owned === true,
  );
}

/** Describes what will be shared with a household before saving a personal-card expense. */
export function buildAttributionPreview(
  category: Category | undefined,
  account: Account | undefined,
  households: readonly ScopeHousehold[],
): AttributionPreview | null {
  if (
    !category?.household_owned ||
    !category.household_id ||
    !account ||
    account.household_owned
  ) {
    return null;
  }
  const householdName =
    households.find((h) => h.id === category.household_id)?.name ?? "Household";
  return {
    householdId: category.household_id,
    householdName,
    categoryName: category.name,
    accountName: account.name,
    showsCardName: account.share_name_with_household === true,
  };
}

/** The parts of a transaction that decide which categories a bulk edit may offer. */
export interface BulkCategoryRow {
  account_id: string;
  type: "expense" | "income" | "transfer";
  splits?: readonly unknown[];
  share_household_id?: string | null;
}

/**
 * Whether a household's own categories can be set on every row through the
 * assignment the server allows: unsplit, unshared expenses or income on an
 * account that household owns.
 */
export function rowsCanUseOwnedCategory(
  rows: readonly BulkCategoryRow[],
  homeId: string,
  accounts: readonly Account[],
): boolean {
  return (
    rows.length > 0 &&
    rows.every((row) => {
      const account = accounts.find((a) => a.id === row.account_id);
      return (
        account?.household_owned === true &&
        account.household_id === homeId &&
        row.type !== "transfer" &&
        !(row.splits?.length) &&
        !row.share_household_id
      );
    })
  );
}

/**
 * Category picker groups for editing several transactions at once. Personal
 * and shared categories are always offered; a household's own categories
 * are offered when every row can take them. The current shared category
 * stays visible even when it would not be offered.
 */
export function buildBulkCategoryGroups({
  rows,
  accounts,
  legacyCategories,
  households,
  ownedByHome,
  currentCategoryId,
  translate = (s) => s,
}: {
  rows: readonly BulkCategoryRow[];
  accounts: readonly Account[];
  legacyCategories: readonly Category[];
  households: readonly ScopeHousehold[];
  ownedByHome: Record<string, OwnedHouseholdData>;
  currentCategoryId?: string | null;
  translate?: (s: string) => string;
}): CategoryPickerGroup[] {
  const nonOwned = legacyCategories.filter((c) => !c.household_owned);
  const groups: CategoryPickerGroup[] = [];
  for (const home of households) {
    const data = ownedByHome[home.id];
    if (!data?.enabled || data.can_assign_expenses !== true) continue;
    if (!rowsCanUseOwnedCategory(rows, home.id, accounts)) continue;
    const categories = data.categories.filter(
      (c) => c.household_owned === true && c.household_id === home.id,
    );
    if (categories.length)
      groups.push({
        id: `owned:${home.id}`,
        label: `${home.name} · ${translate("Owned by this household")}`,
        householdId: home.id,
        owned: true,
        categories,
      });
  }
  const personal = nonOwned.filter((c) => !c.household_id);
  if (personal.length)
    groups.push({
      id: "personal",
      label: translate(CATEGORY_GROUP_LABELS.personal),
      householdId: null,
      owned: false,
      categories: personal,
    });
  const sharedIn = nonOwned.filter((c) => !!c.household_id);
  if (sharedIn.length)
    groups.push({
      id: "shared-in",
      label: translate("Shared from a personal workspace"),
      householdId: null,
      owned: false,
      categories: sharedIn,
    });
  if (
    currentCategoryId &&
    !groups.some((g) => g.categories.some((c) => c.id === currentCategoryId))
  ) {
    const existing = mergeDisplayCategories(legacyCategories, ownedByHome).find(
      (c) => c.id === currentCategoryId,
    );
    if (existing) {
      const homeName =
        households.find((h) => h.id === existing.household_id)?.name ??
        translate("Household");
      groups.unshift({
        id: `current:${existing.id}`,
        label: existing.household_owned
          ? `${homeName} · ${translate("Owned by this household")}`
          : translate("Current category"),
        householdId: existing.household_id ?? null,
        owned: existing.household_owned === true,
        categories: [existing],
      });
    }
  }
  return groups;
}
