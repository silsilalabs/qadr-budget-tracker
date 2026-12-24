import {
  defaultUserSettings,
  type Account,
  type Budget,
  type CaptureAlertStatus,
  type CaptureTokenInfo,
  type CapturedAlert,
  type Category,
  type ConfirmForeignMode,
  type HouseholdDeparture,
  type HouseholdDeleteRequest,
  type DigestDay,
  type EncryptedSmsClusterRecord,
  type GoalContribution,
  type Household,
  type HouseholdActivity,
  type HouseholdExpense,
  type HouseholdMember,
  type ImportBatch,
  type HouseholdRole,
  type HouseholdSettleMode,
  type HouseholdSettlement,
  type Ledger,
  type NotificationPreferences,
  type RecurringOccurrenceRecord,
  type RecurringPreferences,
  type RecurringSchedule,
  type SavingsGoal,
  type Transaction,
  type TransactionRule,
  type UserSettings,
} from "./domain.ts";
import type { HouseholdBalances } from "./sharedExpenses.ts";
import {
  DEFAULT_CURRENCY,
  isValidFxSource,
  isValidFxStatus,
  normalizeCurrencyCode,
} from "./currency.ts";
import { normalizeSplits, normalizeTags } from "./enrichment.ts";
import type {
  NetWorthAccountInclusion,
  NetWorthItem,
  NetWorthSnapshot,
} from "./netWorth.ts";
import type { LoanPayoffPlan, LoanPayoffPlanDraft } from "./loanPayoff.ts";
import type { MetalHolding, MetalHoldingDraft } from "./metalHoldings.ts";
import type { ZewarLinkAction, ZewarLinkStatus } from "./zewarLink.ts";
import type { ApiKeysBackend } from "./apiKeys.ts";
import type { NetWorthPlanningData } from "./netWorthPlanningStore.ts";
import type { WorkspaceSection } from "./workspaceData.ts";
import type { KeysetProgress } from "./keysetPages.ts";
import type { CategoryMovePreview } from "./categoryMovePreview.ts";

/** How far the first workspace read has got, for the loading screen. */
export type WorkspaceCoreProgress = { transactions: KeysetProgress };
import type { UserProfile } from "./userProfile.ts";
import type { LearnedTemplate } from "./sms/types.ts";
import { parseOnboardingState } from "./onboarding/onboardingState.ts";

export type BackendKind = "pocketbase" | "supabase";
export type MfaMethod = "email_otp" | "totp";

export interface Session {
  token: string;
  refreshToken?: string;
  user: {
    id: string;
    email: string;
    verified?: boolean;
    mfaEnabled?: boolean;
    displayName?: string;
    bio?: string;
    avatarUrl?: string;
    avatarAccent?: string;
  };
}

export interface TotpEnrollment {
  factorId: string;
  qrCode: string;
  secret: string;
  uri: string;
}

export type Table =
  | "accounts"
  | "categories"
  | "transactions"
  | "recurring"
  | "recurring_occurrences"
  | "recurring_prefs"
  | "user_settings"
  | "csv_presets"
  | "budgets"
  | "goals"
  | "goal_contributions"
  | "ml_settings"
  | "ml_examples"
  | "rules"
  | "notification_prefs"
  | "notification_log"
  | "capture_tokens"
  | "captured_alerts"
  | "net_worth_items"
  | "net_worth_snapshots"
  | "push_subscriptions"
  | "households"
  | "household_members"
  | "import_batches";

export type ExpenseSharesInput =
  | { people: string[] }
  | { amounts: Record<string, number> };

export interface SettleHouseholdInput {
  householdId: string;
  amount: number;
  currency?: string;
  /** reimburse: who is paid back (default you). split: who is paid. */
  toUser?: string | null;
  /** split: who pays (default you). */
  fromUser?: string | null;
  /** The paying account this settles, for a per-account settle-up. */
  forAccountId?: string | null;
  /** Also record a transfer between these accounts. */
  fromAccountId?: string | null;
  toAccountId?: string | null;
  date?: string;
  note?: string;
}

/** Count a transfer that's already in Activity as a household settle-up. */
export interface SettleFromTransferInput {
  householdId: string;
  transactionId: string;
  /** Minor units; defaults to what's left of the transfer. */
  amount?: number | null;
  /** split: who was paid. reimburse: who is paid back (default you). */
  toUser?: string | null;
  note?: string;
}

export interface PushSubscriptionRecord {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent?: string;
  created_at_iso?: string;
}

export interface CsvPresetRecord {
  id: string;
  name: string;
  name_key: string;
  config: unknown;
}

export type SavedRecurringPreferences = RecurringPreferences & { id: string };
export type SavedNotificationPreferences = NotificationPreferences & {
  id: string;
};
export type SavedUserSettings = UserSettings & { id: string };

export interface NotificationLogRecord {
  id: string;
  dedup_key: string;
  channel: string;
  event_type: string;
  period_key: string;
  subject?: string;
  sent_at?: string;
}

/** AI suggestion settings and correction log (see src/ledger/learning.ts). */
export interface MlSettingsRecord {
  id: string;
  learn_consent: boolean;
  share_consent?: boolean;
  consent_version: string;
  consent_at: string;
  category_map: unknown;
}

export interface MlExampleRecord {
  id: string;
  merchant_text: string;
  payee: string;
  amount: number;
  category_id: string | null;
  source: "sms" | "csv" | "manual";
  model_version: string;
  suggested_category: string;
  accepted: boolean;
  created?: string;
}

export type RecordTypes = {
  accounts: Account;
  categories: Category;
  transactions: Transaction;
  recurring: RecurringSchedule;
  recurring_occurrences: RecurringOccurrenceRecord;
  recurring_prefs: SavedRecurringPreferences;
  user_settings: SavedUserSettings;
  csv_presets: CsvPresetRecord;
  budgets: Budget;
  goals: SavingsGoal;
  goal_contributions: GoalContribution;
  ml_settings: MlSettingsRecord;
  ml_examples: MlExampleRecord;
  rules: TransactionRule;
  notification_prefs: SavedNotificationPreferences;
  notification_log: NotificationLogRecord;
  capture_tokens: CaptureTokenInfo;
  captured_alerts: CapturedAlert;
  net_worth_items: NetWorthItem;
  net_worth_snapshots: NetWorthSnapshot;
  push_subscriptions: PushSubscriptionRecord;
  households: Household;
  household_members: HouseholdMember;
  import_batches: ImportBatch;
};

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const IMPORT_BATCH_SIZE = 100;

