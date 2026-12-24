import { formatLocalizedCurrency } from "./localeState.ts";
import {
  DEFAULT_CURRENCY,
  mainCurrency,
  normalizeCurrencyCode,
  validateForeignCurrencyFields,
  type FxSource,
  type FxStatus,
} from "./currency.ts";
import { validateSplits, validateTags } from "./enrichment.ts";
import type {
  NetWorthAccountInclusion,
  NetWorthItem,
  NetWorthSnapshot,
} from "./netWorth.ts";
import type { LoanPayoffPlan } from "./loanPayoff.ts";
import type { MetalHolding } from "./metalHoldings.ts";
import type { OnboardingState } from "./onboarding/onboardingState.ts";

export type { FxSource, FxStatus } from "./currency.ts";

export type AccountType =
  "current" | "savings" | "credit_card" | "cash" | "other";
export type Kind = "expense" | "income" | "transfer";
export type RecurringKind = Kind;
export type RecurringFrequency =
  "daily" | "weekly" | "monthly" | "quarterly" | "yearly";
export type RecurringAmountType = "fixed" | "variable";
export type RecurringStatus = "active" | "paused";
export type OccurrenceMatchSource = "manual" | "auto";
export type AutoDetectSetting = "on" | "off";
export type AutoMatchSetting = "auto" | "review" | "off";
export type ConfirmForeignMode = "always" | "above_threshold" | "never";
export interface UserSettings {
  id?: string;
  /** User's reporting currency for cross-account totals, budgets, and reports (ISO 4217). */
  reporting_currency: string;
  /** Whether to prompt the user to confirm estimated foreign-currency amounts. */
  confirm_foreign_mode: ConfirmForeignMode;
  /** Threshold in minor units of reporting_currency when confirm_foreign_mode === "above_threshold". */
  confirm_foreign_threshold: number;
  /** Guided walkthrough state, persisted per user when the onboarding migration is applied. */
  onboarding?: OnboardingState | null;
}
export const defaultUserSettings: UserSettings = {
  reporting_currency: DEFAULT_CURRENCY,
  confirm_foreign_mode: "always",
  confirm_foreign_threshold: 5000,
};
export interface Account {
  id: string;
  name: string;
  type: AccountType;
  opening_balance: number;
  opening_date: string;
  color: string;
  emoji?: string;
  currency?: string;
  credit_limit?: number;
  statement_day?: number;
  payment_due_day?: number;
  apr_bps?: number;
  minimum_payment?: number;
  household_id?: string | null;
  /** Off-budget (tracking) account: left out of net worth and stats. */
  off_budget?: boolean;
  /** Display this same ledger account under Loans without changing its balance or budget flag. */
  is_loan?: boolean;
  /** Owned by the household (not by the member who created it). */
  household_owned?: boolean;
  /** Who holds the account (the creator, for a household-owned one). */
  user_id?: string;
  /** Show this account's name on the expenses it shares with a household. */
  share_name_with_household?: boolean;
  /** Manual position in lists (see src/ordering.ts). */
  sort_order?: number | null;
}
export type CategoryShareMode = "never" | "ask" | "always";
export interface Category {
  id: string;
  household_owned?: boolean;
  household_id?: string | null;
  user_id?: string;
  name: string;
  description: string;
  color: string;
  emoji?: string;
  /** Share spending in this category with a household automatically. */
  share_mode?: CategoryShareMode;
  share_household_id?: string | null;
  share_percent?: number;
  /** Only on these accounts (empty: any of your own accounts). */
  share_account_ids?: string[];
  /** Manual position in lists (see src/ordering.ts). */
  sort_order?: number | null;
}
export interface TransactionSplit {
  category_id: string | null;
  amount: number;
  notes?: string;
}
export type RuleMatchField = "payee" | "notes" | "either";
export type RuleMatchType = "contains" | "starts_with" | "exact" | "regex";
export interface TransactionRule {
  id: string;
  name: string;
  enabled: boolean;
  priority: number;
  match_field: RuleMatchField;
  match_type: RuleMatchType;
  pattern: string;
  min_amount?: number | null;
  max_amount?: number | null;
  set_category_id?: string | null;
  add_tags?: string[];
  set_payee?: string;
}
export interface Transaction {
  id: string;
  type: Kind;
  /** Integer minor units of the linked account's currency (source account for transfers). */
  amount: number;
  /** For cross-currency transfers: integer minor units credited to `to_account_id` in its own currency. */
  to_amount?: number;
  account_id: string;
  to_account_id: string | null;
  category_id: string | null;
  date: string;
  payee: string;
  notes: string;
  tags?: string[];
  splits?: TransactionSplit[];
  receipt?: string;
  /** What the merchant charged, in integer minor units of `original_currency`. */
  original_amount?: number;
  /** ISO 4217 uppercase transaction currency code. */
  original_currency?: string;
  /** Exchange rate: 1 major unit of `original_currency` = `fx_rate` major units of account currency. */
  fx_rate?: number;
  /** Effective YYYY-MM-DD date of the exchange rate used. */
  fx_rate_date?: string | null;
  /** Provenance of `fx_rate` / `amount`. */
  fx_source?: FxSource;
  /** Whether the account-currency `amount` is exact or an estimate awaiting confirmation. */
  fx_status?: FxStatus;
  /** Household this expense is partly or fully shared with. */
  share_household_id?: string | null;
  /** The shared part, in the account's minor units (defaults to the whole amount). */
  share_amount?: number | null;
  /** Set when "Just me" was picked on an expense in an "always share" category. */
  share_opt_out?: boolean;
  /** Manual position within its day (see src/ordering.ts). */
  sort_order?: number | null;
}
export interface RecurringSchedule {
  id: string;
  name: string;
  type: RecurringKind;
  amount: number;
  /** ISO 4217 currency of `amount` (defaults to the linked account's currency). */
  currency?: string;
  amount_type: RecurringAmountType;
  account_id: string;
  /** Receiving account for a transfer schedule. */
  to_account_id?: string | null;
  category_id: string | null;
  frequency: RecurringFrequency;
  start_date: string;
  end_date: string | null;
  status: RecurringStatus;
  notes: string;
}
export interface RecurringOccurrenceRecord {
  id: string;
  recurring_id: string;
  occurrence_date: string;
  transaction_id: string;
  match_source?: OccurrenceMatchSource;
  match_reason?: string;
}
export interface Budget {
  id: string;
  household_owned?: boolean;
  category_id: string;
  amount: number;
  start_month: string;
  end_month: string | null;
  household_id?: string | null;
  /**
   * When true, what is left of each month's limit (or the amount overspent)
   * moves into the next month, for as long as the category keeps a budget
   * with this switched on. Off unless the person turns it on.
   */
  rollover?: boolean;
  /** Manual position in lists (see src/ordering.ts). */
  sort_order?: number | null;
}
export type HouseholdRole = "owner" | "editor" | "viewer";
export type HouseholdMemberStatus = "active" | "pending";
export interface Household {
  id: string;
  name: string;
  /** Who created the household. Grants nothing: roles live on the members. */
  owner_id: string | null;
  /** Main currency for shared expenses. */
  currency?: string;
  /** reimburse: the household pays members back; split: members pay each other. */
  settle_mode?: HouseholdSettleMode;
  /** Split weights by user id; empty means equal shares. */
  split?: Record<string, number>;
}
export type HouseholdSettleMode = "reimburse" | "split";
/** What the household sees of a member's shared expense. */
export interface HouseholdExpense {
  id: string;
  household_id: string;
  paid_by: string | null;
  transaction_id: string | null;
  date: string;
  payee: string;
  /** The shared part, in minor units of `currency`. */
  amount: number;
  currency: string;
  category_id: string | null;
  note: string;
  /** Set only when the paying account's name is shared. */
  paid_from_account_id: string | null;
  paid_from_label: string | null;
  status: "open" | "void";
  /**
   * Who carries which part, fixed when the expense was shared. Missing on a
   * server without per-expense shares (the app then splits by today's members).
   */
  shares?: HouseholdExpenseShare[];
}
/** One person's part of a shared expense, in minor units of its currency. */
export interface HouseholdExpenseShare {
  /** null: the person's login was deleted. */
  user_id: string | null;
  amount: number;
}
/** Someone who left or was removed, with what was open at that moment. */
export interface HouseholdDeparture {
  id: string;
  household_id: string;
  user_id: string | null;
  member_email: string | null;
  reason: "left" | "removed";
  currency: string;
  total: number;
  by_currency: Record<string, number>;
  left_at: string;
}
/** An owner's ask to delete a household (it goes once every owner asks). */
export interface HouseholdDeleteRequest {
  household_id: string;
  user_id: string;
  created: string;
}
export interface HouseholdSettlement {
  id: string;
  household_id: string;
  created_by: string | null;
  /** null: the household paid (reimburse mode). */
  from_user: string | null;
  to_user: string | null;
  /** The paying account this settles, when settled per account. */
  for_account_id: string | null;
  amount: number;
  currency: string;
  date: string;
  transaction_id: string | null;
  note: string;
  /**
   * True when an existing transfer was counted as this settle-up. Undoing it
   * only unlinks: the transfer stays.
   */
  linked_transfer?: boolean;
}
/** One thing that happened in a household, for its activity feed. */
export type HouseholdActivityKind =
  | "expense_shared"
  | "settled"
  | "member_joined"
  | "member_left"
  | "member_removed"
  | "role_changed";
