import {
  accountCurrency,
  accountDelta,
  addDaysIso,
  isIsoCalendarDate,
  shiftMonth,
  today,
  type Account,
  type Transaction,
} from "./domain.ts";
import { mainCurrency, normalizeCurrencyCode } from "./currency.ts";
import {
  convertAmountToReporting,
  defaultRateLookup,
  type RateLookupFn,
} from "./multiCurrency.ts";

export type NetWorthKind = "asset" | "liability";

export type NetWorthAssetCategory =
  "investment" | "gold" | "crypto" | "property" | "vehicle" | "other_asset";

export type NetWorthLiabilityCategory =
  | "mortgage"
  | "auto_loan"
  | "personal_loan"
  | "student_loan"
  | "other_liability";

export type NetWorthCategory =
  NetWorthAssetCategory | NetWorthLiabilityCategory;

export interface NetWorthItem {
  id: string;
  name: string;
  kind: NetWorthKind;
  category: NetWorthCategory;
  current_value: number;
  as_of_date: string;
  notes: string;
  color: string;
  emoji?: string;
  /** Optional link to an existing ledger account; supersedes that account's balance in Net Worth to prevent double-counting. */
  linked_account_id?: string | null;
  /** False keeps the item tracked, with its value and history, but out of Net Worth totals. Missing means it counts. */
  include_in_net_worth?: boolean;
  /** The Zewar investment or property this item shows. Such items are valued from Zewar, not edited here. */
  zewar_id?: string | null;
}

/** Whether an item adds to Net Worth. Items count unless they were left out. */
export const countsInNetWorth = (item: Pick<NetWorthItem, "include_in_net_worth">) =>
  item.include_in_net_worth !== false;

export const DEFAULT_STALE_VALUATION_DAYS = 90;
export const STALE_VALUATION_DAY_PRESETS = [30, 60, 90, 180] as const;
export type StaleValuationDays = (typeof STALE_VALUATION_DAY_PRESETS)[number];

/** Calendar-day age in UTC; future valuations have not aged yet. */
export function valuationAgeDays(
  asOfDate: string,
  todayIso: string,
): number | null {
  if (!isIsoCalendarDate(asOfDate) || !isIsoCalendarDate(todayIso)) return null;
  return Math.max(
    0,
    Math.round((Date.parse(todayIso) - Date.parse(asOfDate)) / 86_400_000),
  );
}

export function isValuationStale(
  item: NetWorthItem,
  todayIso: string,
  thresholdDays = DEFAULT_STALE_VALUATION_DAYS,
): boolean {
  if (item.linked_account_id) return false;
  const age = valuationAgeDays(item.as_of_date, todayIso);
  const threshold =
    Number.isFinite(thresholdDays) && thresholdDays > 0
      ? thresholdDays
      : DEFAULT_STALE_VALUATION_DAYS;
  return age !== null && age >= threshold;
}

/** A review reminder only: age does not imply an inaccurate valuation. */
export function staleManualValuations(
  items: readonly NetWorthItem[],
  todayIso: string,
  thresholdDays = DEFAULT_STALE_VALUATION_DAYS,
): (NetWorthItem & { ageDays: number })[] {
  return items
    .filter((item) => isValuationStale(item, todayIso, thresholdDays))
    .map((item) => ({
      ...item,
      ageDays: valuationAgeDays(item.as_of_date, todayIso)!,
    }))
    .sort((a, b) => b.ageDays - a.ageDays || a.id.localeCompare(b.id));
}

export interface NetWorthSnapshot {
  id: string;
  item_id: string;
  value: number;
  date: string;
  notes: string;
  revision?: number;
}

/** Explicit opt-in for including an off-budget (tracking-only) account in Net Worth without making it spending money. */
export interface NetWorthAccountInclusion {
  id?: string;
  account_id: string;
  include_in_net_worth: boolean;
}

export interface NetWorthOptions {
  reportingCurrency?: string;
  rateLookup?: RateLookupFn;
  inclusions?: readonly NetWorthAccountInclusion[];
}

export type NetWorthContributorSource =
  | "account_balance"
  | "loan_account_balance"
  | "manual_valuation"
  | "linked_manual_valuation";