/** A backend error response, keeping the status and field codes for callers. */
export class BackendError extends Error {
  readonly status: number;
  readonly fields: Record<string, { code?: string; message?: string }>;
  constructor(
    message: string,
    status: number,
    fields: Record<string, { code?: string; message?: string }> = {},
  ) {
    super(message);
    this.name = "BackendError";
    this.status = status;
    this.fields = fields;
  }
}

export class MissingCollectionError extends BackendError {}

/** The server could not be reached (offline, DNS, timeout). Nothing was confirmed. */
export class NetworkError extends Error {
  constructor(message = "Could not reach the server. Check the connection and try again.") {
    super(message);
    this.name = "NetworkError";
  }
}

/** True for errors that mean "no connection", not "the server said no". */
export function isNetworkError(e: unknown): boolean {
  if (e instanceof NetworkError) return true;
  if (e instanceof BackendError) return e.status === 0;
  const message = e instanceof Error ? e.message : String(e ?? "");
  return /Failed to fetch|NetworkError|fetch failed|Load failed|Could not reach|ERR_INTERNET|network request failed/i.test(
    message,
  );
}

/** A row as the offline sync layer reads it: the record plus its server timestamp. */
export type SyncRow = Record<string, unknown> & { id: string; updated?: string };

/** One deletion the server recorded, so other devices can drop the row too. */
export type SyncTombstone = { table_name: string; row_id: string; deleted_at: string };

/**
 * Low-level reads and writes the offline layer needs. Only the Supabase client
 * offers them; without them the app works online-only as before.
 */
export interface SyncSource {
  /**
   * Rows of `table` changed at or after `since` (ISO time), ordered by
   * (updated, id), at most `limit`; with `after`, only rows past that position.
   */
  syncChangedRows(
    table: Table,
    since: string,
    limit: number,
    after?: { updated: string; id: string },
  ): Promise<SyncRow[]>;
  /** Every row of `table`, read in keyset pages. */
  syncAllRows(table: Table): Promise<SyncRow[]>;
  /** Every visible id of `table`, without row data. */
  syncIds(table: Table): Promise<string[]>;
  /** Rows by id (missing or hidden ids are left out). */
  syncRowsById(table: Table, ids: string[]): Promise<SyncRow[]>;
  /** Deletions at or after `since`; `null` when the server has no tombstone table yet. */
  syncTombstones(since: string): Promise<SyncTombstone[] | null>;
  /** The newest tombstone time, or null when there are none (or no table). */
  syncLatestTombstone(): Promise<string | null>;
  /** Insert a row with a client-made id. Returns the stored row. */
  syncInsert(table: Table, id: string, value: Record<string, unknown>): Promise<SyncRow>;
  /**
   * Update only if the row's `updated` still equals `expectedUpdated`.
   * Returns the stored row, or null when it changed meanwhile (or is gone).
   */
  syncUpdateIfUnchanged(
    table: Table,
    id: string,
    patch: Record<string, unknown>,
    expectedUpdated: string,
  ): Promise<SyncRow | null>;
  /** Delete only if unchanged since `expectedUpdated`. True when deleted (or already gone). */
  syncDeleteIfUnchanged(table: Table, id: string, expectedUpdated: string | null): Promise<boolean>;
}

export class MfaRequiredError extends BackendError {
  readonly mfaId: string;
  readonly method: MfaMethod;
  readonly factorId?: string;
  readonly challengeId?: string;
  readonly email?: string;
  constructor(
    mfaId: string,
    message = "Multi-factor authentication required.",
    options?: {
      method?: MfaMethod;
      factorId?: string;
      challengeId?: string;
      email?: string;
    },
  ) {
    super(message, 401);
    this.name = "MfaRequiredError";
    this.mfaId = mfaId;
    this.method = options?.method ?? "email_otp";
    this.factorId = options?.factorId;
    this.challengeId = options?.challengeId;
    this.email = options?.email;
  }
}