export interface HouseholdActivity {
  id: string;
  household_id: string;
  /** Who did it; null once their login is gone. */
  actor_id: string | null;
  kind: HouseholdActivityKind;
  /** The expense, settle-up or member it's about. */
  subject_id: string | null;
  /** payee/amount/currency/date, from_user/to_user (+ linked when counted from a transfer), user_id/role, from/to. */
  details: Record<string, string | number | boolean | null>;
  created: string;
}
export interface HouseholdMember {
  id: string;
  household_id: string;
  user_id: string | null;
  role: HouseholdRole;
  status: HouseholdMemberStatus;
  invite_code?: string;
  member_email?: string;
  invited_by?: string | null;
  invite_expires_at?: string | null;
  invite_email?: string | null;
  joined_at?: string | null;
}
export type GoalKind = "savings" | "sinking_fund";
export type GoalStatus = "active" | "completed" | "paused";
export interface SavingsGoal {
  id: string;
  name: string;
  target_amount: number;
  current_amount: number;
  target_date: string | null;
  account_id: string | null;
  /** Recurring transfer earmarked to fund this goal. Planning only: it never moves money. */
  recurring_schedule_id?: string | null;
  color: string;
  emoji?: string;
  kind: GoalKind;
  status: GoalStatus;
  notes: string;
}
export interface GoalContribution {
  id: string;
  goal_id: string;
  amount: number;
  date: string;
  transaction_id: string | null;
  notes: string;
}
export interface RecurringPreferences {
  id?: string;
  auto_detect: AutoDetectSetting;
  auto_match: AutoMatchSetting;
  dismissed_keys: string[];
}
export const defaultRecurringPreferences: RecurringPreferences = {
  auto_detect: "on",
  auto_match: "auto",
  dismissed_keys: [],
};
export type DigestDay = "sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat";
export interface NotificationPreferences {
  id?: string;
  email_enabled: boolean;
  upcoming_bill_enabled: boolean;
  upcoming_bill_days: number;
  overdue_enabled: boolean;
  budget_80_enabled: boolean;
  budget_100_enabled: boolean;
  weekly_digest_enabled: boolean;
  digest_day: DigestDay;
  timezone: string;
  channels?: Record<string, boolean>;
}
export const defaultNotificationPreferences: NotificationPreferences = {
  email_enabled: false,
  upcoming_bill_enabled: false,
  upcoming_bill_days: 3,
  overdue_enabled: false,
  budget_80_enabled: false,
  budget_100_enabled: false,
  weekly_digest_enabled: false,
  digest_day: "sun",
  timezone: "Asia/Dubai",
  channels: { email: false },
};
export type CaptureAlertSource = "email" | "shortcut" | "sms_native";
export type CaptureAlertType = "expense" | "income" | "unknown";
export type CaptureAlertStatus = "pending" | "imported" | "dismissed";
export interface CaptureCategorySuggestion {
  category_id: string;
  name: string;
  confidence: number;
}
export interface CaptureTokenInfo {
  id: string;
  token_preview: string;
  enabled: boolean;
  default_account_id: string | null;
}
export interface CapturedAlert {
  id: string;
  source: CaptureAlertSource;
  subject: string;
  raw_text: string;
  parsed_type: CaptureAlertType;
  parsed_amount: number;
  parsed_date: string;
  parsed_payee: string;
  parsed_notes: string;
  account_hint: string;
  status: CaptureAlertStatus;
  created_at_iso: string;
  account_id?: string | null;
  suggested_category_id?: string | null;
  confidence?: number | null;
  top_suggestions?: CaptureCategorySuggestion[];
  sms_sender?: string;
  card_last4?: string;
  parsed_currency?: string;
  parsed_original_amount?: number;
  parsed_fx_rate?: number;
  parsed_fx_rate_date?: string | null;
  parsed_fx_source?: FxSource;
  parsed_fx_status?: FxStatus;
  warnings?: string[];
  sms_hash?: string;
  batch_id?: string;
  merchant_key?: string;
  txn_type?: string;
}
export type ImportBatchSource = "csv" | "pdf" | "sms" | "capture";
/** One import run. `fingerprints` maps each created transaction id to its state at import time (see src/importBatches.ts). */
export interface ImportBatch {
  id: string;
  source: ImportBatchSource;
  imported_at: string;
  included: number;
  excluded: number;
  duplicates: number;
  fingerprints: Record<string, string>;
}
/** Opt-in end-to-end encrypted (AES-256-GCM) unparsed SMS cluster synced for desktop teaching. */
export interface EncryptedSmsClusterRecord {
  id: string;
  cluster_hash: string;
  sender_norm: string;
  message_count: number;
  salt_b64: string;
  iv_b64: string;
  ciphertext_b64: string;
  created_at?: string;
  expires_at?: string;
}
export interface Ledger {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  recurring?: RecurringSchedule[];
  recurring_occurrences?: RecurringOccurrenceRecord[];
  recurring_prefs?: RecurringPreferences;
  user_settings?: UserSettings;
  budgets?: Budget[];
  goals?: SavingsGoal[];
  goal_contributions?: GoalContribution[];
  rules?: TransactionRule[];
  captured_alerts?: CapturedAlert[];
  net_worth_items?: NetWorthItem[];
  net_worth_snapshots?: NetWorthSnapshot[];
  net_worth_account_inclusions?: NetWorthAccountInclusion[];
  loan_payoff_plans?: LoanPayoffPlan[];
  /** Net Worth items valued from a metal's weight and purity. */
  net_worth_metal_holdings?: MetalHolding[];
  /** Loaded on demand by the import history panel; not part of backups. */
  import_batches?: ImportBatch[];
}
export const emptyLedger: Ledger = {
  accounts: [],
  categories: [],
  transactions: [],
  recurring: [],
  recurring_occurrences: [],
  recurring_prefs: defaultRecurringPreferences,
  user_settings: defaultUserSettings,
  budgets: [],
  goals: [],
  goal_contributions: [],
  rules: [],
  captured_alerts: [],
  net_worth_items: [],
  net_worth_snapshots: [],
  net_worth_account_inclusions: [],
  loan_payoff_plans: [],
  net_worth_metal_holdings: [],
};
export function minor(value: string): number {
  if (!/^-?\d+(\.\d{1,2})?$/.test(value.trim()))
    throw new Error("Enter a valid amount with up to two decimal places.");
  const negative = value.trim().startsWith("-");
  const [whole, part = ""] = value.trim().replace("-", "").split(".");
  const result = Number(whole) * 100 + Number(part.padEnd(2, "0"));
  if (!Number.isSafeInteger(result) || Math.abs(result) > 100_000_000_000)
    throw new Error("Amount is too large.");
  return result === 0 ? 0 : negative ? -result : result;
}
export const accountCurrency = (account?: Pick<Account, "currency"> | null): string =>
  normalizeCurrencyCode(account?.currency);