export interface NetWorthBreakdownEntry {
  id: string;
  kind: NetWorthKind;
  bucket:
    | "account_asset"
    | "tracked_asset"
    | "loan_account"
    | "account_debt"
    | "tracked_liability";
  label: string;
  emoji?: string;
  amount: number;
  nativeAmount?: number;
  currency: string;
  source: NetWorthContributorSource;
  sourceLabel: string;
  asOfDate: string;
  accountId?: string;
  itemId?: string;
  linkedAccountName?: string;
  offBudget?: boolean;
  isLoan?: boolean;
  positiveLoanNote?: boolean;
  estimatedFx?: boolean;
}

export interface NetWorthExcludedAccount {
  account: Account;
  balance: number;
  reportingAmount: number;
  currency: string;
  asOfDate: string;
  reason: "off_budget_tracking" | "superseded_by_item";
  reasonLabel: string;
  supersededByItemId?: string;
  supersededByItemName?: string;
  canIncludeInNetWorth: boolean;
  positiveLoanNote?: boolean;
}

export interface NetWorthSummary {
  cashAssets: number;
  accountLiabilities: number;
  /** Portion of account liabilities classified as loans; do not add it to the total again. */
  loanAccountLiabilities: number;
  trackedAssets: number;
  trackedLiabilities: number;
  totalAssets: number;
  totalLiabilities: number;
  netWorth: number;
  currency?: string;
  estimatedCount?: number;
  includedAccountCount?: number;
  includedTrackingAccountCount?: number;
  excludedAccountCount?: number;
  supersededAccountCount?: number;
  /** Tracked items left out of Net Worth. */
  excludedItemCount?: number;
}

export interface NetWorthBreakdown {
  summary: NetWorthSummary;
  assets: NetWorthBreakdownEntry[];
  liabilities: NetWorthBreakdownEntry[];
  excludedAccounts: NetWorthExcludedAccount[];
  /** Tracked items left out of Net Worth: kept and valued, but not added to any total. */
  excludedItems: NetWorthBreakdownEntry[];
  includedTrackingAccountIds: string[];
  supersededAccountIds: string[];
}

export interface NetWorthSeriesPoint {
  month: string;
  date: string;
  cashAssets: number;
  accountLiabilities: number;
  trackedAssets: number;
  trackedLiabilities: number;
  totalAssets: number;
  totalLiabilities: number;
  netWorth: number;
}

export const NET_WORTH_ASSET_CATEGORIES: readonly NetWorthAssetCategory[] = [
  "investment",
  "gold",
  "crypto",
  "property",
  "vehicle",
  "other_asset",
];

export const NET_WORTH_LIABILITY_CATEGORIES: readonly NetWorthLiabilityCategory[] =
  ["mortgage", "auto_loan", "personal_loan", "student_loan", "other_liability"];

export const NET_WORTH_CATEGORIES: Record<
  NetWorthCategory,
  { label: string; kind: NetWorthKind; color: string; emoji: string }
> = {
  investment: {
    label: "Investments & ETFs",
    kind: "asset",
    color: "#1d5b48",
    emoji: "📈",
  },
  gold: {
    label: "Gold & Precious Metals",
    kind: "asset",
    color: "#b08448",
    emoji: "🪙",
  },
  crypto: {
    label: "Crypto",
    kind: "asset",
    color: "#696198",
    emoji: "₿",
  },
  property: {
    label: "Property & Real Estate",
    kind: "asset",
    color: "#619a92",
    emoji: "🏠",
  },
  vehicle: {
    label: "Vehicle",
    kind: "asset",
    color: "#3f7d8b",
    emoji: "🚗",
  },
  other_asset: {
    label: "Other Asset",
    kind: "asset",
    color: "#4a6b5d",
    emoji: "💎",
  },
  mortgage: {
    label: "Mortgage",
    kind: "liability",
    color: "#b3543b",
    emoji: "🏦",
  },
  auto_loan: {
    label: "Auto Loan",
    kind: "liability",
    color: "#c06c4c",
    emoji: "🚘",
  },
  personal_loan: {
    label: "Personal Loan",
    kind: "liability",
    color: "#9a4a5e",
    emoji: "📄",
  },
  student_loan: {
    label: "Student Loan",
    kind: "liability",
    color: "#7f5578",
    emoji: "🎓",
  },
  other_liability: {
    label: "Other Liability",
    kind: "liability",
    color: "#8b5e3c",
    emoji: "🧾",
  },
};

const MAX_VALUE_FILS = 100_000_000_000;

/**
 * Computes an account's closing balance at the end of `asOfDate` (YYYY-MM-DD),
 * in that account's own currency, anchored at `account.opening_balance`.
 */