/** Public contract implemented by both PocketBaseBackend and SupabaseBackend. */
export interface QadrBackend {
  readonly kind: BackendKind;
  readonly mfaMethod: MfaMethod;
  readonly url: string;
  supportsRecurringTransfers?(): Promise<boolean>;
  supportsLoanExpenseHistory?(): Promise<boolean>;
  supportsAccountLoanClassification?(): Promise<boolean>;
  subscribe(listener: (session: Session | null) => void): () => void;
  signOut(): void;
  getSession(): Promise<Session | null>;
  googleEnabled(): Promise<boolean>;
  signInWithGoogle(): Promise<Session | null>;
  signIn(email: string, password: string): Promise<Session>;
  requestOtp(email: string): Promise<{ otpId: string }>;
  verifyMfaOtp(mfaId: string, otpId: string, code: string): Promise<Session>;
  enrollTotpMfa?(): Promise<TotpEnrollment>;
  verifyTotpEnrollment?(factorId: string, code: string): Promise<Session>;
  verifyMfaTotp?(
    factorId: string,
    challengeId: string,
    code: string,
  ): Promise<Session>;
  disableTotpMfa?(): Promise<Session>;
  requestPasswordReset(email: string): Promise<void>;
  confirmPasswordReset(
    token: string,
    password: string,
    passwordConfirm: string,
  ): Promise<void>;
  requestVerification(email: string): Promise<void>;
  confirmVerification(token: string): Promise<void>;
  changePassword(
    oldPassword: string,
    password: string,
    passwordConfirm: string,
  ): Promise<void>;
  requestEmailChange(newEmail: string): Promise<void>;
  confirmEmailChange(token: string, password: string): Promise<void>;
  setMfaEnabled(enabled: boolean): Promise<Session>;
  signOutEverywhere(): Promise<void>;
  signUp(
    email: string,
    password: string,
  ): Promise<{ session: Session | null; verificationRequired: boolean }>;
  list<K extends "ml_settings" | "ml_examples" | "import_batches">(
    table: K,
  ): Promise<RecordTypes[K][]>;
  listCsvPresets(): Promise<CsvPresetRecord[]>;
  probeCollection(table: Table): Promise<boolean>;
  load(): Promise<Ledger>;
  /** Optional phased reads; clients without both methods use the complete read. */
  loadWorkspaceCore?(
    onProgress?: (progress: WorkspaceCoreProgress) => void,
  ): Promise<Ledger>;
  loadWorkspaceSection?(section: WorkspaceSection): Promise<Partial<Ledger>>;
  save<K extends Table>(
    table: K,
    value: Record<string, unknown>,
    id?: string,
  ): Promise<RecordTypes[K]>;
  contributeGoal(
    goalId: string,
    body: Record<string, unknown>,
  ): Promise<{
    goal: SavingsGoal;
    contribution: GoalContribution;
    transaction: Transaction | null;
  }>;
  removeGoalContribution(id: string): Promise<SavingsGoal>;
  importCapturedAlert(
    id: string,
    transaction: Record<string, unknown>,
  ): Promise<Transaction>;
  saveNetWorthItemAtomic(
    draft: Record<string, unknown>,
    id: string | undefined,
    operationKey: string,
  ): Promise<{ item: NetWorthItem; snapshots: NetWorthSnapshot[] }>;
  saveNetWorthValuationAtomic(
    itemId: string,
    value: number,
    date: string,
    notes: string,
    operationKey: string,
  ): Promise<{ item: NetWorthItem; snapshots: NetWorthSnapshot[] }>;
  deleteNetWorthSnapshotAtomic(
    id: string,
  ): Promise<{ item: NetWorthItem; snapshots: NetWorthSnapshot[] }>;
  loadNetWorthPlanning?(): Promise<NetWorthPlanningData>;
  saveNetWorthAccountInclusion?(
    accountId: string,
    include: boolean,
  ): Promise<NetWorthAccountInclusion>;
  saveLoanPayoffPlan?(draft: LoanPayoffPlanDraft): Promise<LoanPayoffPlan>;
  deleteLoanPayoffPlan?(accountId: string): Promise<void>;
  /** Metal by weight on a Net Worth item. Absent where the backend can't store it. */
  saveMetalHolding?(draft: MetalHoldingDraft): Promise<MetalHolding>;
  deleteMetalHolding?(itemId: string): Promise<void>;
  /** Connect Zewar, through the zewar-link Edge Function. Absent where there is none. */
  zewarLink?(request: ZewarLinkAction): Promise<ZewarLinkStatus & { moved?: string[] }>;
  /** Keys a person makes so their own programs can read their data. Absent where there is no API. */
  apiKeys?: ApiKeysBackend;
  saveTransactionWithReceipt(
    value: Record<string, unknown>,
    id?: string,
    receiptFile?: File | null,
    removeReceipt?: boolean,
  ): Promise<Transaction>;
  getReceiptBlob(txId: string, filename: string): Promise<Blob>;
  getReceiptBlobUrl(txId: string, filename: string): Promise<string>;
  updateTransactions(
    values: Transaction[],
    progress: (saved: number, records: Transaction[]) => void,
    shouldContinue?: () => boolean,
  ): Promise<void>;
  createMany<K extends Table>(
    table: K,
    values: Omit<RecordTypes[K], "id">[],
    progress: (saved: number, records: RecordTypes[K][]) => void,
    shouldContinue?: () => boolean,
    confirmExistingSms?: boolean,
  ): Promise<void>;
  deleteAccount(progress?: (step: string) => void): Promise<void>;
  removeMany(
    table: Table,
    ids: string[],
    progress?: (deleted: string[]) => void,
  ): Promise<void>;
  remove(table: Table, id: string): Promise<void>;
  loadNotificationPrefs(): Promise<{
    prefs: NotificationPreferences;
    supported: boolean;
  }>;
  saveNotificationPrefs(
    prefs: NotificationPreferences,
  ): Promise<NotificationPreferences>;
  sendTestNotificationEmail(): Promise<{ ok: boolean; message: string }>;
  loadPushSubscriptions(): Promise<{
    subscriptions: PushSubscriptionRecord[];
    supported: boolean;
  }>;
  savePushSubscription(
    sub: Omit<PushSubscriptionRecord, "id">,
  ): Promise<PushSubscriptionRecord>;
  deletePushSubscription(id: string): Promise<void>;
  sendTestPushNotification(): Promise<{ ok: boolean; message: string }>;
  loadCaptureToken(): Promise<{
    token: CaptureTokenInfo | null;
    supported: boolean;
  }>;
  rotateCaptureToken(): Promise<{
    id: string;
    token: string;
    token_preview: string;
    enabled: boolean;
    default_account_id: string | null;
  }>;
  updateCaptureTokenSettings(
    id: string,
    patch: { enabled?: boolean; default_account_id?: string | null },
  ): Promise<CaptureTokenInfo>;
  hasCapturedAlertHash?(hash: string): Promise<boolean>;
  loadCapturedAlerts(): Promise<{
    alerts: CapturedAlert[];
    supported: boolean;
  }>;
  createCapturedAlert(
    alert: Omit<CapturedAlert, "id">,
  ): Promise<CapturedAlert>;
  createCapturedAlertsMany?(
    alerts: Omit<CapturedAlert, "id">[],
    onProgress?: (done: number, total: number) => void,
  ): Promise<CapturedAlert[]>;
  updateCapturedAlertStatus(
    id: string,
    status: CaptureAlertStatus,
  ): Promise<CapturedAlert>;
  updateCapturedAlertsStatusMany?(
    ids: string[],
    status: CaptureAlertStatus,
  ): Promise<void>;
  deleteCapturedAlert(id: string): Promise<void>;
  loadLearnedTemplates?(): Promise<{
    templates: LearnedTemplate[];
    supported: boolean;
  }>;
  deleteLearnedTemplateRemote?(id: string): Promise<void>;
  loadEncryptedSmsClusters?(): Promise<{
    clusters: EncryptedSmsClusterRecord[];
    supported: boolean;
  }>;
  upsertEncryptedSmsClusters?(
    clusters: Omit<EncryptedSmsClusterRecord, "id">[],
  ): Promise<EncryptedSmsClusterRecord[]>;
  deleteEncryptedSmsCluster?(id: string): Promise<void>;
  loadHouseholds(): Promise<{
    households: Household[];
    members: HouseholdMember[];
    supported: boolean;
  }>;
  createHousehold(name: string): Promise<{
    household: Household;
    member: HouseholdMember;
  }>;
  createHouseholdInvite(
    householdId: string,
    role?: HouseholdRole,
    inviteEmail?: string,
  ): Promise<HouseholdMember>;
  joinHouseholdByCode(inviteCode: string): Promise<{
    household: Household;
    member: HouseholdMember;
  }>;
  /** Leave; the last owner names a successor when other members remain. */
  leaveHousehold(
    householdId: string,
    successorMemberId?: string,
    /** Leave even though money is still owed; the balance stays on record. */
    keepBalance?: boolean,
  ): Promise<void>;
  removeHouseholdMember(memberId: string, keepBalance?: boolean): Promise<void>;
  /** Delete a household others are still in: takes its name, and every
   * owner's agreement when there are several. Not every server supports it. */
  deleteHousehold?(
    householdId: string,
    confirmName: string,
  ): Promise<{ deleted: boolean; waitingFor: string[] }>;
  /** Owners who asked to delete a household and are waiting for the others. */
  loadHouseholdDeleteRequests?(): Promise<HouseholdDeleteRequest[]>;
  cancelHouseholdDelete?(householdId: string): Promise<void>;
  /** Change a member's role (owners only). Not every server supports it. */
  setHouseholdMemberRole?(
    memberId: string,
    role: HouseholdRole,
  ): Promise<HouseholdMember>;
  shareAccountWithHousehold(
    accountId: string,
    householdId: string | null,
  ): Promise<Account>;
  loadOwnedCategories?(householdId: string): Promise<{
    enabled: boolean;
    can_write: boolean;
    can_assign_expenses?: boolean;
    can_attribute_personal_expenses?: boolean;
    categories: Category[];
  } | null>;
  assignOwnedExpenseCategory?(householdId: string, transactionId: string, categoryId: string | null): Promise<Transaction>;
  attributePersonalExpense?(
    transactionId: string,
    householdId: string | null,
    categoryId: string | null,
    shareAmount?: number | null,
  ): Promise<Transaction>;
  createPersonalAttributedExpense?(input: {
    householdId: string;
    categoryId: string;
    accountId: string;
    amount: number;
    date: string;
    payee?: string;
    notes?: string;
    shareAmount?: number | null;
    tags?: string[];
    originalAmount?: number;
    originalCurrency?: string;
    fxRate?: number;
    fxRateDate?: string | null;
    fxSource?: string;
    fxStatus?: string;
  }): Promise<Transaction>;
  saveOwnedCategory?(householdId: string, name: string, id?: string): Promise<Category>;
  applyCategoryBatch?(items: Array<{ id: string; name?: string; description?: string; color?: string }>,
    move?: { destination: string | null; takeLinked?: boolean }): Promise<void>;
  /** Null when the server is too old to move categories with their links. */
  previewCategoryMove?(ids: string[], destination: string): Promise<CategoryMovePreview | null>;
  moveWorkspaceBudget?(id: string, destination: string | null, categoryId: string): Promise<void>;
  canRoundTripPortableBackup?(): Promise<boolean>;
  loadOwnedBudgets?(householdId: string): Promise<{
    enabled: boolean;
    can_write: boolean;
    currency: string;
    categories: Category[];
    budgets: Budget[];
  } | null>;
  saveOwnedBudget?(householdId: string, currency: string, value: Omit<Budget, "id">, id?: string): Promise<Budget>;
  /** Removes one household-owned budget. Needs migration 20261219000300. */
  deleteOwnedBudget?(householdId: string, id: string): Promise<void>;
  /** Saves manual positions for household-owned budgets. Needs migration 20261219000300. */
  orderOwnedBudgets?(householdId: string, updates: { id: string; sort_order: number }[]): Promise<void>;
  shareBudgetWithHousehold(
    budgetId: string,
    householdId: string | null,
  ): Promise<Budget>;
  /** Turn a shared-in account into one the household owns. */
  giveAccountToHousehold?(accountId: string): Promise<Account>;
  /** Shared expenses and settle-ups of the households you belong to. */
  loadSharedExpenses?(): Promise<{
    expenses: HouseholdExpense[];
    settlements: HouseholdSettlement[];
    /** Former members (servers with departure records). */
    departures?: HouseholdDeparture[];
    supported: boolean;
  }>;
  /** Who owes whom, worked out by the server in the household currency. */
  loadHouseholdBalances?(householdId: string): Promise<HouseholdBalances | null>;
  /** The household's recent activity, newest first; null when the server lacks it. */
  loadHouseholdActivity?(householdId: string): Promise<HouseholdActivity[] | null>;
  settleHousehold?(input: SettleHouseholdInput): Promise<HouseholdSettlement>;
  /** Link an existing transfer as a settle-up. Needs migration 20261224000100. */
  settleHouseholdFromTransfer?(input: SettleFromTransferInput): Promise<HouseholdSettlement>;
  /** Undo a settle-up; its transfer stays unless removeTransfer is set. */
  deleteHouseholdSettlement?(id: string, removeTransfer?: boolean): Promise<void>;
  /**
   * Choose who shares one expense: some people (split by the household's
   * weights among them), fixed amounts in minor units, or null for the
   * household's usual split.
   */
  setHouseholdExpenseShares?(
    expenseId: string,
    shares: ExpenseSharesInput | null,
  ): Promise<void>;
  /**
   * Change a household's currency (owners). `from` is the currency the owner
   * saw; budgets the household owns are converted at `rate` (new per old).
   */
  setHouseholdCurrency?(
    householdId: string,
    from: string,
    to: string,
    rate: number | null,
  ): Promise<Household>;
  /** Change a household's settle mode (owners). */
  setHouseholdSettleMode?(
    householdId: string,
    mode: HouseholdSettleMode,
  ): Promise<Household>;
  loadUserSettings?(): Promise<{
    settings: UserSettings;
    supported: boolean;
  }>;
  saveUserSettings?(settings: UserSettings): Promise<UserSettings>;
  loadUserProfile?(): Promise<UserProfile | null>;
  saveUserProfile?(
    profile: UserProfile,
  ): Promise<{ profile: UserProfile; syncedAvatar: boolean }>;
  fetchFxRate?(
    from: string,
    to: string,
    date: string,
  ): Promise<{ rate: number; rate_date: string; provider: string } | null>;
}