export const reportingCurrency = (ledger?: Pick<Ledger, "user_settings"> | null): string =>
  normalizeCurrencyCode(ledger?.user_settings?.reporting_currency);
/** Formats minor units; with no currency given, in the user's main currency. */
export const money = (amount: number, currency: string = mainCurrency()) =>
  formatLocalizedCurrency(amount, currency);
export const moneyIn = (amount: number, currency: string = mainCurrency()) =>
  formatLocalizedCurrency(amount, currency);
export function shouldAskToConfirmForeign(
  amountReportingMinor: number,
  settings: UserSettings = defaultUserSettings,
): boolean {
  if (settings.confirm_foreign_mode === "never") return false;
  if (settings.confirm_foreign_mode === "always") return true;
  return Math.abs(amountReportingMinor) >= Math.max(0, settings.confirm_foreign_threshold);
}
/**
 * Ensures a transaction carries consistent `original_*` and `fx_*` fields for its
 * account currency according to the multi-currency money model.
 */
export function normalizeTransactionFx<T extends Omit<Transaction, "id">>(
  tx: T,
  accCurrency: string = mainCurrency(),
): T {
  const acctCode = normalizeCurrencyCode(accCurrency);
  const origCode = normalizeCurrencyCode(tx.original_currency ?? acctCode);
  if (origCode === acctCode) {
    return {
      ...tx,
      original_currency: acctCode,
      original_amount: tx.amount,
      fx_rate: 1,
      fx_rate_date: tx.fx_rate_date ?? tx.date,
      fx_source: "same_currency" as FxSource,
      fx_status: "exact" as FxStatus,
    };
  }
  return {
    ...tx,
    original_currency: origCode,
    original_amount: tx.original_amount ?? tx.amount,
    fx_rate_date: tx.fx_rate_date ?? tx.date,
    fx_source: tx.fx_source ?? ("manual_rate" as FxSource),
    fx_status: tx.fx_status ?? ("exact" as FxStatus),
  };
}
/**
 * An account's stored opening_balance is its balance at the start of
 * opening_date, before that day's transactions. The form shows this as
 * "balance at the end of <opening_date - 1>". Transactions on either side of
 * that date are allowed: later ones move the balance forward, earlier ones are
 * already part of it and only change the history before it.
 */