export function accountBalanceAsOf(
  account: Account,
  transactions: readonly Transaction[],
  asOfDate: string,
): number {
  if (asOfDate >= account.opening_date) {
    return transactions.reduce(
      (sum, t) =>
        t.date >= account.opening_date && t.date <= asOfDate
          ? sum + accountDelta(t, account.id)
          : sum,
      account.opening_balance,
    );
  }
  return transactions.reduce(
    (sum, t) =>
      t.date > asOfDate && t.date < account.opening_date
        ? sum - accountDelta(t, account.id)
        : sum,
    account.opening_balance,
  );
}

function lastDayOfMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0));
  return last.toISOString().slice(0, 10);
}

/**
 * Latest ledger date affecting an account up to `asOfDate` (or its opening date).
 */
export function accountLastActivityDate(
  account: Account,
  transactions: readonly Transaction[],
  asOfDate: string,
): string {
  let latest = account.opening_date;
  for (const t of transactions) {
    if (t.date > asOfDate) continue;
    if (t.account_id !== account.id && t.to_account_id !== account.id) continue;
    if (t.date > latest) latest = t.date;
  }
  return latest;
}

export function findDuplicateLinkedAccount(
  items: readonly NetWorthItem[],
  linkedAccountId: string | null | undefined,
  excludeItemId?: string,
): NetWorthItem | null {
  if (!linkedAccountId) return null;
  return (
    items.find(
      (i) =>
        i.linked_account_id === linkedAccountId &&
        (!excludeItemId || i.id !== excludeItemId),
    ) ?? null
  );
}

function buildAccountInclusionMaps(
  items: readonly NetWorthItem[],
  inclusions?: readonly NetWorthAccountInclusion[],
) {
  const linkedItemByAccountId = new Map<string, NetWorthItem>();
  for (const item of items) {
    if (item.linked_account_id && !linkedItemByAccountId.has(item.linked_account_id)) {
      linkedItemByAccountId.set(item.linked_account_id, item);
    }
  }
  const includedTrackingIds = new Set<string>();
  for (const inc of inclusions ?? []) {
    if (inc.include_in_net_worth && inc.account_id) {
      includedTrackingIds.add(inc.account_id);
    }
  }
  return { linkedItemByAccountId, includedTrackingIds };
}

/**
 * Computes an explainable Net Worth breakdown: every contributing asset,
 * every contributing liability, and every excluded account with its reason.
 *
 * Rules:
 * - On-budget accounts are included by default.
 * - Off-budget (tracking-only) accounts are excluded unless explicitly opted in
 *   via `options.inclusions` (keeping `off_budget` unchanged so they never become
 *   spending money).
 * - Accounts linked to a separately valued Net Worth item via `linked_account_id`
 *   are superseded in account sums so they are never double-counted.
 * - Positive balances on loan accounts are never inferred as liabilities.
 */