const MAX_DISMISSED_KEYS = 400;

export function parseDismissedKeys(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return [
      ...new Set(raw.filter((v): v is string => typeof v === "string" && !!v)),
    ].slice(-MAX_DISMISSED_KEYS);
  }
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return [
          ...new Set(
            parsed.filter((v): v is string => typeof v === "string" && !!v),
          ),
        ].slice(-MAX_DISMISSED_KEYS);
      }
    } catch {
      return [];
    }
  }
  return [];
}

export function serializeDismissedKeys(raw: unknown): string {
  const list = parseDismissedKeys(raw);
  let encoded = JSON.stringify(list);
  while (encoded.length > 19500 && list.length > 0) {
    list.shift();
    encoded = JSON.stringify(list);
  }
  return encoded;
}

export function validateBackendOrigin(url: string, label: string): string {
  const parsed = new URL(url);
  if (
    parsed.protocol !== "https:" &&
    !(
      parsed.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(parsed.hostname)
    )
  ) {
    throw new Error(`${label} must use HTTPS.`);
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error(
      `Use the public ${label} origin without credentials or query parameters.`,
    );
  }
  return parsed.href.replace(/\/$/, "");
}

export type ResolvedBackendConfig =
  | { kind: "pocketbase"; url: string }
  | { kind: "supabase"; url: string; anonKey: string }
  | null;