export const NO_BALANCE_DATE = "1970-01-01";
/** True when the user gave a balance; false when it is just the sum of transactions. */
export function hasBalanceAnchor(account: Account): boolean {
  return !(
    account.opening_balance === 0 && account.opening_date <= NO_BALANCE_DATE
  );
}
export function addDaysIso(date: string, days: number): string {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
/** The day whose closing balance the account's anchor records. */
export const balanceAsOfDate = (account: Account) =>
  addDaysIso(account.opening_date, -1);
/** Stored opening_date for a balance at the end of `asOf`. */
export const openingDateFor = (asOf: string) => addDaysIso(asOf, 1);
/** How much a transaction moves one account's balance, in that account's minor units. */
export function accountDelta(t: Transaction, accountId: string): number {
  const creditAmount =
    t.type === "transfer" && t.to_amount !== undefined ? t.to_amount : t.amount;
  return (
    (t.to_account_id === accountId ? creditAmount : 0) +
    (t.account_id === accountId
      ? t.type === "income"
        ? t.amount
        : -t.amount
      : 0)
  );
}
/** The account's balance before its earliest transaction. Running balances start here. */
export function startingBalance(
  account: Account,
  transactions: Transaction[],
): number {
  return transactions.reduce(
    (sum, t) =>
      t.date < account.opening_date ? sum - accountDelta(t, account.id) : sum,
    account.opening_balance,
  );
}
/** The balance after every transaction, including future-dated ones. */
export function balance(account: Account, transactions: Transaction[]): number {
  return transactions.reduce(
    (sum, t) =>
      t.date >= account.opening_date ? sum + accountDelta(t, account.id) : sum,
    account.opening_balance,
  );
}
export function isIsoCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(value + "T00:00:00Z");
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}
export function validateTransaction(
  t: Omit<Transaction, "id" | "to_amount"> & { id?: string; to_amount?: number | null },
  ledger: Ledger,
): void {
  if (
    !Number.isSafeInteger(t.amount) ||
    t.amount < 0 ||
    t.amount > 100_000_000_000
  )
    throw new Error(
      "Amount must be zero or greater and within the supported limit.",
    );
  const source = ledger.accounts.find((a) => a.id === t.account_id);
  if (!source) throw new Error("Select an account.");
  if (!isIsoCalendarDate(t.date)) throw new Error("Choose a valid date.");
  if (t.type === "transfer") {
    const target = ledger.accounts.find((a) => a.id === t.to_account_id);
    if (!target || target.id === source.id)
      throw new Error("Choose two different accounts.");
    if (t.category_id) throw new Error("Transfers do not have a category.");
    if (
      // Null explicitly clears an old cross-currency amount on save.
      t.to_amount != null &&
      (!Number.isSafeInteger(t.to_amount) ||
        t.to_amount < 0 ||
        t.to_amount > 100_000_000_000)
    ) {
      throw new Error(
        "Receiving transfer amount must be zero or greater and within the supported limit.",
      );
    }
  } else {
    if (t.to_account_id)
      throw new Error("Only transfers can have a receiving account.");
    if (t.category_id && !ledger.categories.some((c) => c.id === t.category_id))
      throw new Error("Choose an existing category.");
  }
  if (t.tags !== undefined) {
    validateTags(t.tags);
  }
  if (t.splits !== undefined) {
    validateSplits(t.splits, t.amount, t.type, ledger.categories);
  }
  validateForeignCurrencyFields(t, {
    accountCurrency: normalizeCurrencyCode(source.currency),
    allowUnknownCode: t.fx_status === "estimated",
  });
  if (t.id && ledger.recurring_occurrences?.length) {
    const link = ledger.recurring_occurrences.find(
      (o) => o.transaction_id === t.id,
    );
    if (link) {
      const schedule = ledger.recurring?.find(
        (r) => r.id === link.recurring_id,
      );
      if (schedule && schedule.type !== t.type)
        throw new Error(
          "Unlink recurring occurrence before changing transaction type.",
        );
    }
  }
}
export function totals(transactions: Transaction[]) {
  return transactions.reduce(
    (a, t) => ({
      income: a.income + (t.type === "income" ? t.amount : 0),
      expense: a.expense + (t.type === "expense" ? t.amount : 0),
    }),
    { income: 0, expense: 0 },
  );
}
export function errorMessage(e: unknown): string {
  return e instanceof Error
    ? e.message
    : typeof e === "object" && e && "message" in e
      ? String(e.message)
      : "Something went wrong. Please try again.";
}
export function shiftMonth(month: string, delta: number): string {
  const d = new Date(`${month}-15T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + delta);
  return d.toISOString().slice(0, 7);
}
export const uaeToday = (at: Date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dubai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
export const today = () => uaeToday();
export const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`;