export function computeNetWorthBreakdown(
  accounts: readonly Account[],
  transactions: readonly Transaction[],
  items: readonly NetWorthItem[],
  asOfDate: string = today(),
  options?: NetWorthOptions,
): NetWorthBreakdown {
  const targetCurrency = normalizeCurrencyCode(
    options?.reportingCurrency ?? mainCurrency(),
  );
  const rateLookup = options?.rateLookup ?? defaultRateLookup;
  const { linkedItemByAccountId, includedTrackingIds } =
    buildAccountInclusionMaps(items, options?.inclusions);
  const accountById = new Map(accounts.map((a) => [a.id, a]));

  let cashAssets = 0;
  let accountLiabilities = 0;
  let loanAccountLiabilities = 0;
  let estimatedCount = 0;
  let includedAccountCount = 0;
  let includedTrackingAccountCount = 0;

  const assets: NetWorthBreakdownEntry[] = [];
  const liabilities: NetWorthBreakdownEntry[] = [];
  const excludedAccounts: NetWorthExcludedAccount[] = [];
  const includedTrackingAccountIds: string[] = [];
  const supersededAccountIds: string[] = [];

  for (const acc of accounts) {
    const accCurr = accountCurrency(acc);
    const rawBal = accountBalanceAsOf(acc, transactions, asOfDate);
    const conv = convertAmountToReporting(
      rawBal,
      accCurr,
      targetCurrency,
      asOfDate,
      rateLookup,
    );
    const lastDate = accountLastActivityDate(acc, transactions, asOfDate);

    const linkedItem = linkedItemByAccountId.get(acc.id);
    if (linkedItem) {
      supersededAccountIds.push(acc.id);
      excludedAccounts.push({
        account: acc,
        balance: rawBal,
        reportingAmount: conv.amount,
        currency: accCurr,
        asOfDate: lastDate,
        reason: "superseded_by_item",
        reasonLabel: `Valued separately via "${linkedItem.name}" — account balance excluded to prevent double-counting`,
        supersededByItemId: linkedItem.id,
        supersededByItemName: linkedItem.name,
        canIncludeInNetWorth: false,
      });
      continue;
    }

    const isOff = acc.off_budget === true;
    const optedIn = isOff && includedTrackingIds.has(acc.id);
    if (isOff && !optedIn) {
      excludedAccounts.push({
        account: acc,
        balance: rawBal,
        reportingAmount: conv.amount,
        currency: accCurr,
        asOfDate: lastDate,
        reason: "off_budget_tracking",
        reasonLabel:
          acc.is_loan && rawBal > 0
            ? "Off-budget tracking account (positive balance — not debt)"
            : "Off-budget tracking account — kept out of spending and Net Worth",
        canIncludeInNetWorth: true,
        positiveLoanNote: Boolean(acc.is_loan && rawBal > 0),
      });
      continue;
    }

    includedAccountCount++;
    if (optedIn) {
      includedTrackingAccountCount++;
      includedTrackingAccountIds.push(acc.id);
    }
    if (conv.estimated) estimatedCount++;

    if (conv.amount >= 0) {
      cashAssets += conv.amount;
      assets.push({
        id: `acc:${acc.id}`,
        kind: "asset",
        bucket: "account_asset",
        label: acc.name,
        emoji: acc.emoji,
        amount: conv.amount,
        nativeAmount: rawBal,
        currency: accCurr,
        source: "account_balance",
        sourceLabel: optedIn
          ? "Tracking account balance (included in Net Worth)"
          : acc.type === "savings"
            ? "Savings account balance"
            : "Account balance",
        asOfDate: lastDate,
        accountId: acc.id,
        offBudget: isOff,
        isLoan: acc.is_loan === true,
        positiveLoanNote: Boolean(acc.is_loan && conv.amount > 0),
        estimatedFx: conv.estimated,
      });
    } else {
      const debtAbs = Math.abs(conv.amount);
      accountLiabilities += debtAbs;
      if (acc.is_loan) loanAccountLiabilities += debtAbs;
      liabilities.push({
        id: `acc:${acc.id}`,
        kind: "liability",
        bucket: acc.is_loan ? "loan_account" : "account_debt",
        label: acc.name,
        emoji: acc.emoji,
        amount: debtAbs,
        nativeAmount: rawBal,
        currency: accCurr,
        source: acc.is_loan ? "loan_account_balance" : "account_balance",
        sourceLabel: acc.is_loan
          ? optedIn
            ? "Tracking loan balance (included in Net Worth)"
            : "Loan account balance"
          : optedIn
            ? "Tracking account debt (included in Net Worth)"
            : "Account balance",
        asOfDate: lastDate,
        accountId: acc.id,
        offBudget: isOff,
        isLoan: acc.is_loan === true,
        estimatedFx: conv.estimated,
      });
    }
  }

  let trackedAssets = 0;
  let trackedLiabilities = 0;
  const excludedItems: NetWorthBreakdownEntry[] = [];
  for (const item of items) {
    const val = Math.max(0, Math.trunc(item.current_value || 0));
    const linkedAcc = item.linked_account_id
      ? accountById.get(item.linked_account_id)
      : undefined;
    const entry: NetWorthBreakdownEntry = {
      id: `item:${item.id}`,
      kind: item.kind,
      bucket: item.kind === "asset" ? "tracked_asset" : "tracked_liability",
      label: item.name,
      emoji: item.emoji || NET_WORTH_CATEGORIES[item.category]?.emoji,
      amount: val,
      currency: targetCurrency,
      source: linkedAcc ? "linked_manual_valuation" : "manual_valuation",
      sourceLabel: linkedAcc
        ? `Manual valuation (replaces ${linkedAcc.name} balance)`
        : "Manual valuation",
      asOfDate: item.as_of_date,
      itemId: item.id,
      linkedAccountName: linkedAcc?.name,
    };
    if (!countsInNetWorth(item)) {
      excludedItems.push({ ...entry, sourceLabel: "Left out of Net Worth" });
      continue;
    }
    if (item.kind === "asset") {
      trackedAssets += val;
      assets.push(entry);
    } else {
      trackedLiabilities += val;
      liabilities.push(entry);
    }
  }

  const totalAssets = cashAssets + trackedAssets;
  const totalLiabilities = accountLiabilities + trackedLiabilities;
  const summary: NetWorthSummary = {
    cashAssets,
    accountLiabilities,
    loanAccountLiabilities,
    trackedAssets,
    trackedLiabilities,
    totalAssets,
    totalLiabilities,
    netWorth: totalAssets - totalLiabilities,
    currency: targetCurrency,
    estimatedCount,
    includedAccountCount,
    includedTrackingAccountCount,
    excludedAccountCount: excludedAccounts.length,
    supersededAccountCount: supersededAccountIds.length,
    excludedItemCount: excludedItems.length,
  };

  return {
    summary,
    assets,
    liabilities,
    excludedAccounts,
    excludedItems,
    includedTrackingAccountIds,
    supersededAccountIds,
  };
}