export interface BackendEnv {
  VITE_BACKEND?: string;
  VITE_POCKETBASE_URL?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
}

/**
 * Resolves which backend implementation to instantiate from Vite env vars.
 * Uses `VITE_BACKEND` when specified, otherwise picks PocketBase if `VITE_POCKETBASE_URL`
 * is set, or Supabase if `VITE_SUPABASE_URL` and a publishable/anon key are set.
 */
export function resolveBackendConfig(env: BackendEnv): ResolvedBackendConfig {
  const requested = (env.VITE_BACKEND ?? "").trim().toLowerCase();
  const supabaseUrl = env.VITE_SUPABASE_URL?.trim();
  const supabaseKey =
    env.VITE_SUPABASE_ANON_KEY?.trim() ||
    env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
  const pocketbaseUrl = env.VITE_POCKETBASE_URL?.trim();

  if (requested === "supabase") {
    if (!supabaseUrl || !supabaseKey) return null;
    return { kind: "supabase", url: supabaseUrl, anonKey: supabaseKey };
  }
  if (requested === "pocketbase") {
    if (!pocketbaseUrl) return null;
    return { kind: "pocketbase", url: pocketbaseUrl };
  }
  if (pocketbaseUrl) {
    return { kind: "pocketbase", url: pocketbaseUrl };
  }
  if (supabaseUrl && supabaseKey) {
    return { kind: "supabase", url: supabaseUrl, anonKey: supabaseKey };
  }
  return null;
}

/**
 * Normalizes a raw row from PocketBase (empty strings for missing fields)
 * or Postgres/Supabase (NULL for missing fields) into Qadr domain types.
 */