/**
 * Computes the current Net Worth summary across cash/credit accounts and
 * tracked non-cash assets and liabilities as of `asOfDate`, converted into
 * `reportingCurrency`.
 */
export function computeNetWorthSummary(
  accounts: readonly Account[],
  transactions: readonly Transaction[],
  items: readonly NetWorthItem[],
  asOfDate: string = today(),
  options?: NetWorthOptions,
): NetWorthSummary {
  return computeNetWorthBreakdown(
    accounts,
    transactions,
    items,
    asOfDate,
    options,
  ).summary;
}

function itemValueAsOf(
  item: NetWorthItem,
  snapshotsForItem: readonly NetWorthSnapshot[],
  asOfDate: string,
  isCurrentMonth: boolean,
): number {
  let latest: NetWorthSnapshot | null = null;
  for (const s of snapshotsForItem) {
    if (s.date > asOfDate) continue;
    if (!latest || s.date >= latest.date) {
      latest = s;
    }
  }
  if (latest) {
    return Math.max(0, Math.trunc(latest.value || 0));
  }
  if (isCurrentMonth || item.as_of_date <= asOfDate) {
    return Math.max(0, Math.trunc(item.current_value || 0));
  }
  return 0;
}

/**
 * Builds a monthly Net Worth trend series over `months` months ending at `asOfDate`.
 */
export function buildNetWorthSeries(
  accounts: readonly Account[],
  transactions: readonly Transaction[],
  items: readonly NetWorthItem[],
  snapshots: readonly NetWorthSnapshot[],
  months: number = 12,
  asOfDate: string = today(),
  options?: NetWorthOptions,
): NetWorthSeriesPoint[] {
  const count = Math.max(1, Math.min(60, Math.trunc(months)));
  const endMonth = asOfDate.slice(0, 7);
  const targetCurrency = normalizeCurrencyCode(
    options?.reportingCurrency ?? mainCurrency(),
  );
  const rateLookup = options?.rateLookup ?? defaultRateLookup;
  const { linkedItemByAccountId, includedTrackingIds } =
    buildAccountInclusionMaps(items, options?.inclusions);

  const includedAccounts = accounts.filter((acc) => {
    if (linkedItemByAccountId.has(acc.id)) return false;
    if (acc.off_budget === true && !includedTrackingIds.has(acc.id)) {
      return false;
    }
    return true;
  });

  const byItem = new Map<string, NetWorthSnapshot[]>();
  for (const s of snapshots) {
    const list = byItem.get(s.item_id) ?? [];
    list.push(s);
    byItem.set(s.item_id, list);
  }
  for (const list of byItem.values()) {
    list.sort(
      (a, b) =>
        a.date.localeCompare(b.date) || (a.revision ?? 0) - (b.revision ?? 0),
    );
  }

  const points: NetWorthSeriesPoint[] = [];
  for (let i = 0; i < count; i++) {
    const month = shiftMonth(endMonth, -(count - 1) + i);
    const isCurrentMonth = month === endMonth;
    const monthEnd = lastDayOfMonth(month);
    const pointDate =
      isCurrentMonth && asOfDate < monthEnd ? asOfDate : monthEnd;

    let cashAssets = 0;
    let accountLiabilities = 0;
    for (const acc of includedAccounts) {
      const rawBal = accountBalanceAsOf(acc, transactions, pointDate);
      const conv = convertAmountToReporting(
        rawBal,
        accountCurrency(acc),
        targetCurrency,
        pointDate,
        rateLookup,
      );
      if (conv.amount >= 0) {
        cashAssets += conv.amount;
      } else {
        accountLiabilities += Math.abs(conv.amount);
      }
    }

    let trackedAssets = 0;
    let trackedLiabilities = 0;
    for (const item of items) {
      if (!countsInNetWorth(item)) continue;
      const val = itemValueAsOf(
        item,
        byItem.get(item.id) ?? [],
        pointDate,
        isCurrentMonth,
      );
      if (item.kind === "asset") {
        trackedAssets += val;
      } else {
        trackedLiabilities += val;
      }
    }

    const totalAssets = cashAssets + trackedAssets;
    const totalLiabilities = accountLiabilities + trackedLiabilities;
    points.push({
      month,
      date: pointDate,
      cashAssets,
      accountLiabilities,
      trackedAssets,
      trackedLiabilities,
      totalAssets,
      totalLiabilities,
      netWorth: totalAssets - totalLiabilities,
    });
  }
  return points;
}