export function normalizeRecord<K extends Table>(
  table: K,
  record: RecordTypes[K],
): RecordTypes[K] {
  if (
    table === "accounts" ||
    table === "categories" ||
    table === "transactions" ||
    table === "budgets"
  ) {
    const raw = (record as { sort_order?: unknown }).sort_order;
    const order = raw == null || raw === "" ? NaN : Number(raw);
    if (!Number.isFinite(order)) {
      if ("sort_order" in (record as object)) {
        record = { ...record };
        delete (record as { sort_order?: unknown }).sort_order;
      }
    } else if (order !== raw) {
      record = { ...record, sort_order: order };
    }
  }
  if (table === "accounts") {
    const acc = { ...(record as Account) };
    if (acc.opening_balance != null) {
      acc.opening_balance = Math.trunc(Number(acc.opening_balance));
    }
    if (acc.emoji == null) {
      delete acc.emoji;
    }
    if (acc.off_budget === true) acc.off_budget = true;
    else delete acc.off_budget;
    // A false value still advertises the additive loan column to the editor.
    if (typeof acc.is_loan !== "boolean") delete acc.is_loan;
    if (acc.household_owned === true && acc.household_id) {
      acc.household_owned = true;
    } else {
      delete acc.household_owned;
    }
    if (acc.currency && acc.currency.trim()) {
      acc.currency = acc.currency.trim().toUpperCase();
    } else {
      delete acc.currency;
    }
    for (const key of [
      "credit_limit",
      "statement_day",
      "payment_due_day",
      "apr_bps",
      "minimum_payment",
    ] as const) {
      const val = acc[key];
      if (val != null && Number.isFinite(Number(val)) && Number(val) > 0) {
        acc[key] = Math.trunc(Number(val));
      } else {
        delete acc[key];
      }
    }
    if (acc.household_id && String(acc.household_id).trim()) {
      acc.household_id = String(acc.household_id).trim();
    } else {
      delete acc.household_id;
    }
    if (acc.share_name_with_household === true) {
      acc.share_name_with_household = true;
    } else {
      delete acc.share_name_with_household;
    }
    return acc as RecordTypes[K];
  }
  if (table === "categories") {
    const cat = { ...(record as Category) };
    cat.description = cat.description ?? "";
    if (cat.emoji == null) {
      delete cat.emoji;
    }
    if (cat.household_id && String(cat.household_id).trim()) {
      cat.household_id = String(cat.household_id).trim();
    } else {
      delete cat.household_id;
    }
    if (
      (cat.share_mode === "always" || cat.share_mode === "ask") &&
      cat.share_household_id
    ) {
      const pct = Math.trunc(Number(cat.share_percent));
      cat.share_percent = pct >= 1 && pct <= 100 ? pct : 100;
      cat.share_account_ids = Array.isArray(cat.share_account_ids)
        ? cat.share_account_ids.filter(
            (id): id is string => typeof id === "string" && !!id,
          )
        : [];
    } else {
      delete cat.share_mode;
      delete cat.share_household_id;
      delete cat.share_percent;
      delete cat.share_account_ids;
    }
    return cat as RecordTypes[K];
  }
  if (table === "transactions") {
    const tx = { ...(record as Transaction) };
    const tags = normalizeTags(tx.tags);
    const splits = normalizeSplits(tx.splits);
    const rawOrigCurr =
      typeof tx.original_currency === "string"
        ? tx.original_currency.trim().toUpperCase()
        : "";
    if (!rawOrigCurr) {
      delete tx.original_currency;
      delete tx.original_amount;
      delete tx.fx_rate;
    } else {
      tx.original_currency = rawOrigCurr;
      if (tx.original_amount != null && Number.isFinite(Number(tx.original_amount))) {
        tx.original_amount = Math.trunc(Number(tx.original_amount));
      } else {
        delete tx.original_amount;
      }
      if (tx.fx_rate != null && Number.isFinite(Number(tx.fx_rate)) && Number(tx.fx_rate) > 0) {
        tx.fx_rate = Number(tx.fx_rate);
      } else {
        delete tx.fx_rate;
      }
    }
    if (typeof tx.fx_rate_date === "string" && tx.fx_rate_date.trim()) {
      tx.fx_rate_date = tx.fx_rate_date.trim().slice(0, 10);
    } else {
      delete tx.fx_rate_date;
    }
    if (!isValidFxSource(tx.fx_source)) {
      delete tx.fx_source;
    }
    if (!isValidFxStatus(tx.fx_status)) {
      delete tx.fx_status;
    }
    if (
      tx.to_amount != null &&
      Number.isFinite(Number(tx.to_amount)) &&
      Number(tx.to_amount) >= 0
    ) {
      tx.to_amount = Math.trunc(Number(tx.to_amount));
    } else {
      delete tx.to_amount;
    }
    if (tx.share_household_id && String(tx.share_household_id).trim()) {
      tx.share_household_id = String(tx.share_household_id).trim();
      const share = Number(tx.share_amount);
      if (Number.isFinite(share) && share > 0) tx.share_amount = Math.trunc(share);
      else delete tx.share_amount;
    } else {
      delete tx.share_household_id;
      delete tx.share_amount;
    }
    if (tx.share_opt_out === true) tx.share_opt_out = true;
    else delete tx.share_opt_out;
    const receipt = tx.receipt ? String(tx.receipt) : undefined;
    delete tx.receipt;
    return {
      ...tx,
      amount: Math.trunc(Number(tx.amount ?? 0)),
      payee: tx.payee ?? "",
      notes: tx.notes ?? "",
      to_account_id: tx.to_account_id || null,
      category_id: tx.category_id || null,
      ...(tags.length ? { tags } : { tags: [] }),
      ...(splits.length ? { splits } : { splits: [] }),
      ...(receipt ? { receipt } : {}),
    } as RecordTypes[K];
  }
  if (table === "rules") {
    const r = record as TransactionRule;
    const tags = normalizeTags(r.add_tags);
    return {
      id: r.id,
      name: String(r.name ?? ""),
      enabled: Boolean(r.enabled),
      priority: Number.isFinite(Number(r.priority))
        ? Math.trunc(Number(r.priority))
        : 100,
      match_field:
        r.match_field === "payee" || r.match_field === "notes"
          ? r.match_field
          : "either",
      match_type:
        r.match_type === "starts_with" ||
        r.match_type === "exact" ||
        r.match_type === "regex"
          ? r.match_type
          : "contains",
      pattern: String(r.pattern ?? ""),
      min_amount:
        r.min_amount != null && Number(r.min_amount) > 0
          ? Math.trunc(Number(r.min_amount))
          : null,
      max_amount:
        r.max_amount != null && Number(r.max_amount) > 0
          ? Math.trunc(Number(r.max_amount))
          : null,
      set_category_id: r.set_category_id || null,
      add_tags: tags,
      set_payee: r.set_payee ? String(r.set_payee) : "",
    } as RecordTypes[K];
  }
  if (table === "recurring") {
    const r = record as RecurringSchedule;
    const currency =
      typeof r.currency === "string" && r.currency.trim()
        ? normalizeCurrencyCode(r.currency)
        : undefined;
    return {
      ...r,
      amount: Math.trunc(Number(r.amount ?? 0)),
      ...(currency ? { currency } : {}),
      notes: r.notes ?? "",
      ...(r.type === "transfer" ? { to_account_id: r.to_account_id || null } : {}),
      category_id: r.category_id || null,
      end_date: r.end_date || null,
    } as RecordTypes[K];
  }
  if (table === "recurring_occurrences") {
    const occ = record as RecurringOccurrenceRecord & {
      match_source?: string | null;
      match_reason?: string | null;
    };
    const normalized: RecurringOccurrenceRecord = {
      id: occ.id,
      recurring_id: occ.recurring_id,
      occurrence_date: occ.occurrence_date,
      transaction_id: occ.transaction_id,
    };
    if (occ.match_source === "auto" || occ.match_source === "manual") {
      normalized.match_source = occ.match_source;
    }
    if (occ.match_reason) {
      normalized.match_reason = String(occ.match_reason);
    }
    return normalized as RecordTypes[K];
  }
  if (table === "ml_settings") {
    const s = record as MlSettingsRecord;
    return {
      ...s,
      learn_consent: Boolean(s.learn_consent),
      consent_version: s.consent_version ?? "",
      consent_at: s.consent_at ?? "",
    } as RecordTypes[K];
  }
  if (table === "ml_examples") {
    const e = record as MlExampleRecord;
    return {
      ...e,
      amount: Math.trunc(Number(e.amount ?? 0)),
      payee: e.payee ?? "",
      model_version: e.model_version ?? "",
      suggested_category: e.suggested_category ?? "",
      category_id: e.category_id || null,
    } as RecordTypes[K];
  }
  if (table === "budgets") {
    const b = record as Budget;
    return {
      id: b.id,
      category_id: b.category_id,
      amount: Math.trunc(Number(b.amount ?? 0)),
      start_month: b.start_month,
      end_month: b.end_month || null,
      ...(b.household_id ? { household_id: b.household_id } : {}),
      ...(typeof b.sort_order === "number" ? { sort_order: b.sort_order } : {}),
      // A false value still tells the editor the rollover column exists.
      ...(typeof b.rollover === "boolean" ? { rollover: b.rollover } : {}),
    } as RecordTypes[K];
  }
  if (table === "household_members") {
    const m = record as HouseholdMember;
    return {
      id: m.id,
      household_id: m.household_id,
      user_id: m.user_id || null,
      role: m.role === "owner" || m.role === "viewer" ? m.role : "editor",
      status: m.status === "pending" ? "pending" : "active",
      invite_code: m.invite_code || undefined,
      member_email: m.member_email || undefined,
      ...(m.invited_by ? { invited_by: m.invited_by } : {}),
      ...(m.invite_expires_at
        ? { invite_expires_at: m.invite_expires_at }
        : {}),
      ...(m.invite_email ? { invite_email: m.invite_email } : {}),
      ...(m.joined_at ? { joined_at: m.joined_at } : {}),
    } as RecordTypes[K];
  }
  if (table === "goals") {
    const g = record as SavingsGoal;
    return {
      id: g.id,
      name: g.name,
      target_amount: Math.trunc(Number(g.target_amount ?? 0)),
      current_amount: Math.trunc(Number(g.current_amount ?? 0)),
      target_date: g.target_date || null,
      account_id: g.account_id || null,
      ...(g.recurring_schedule_id
        ? { recurring_schedule_id: g.recurring_schedule_id }
        : {}),
      color: g.color || "#1d5b48",
      emoji: g.emoji || undefined,
      kind: g.kind === "sinking_fund" ? "sinking_fund" : "savings",
      status:
        g.status === "completed" || g.status === "paused" ? g.status : "active",
      notes: g.notes ?? "",
    } as RecordTypes[K];
  }
  if (table === "goal_contributions") {
    const c = record as GoalContribution;
    return {
      id: c.id,
      goal_id: c.goal_id,
      amount: Math.trunc(Number(c.amount ?? 0)),
      date: c.date,
      transaction_id: c.transaction_id || null,
      notes: c.notes ?? "",
    } as RecordTypes[K];
  }
  if (table === "recurring_prefs") {
    const pref = record as {
      id: string;
      auto_detect?: string;
      auto_match?: string;
      dismissed_keys?: unknown;
    };
    return {
      id: pref.id,
      auto_detect: pref.auto_detect === "off" ? "off" : "on",
      auto_match:
        pref.auto_match === "review" || pref.auto_match === "off"
          ? pref.auto_match
          : "auto",
      dismissed_keys: parseDismissedKeys(pref.dismissed_keys),
    } as RecordTypes[K];
  }
  if (table === "notification_prefs") {
    const p = record as Partial<SavedNotificationPreferences>;
    const validDays: readonly DigestDay[] = [
      "sun",
      "mon",
      "tue",
      "wed",
      "thu",
      "fri",
      "sat",
    ];
    const days = Number(p.upcoming_bill_days);
    return {
      id: String(p.id ?? ""),
      email_enabled: Boolean(p.email_enabled),
      upcoming_bill_enabled: Boolean(p.upcoming_bill_enabled),
      upcoming_bill_days:
        Number.isInteger(days) && days >= 1 && days <= 30 ? days : 3,
      overdue_enabled: Boolean(p.overdue_enabled),
      budget_80_enabled: Boolean(p.budget_80_enabled),
      budget_100_enabled: Boolean(p.budget_100_enabled),
      weekly_digest_enabled: Boolean(p.weekly_digest_enabled),
      digest_day: validDays.includes(p.digest_day as DigestDay)
        ? (p.digest_day as DigestDay)
        : "sun",
      timezone:
        typeof p.timezone === "string" && p.timezone.trim()
          ? p.timezone.trim()
          : "Asia/Dubai",
      channels:
        p.channels && typeof p.channels === "object"
          ? (p.channels as Record<string, boolean>)
          : { email: Boolean(p.email_enabled) },
    } as RecordTypes[K];
  }
  if (table === "push_subscriptions") {
    const s = record as Partial<PushSubscriptionRecord>;
    return {
      id: String(s.id ?? ""),
      endpoint: String(s.endpoint ?? ""),
      p256dh: String(s.p256dh ?? ""),
      auth: String(s.auth ?? ""),
      user_agent: String(s.user_agent ?? ""),
      created_at_iso: String(s.created_at_iso ?? ""),
    } as RecordTypes[K];
  }
  if (table === "capture_tokens") {
    const t = record as Partial<CaptureTokenInfo>;
    return {
      id: String(t.id ?? ""),
      token_preview: String(t.token_preview ?? ""),
      enabled: Boolean(t.enabled),
      default_account_id: t.default_account_id || null,
    } as RecordTypes[K];
  }
  if (table === "import_batches") {
    const b = record as Partial<ImportBatch>;
    const fp = b.fingerprints;
    return {
      id: String(b.id ?? ""),
      source: b.source ?? "csv",
      imported_at: String(b.imported_at ?? ""),
      included: Math.trunc(Number(b.included) || 0),
      excluded: Math.trunc(Number(b.excluded) || 0),
      duplicates: Math.trunc(Number(b.duplicates) || 0),
      fingerprints: fp && typeof fp === "object" && !Array.isArray(fp) ? fp : {},
    } as RecordTypes[K];
  }
  if (table === "captured_alerts") {
    const a = record as Partial<CapturedAlert>;
    const source =
      a.source === "sms_native"
        ? "sms_native"
        : a.source === "shortcut"
          ? "shortcut"
          : "email";
    let topSuggestions: CapturedAlert["top_suggestions"] = undefined;
    if (Array.isArray(a.top_suggestions)) {
      topSuggestions = a.top_suggestions
        .filter(
          (s): s is NonNullable<CapturedAlert["top_suggestions"]>[number] =>
            !!s &&
            typeof s === "object" &&
            typeof s.category_id === "string" &&
            typeof s.name === "string",
        )
        .map((s) => ({
          category_id: s.category_id,
          name: s.name,
          confidence: Number(s.confidence ?? 0),
        }));
    }
    return {
      id: String(a.id ?? ""),
      source,
      subject: String(a.subject ?? ""),
      raw_text: String(a.raw_text ?? ""),
      parsed_type:
        a.parsed_type === "expense" || a.parsed_type === "income"
          ? a.parsed_type
          : "unknown",
      parsed_amount: Math.trunc(Number(a.parsed_amount ?? 0)),
      parsed_date: String(a.parsed_date ?? ""),
      parsed_payee: String(a.parsed_payee ?? ""),
      parsed_notes: String(a.parsed_notes ?? ""),
      account_hint: String(a.account_hint ?? ""),
      status:
        a.status === "imported" || a.status === "dismissed"
          ? a.status
          : "pending",
      created_at_iso: String(a.created_at_iso ?? ""),
      ...(a.account_id ? { account_id: String(a.account_id) } : {}),
      ...(a.suggested_category_id
        ? { suggested_category_id: String(a.suggested_category_id) }
        : {}),
      ...(typeof a.confidence === "number" && Number.isFinite(a.confidence)
        ? { confidence: a.confidence }
        : {}),
      ...(topSuggestions?.length ? { top_suggestions: topSuggestions } : {}),
      ...(a.sms_sender ? { sms_sender: String(a.sms_sender) } : {}),
      ...(a.card_last4 ? { card_last4: String(a.card_last4) } : {}),
      ...(typeof a.parsed_currency === "string" && a.parsed_currency.trim()
        ? { parsed_currency: a.parsed_currency.trim().toUpperCase() }
        : {}),
      ...(a.parsed_original_amount != null &&
      Number.isFinite(Number(a.parsed_original_amount))
        ? { parsed_original_amount: Math.trunc(Number(a.parsed_original_amount)) }
        : {}),
      ...(a.parsed_fx_rate != null &&
      Number.isFinite(Number(a.parsed_fx_rate)) &&
      Number(a.parsed_fx_rate) > 0
        ? { parsed_fx_rate: Number(a.parsed_fx_rate) }
        : {}),
      ...(typeof a.parsed_fx_rate_date === "string" && a.parsed_fx_rate_date.trim()
        ? { parsed_fx_rate_date: a.parsed_fx_rate_date.trim().slice(0, 10) }
        : {}),
      ...(isValidFxSource(a.parsed_fx_source)
        ? { parsed_fx_source: a.parsed_fx_source }
        : {}),
      ...(isValidFxStatus(a.parsed_fx_status)
        ? { parsed_fx_status: a.parsed_fx_status }
        : {}),
      ...(Array.isArray(a.warnings) && a.warnings.length
        ? { warnings: a.warnings.map((w) => String(w)) }
        : {}),
      ...(a.sms_hash ? { sms_hash: String(a.sms_hash) } : {}),
      ...(a.batch_id ? { batch_id: String(a.batch_id) } : {}),
      ...(a.merchant_key ? { merchant_key: String(a.merchant_key) } : {}),
      ...(a.txn_type ? { txn_type: String(a.txn_type) } : {}),
    } as RecordTypes[K];
  }
  if (table === "user_settings") {
    const s = record as Partial<SavedUserSettings>;
    const mode: ConfirmForeignMode =
      s.confirm_foreign_mode === "above_threshold" ||
      s.confirm_foreign_mode === "never"
        ? s.confirm_foreign_mode
        : "always";
    const threshold = Number(s.confirm_foreign_threshold);
    const onboarding = parseOnboardingState(s.onboarding);
    return {
      id: String(s.id ?? ""),
      reporting_currency: normalizeCurrencyCode(
        s.reporting_currency ?? DEFAULT_CURRENCY,
      ),
      confirm_foreign_mode: mode,
      confirm_foreign_threshold:
        Number.isFinite(threshold) && threshold >= 0
          ? Math.trunc(threshold)
          : defaultUserSettings.confirm_foreign_threshold,
      ...(onboarding ? { onboarding } : {}),
    } as RecordTypes[K];
  }
  if (table === "net_worth_items") {
    const i = record as NetWorthItem;
    const linkedId =
      typeof i.linked_account_id === "string" && i.linked_account_id.trim()
        ? i.linked_account_id.trim()
        : null;
    return {
      id: i.id,
      name: String(i.name ?? ""),
      kind: i.kind === "liability" ? "liability" : "asset",
      category: i.category,
      current_value: Math.trunc(Number(i.current_value ?? 0)),
      as_of_date: String(i.as_of_date ?? ""),
      notes: i.notes ?? "",
      color: i.color || "#1d5b48",
      emoji: i.emoji || undefined,
      ...(linkedId ? { linked_account_id: linkedId } : {}),
      ...(i.include_in_net_worth === false ? { include_in_net_worth: false } : {}),
      ...(typeof i.zewar_id === "string" && i.zewar_id ? { zewar_id: i.zewar_id } : {}),
    } as RecordTypes[K];
  }
  if (table === "net_worth_snapshots") {
    const s = record as NetWorthSnapshot;
    return {
      id: s.id,
      item_id: s.item_id,
      value: Math.trunc(Number(s.value ?? 0)),
      date: String(s.date ?? ""),
      notes: s.notes ?? "",
      ...(s.revision !== undefined ? { revision: Number(s.revision) } : {}),
    } as RecordTypes[K];
  }
  return record;
}