export function validateNetWorthItem(
  item: Omit<NetWorthItem, "id"> & { id?: string },
): void {
  if (!item.name.trim() || item.name.trim().length > 80) {
    throw new Error("Item name must be between 1 and 80 characters.");
  }
  if (item.kind !== "asset" && item.kind !== "liability") {
    throw new Error("Choose asset or liability.");
  }
  const meta = NET_WORTH_CATEGORIES[item.category];
  if (!meta || meta.kind !== item.kind) {
    throw new Error("Choose a valid category for this item type.");
  }
  if (
    !Number.isSafeInteger(item.current_value) ||
    item.current_value < 0 ||
    item.current_value > MAX_VALUE_FILS
  ) {
    throw new Error(
      "Current value must be zero or greater and within the supported limit.",
    );
  }
  if (
    !isIsoCalendarDate(item.as_of_date) ||
    item.as_of_date < "1970-01-01" ||
    item.as_of_date > "2100-12-31"
  ) {
    throw new Error("Choose a valid valuation date.");
  }
  if (!/^#[0-9A-Fa-f]{6}$/.test(item.color)) {
    throw new Error("Choose a valid hex color.");
  }
  if (item.notes && item.notes.length > 500) {
    throw new Error("Notes must be 500 characters or fewer.");
  }
  if (
    item.linked_account_id !== undefined &&
    item.linked_account_id !== null &&
    (typeof item.linked_account_id !== "string" ||
      !item.linked_account_id.trim() ||
      item.linked_account_id.length > 64)
  ) {
    throw new Error("Choose a valid linked account.");
  }
  if (
    item.include_in_net_worth !== undefined &&
    typeof item.include_in_net_worth !== "boolean"
  ) {
    throw new Error("Choose whether the item counts in Net Worth.");
  }
  if (
    item.zewar_id !== undefined &&
    item.zewar_id !== null &&
    (typeof item.zewar_id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.zewar_id))
  ) {
    throw new Error("This item's link to Zewar isn't valid.");
  }
}

export function validateNetWorthItemLink(
  item: Pick<NetWorthItem, "linked_account_id"> & { id?: string },
  existingItems: readonly NetWorthItem[],
  accounts: readonly Account[],
): void {
  if (!item.linked_account_id) return;
  if (!accounts.some((a) => a.id === item.linked_account_id)) {
    throw new Error("Choose an existing account to link.");
  }
  const conflict = findDuplicateLinkedAccount(
    existingItems,
    item.linked_account_id,
    item.id,
  );
  if (conflict) {
    throw new Error(
      `That account is already linked to "${conflict.name}". Edit or unlink the existing item instead of duplicating it.`,
    );
  }
}

export function validateNetWorthSnapshot(
  snapshot: Omit<NetWorthSnapshot, "id"> & { id?: string },
): void {
  if (!snapshot.item_id) {
    throw new Error("Choose a net worth item.");
  }
  if (
    !Number.isSafeInteger(snapshot.value) ||
    snapshot.value < 0 ||
    snapshot.value > MAX_VALUE_FILS
  ) {
    throw new Error(
      "Valuation must be zero or greater and within the supported limit.",
    );
  }
  if (
    !isIsoCalendarDate(snapshot.date) ||
    snapshot.date < "1970-01-01" ||
    snapshot.date > "2100-12-31"
  ) {
    throw new Error("Choose a valid snapshot date.");
  }
  if (snapshot.notes && snapshot.notes.length > 500) {
    throw new Error("Notes must be 500 characters or fewer.");
  }
}

export { addDaysIso };
