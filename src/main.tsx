import { mainCurrency, setMainCurrency } from "./currency";
import {
  attributableCategories,
  splitHouseholdRows,
  withAttributableCategories,
} from "./householdImport";
import { translateText as uiText } from "./i18n";
import type { SettleHome } from "./transferSettleUp";
import {
  WorkspacePlaceholder,
  WorkspaceDependencyDialog,
  type WorkspacePending,
} from "./WorkspacePlaceholder";
import {
  readCompleteWorkspace,
  workspacePageSections,
  workspaceSectionPage,
  type WorkspaceSection,
} from "./workspaceData";
import {
  LoadProgressBar,
  LoadProgressContext,
  combineLoadProgress,
  type LoadProgress,
} from "./LoadProgress";
import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createRoot } from "react-dom/client";
import {
  backend,
  createLearningStore,
  createPresetStore,
  nativeAuthRegistration,
  syncNativeSession,
  type Session,
} from "./client";
import { ConfirmHost } from "./ConfirmHost";
import { PageLoading, lazyComponent, preloadWhenIdle } from "./lazyComponent";
import { CrashBoundary } from "./CrashScreen";
import { MissingCollectionError, type SettleFromTransferInput } from "./backendTypes";
import { ItemMenuHost } from "./ui/ItemMenu";
import { ItemActionsContext, type ItemActionsApi } from "./itemActions";
import { AccountViewerContext } from "./accountViewer";
import {
  applyOrder,
  orderLedger,
  planMove,
  transactionsOnDay,
  type Orderable,
  type OrderUpdate,
} from "./ordering";
const BulkAddModal = lazyComponent(() => import("./BulkAddModal").then((m) => m.BulkAddModal));
import type { BulkAddKind, BulkAddPlan } from "./bulkAdd";
import { normalizeCategoryName } from "./recommendedCategories";
import { confirmDialog } from "./dialogStore";
import { QueueDock, useLeaveWarning, useQueue } from "./QueueDock";
import { TaskQueue } from "./taskQueue";
import { rebaseEdit } from "./bulk";
import { type BudgetDraft } from "./BudgetsView";
import { validateBudget } from "./budgets";
const TransactionsPanel = lazyComponent(() => import("./TransactionTable").then((m) => m.TransactionsPanel), <PageLoading />);
import type { ReportTransactionDrillThrough } from "./reportsDrillThrough";
import { useDensity } from "./density";
import { MfaRequiredError } from "./backend";
import type { PendingMfaChallenge } from "./Auth";
const Auth = lazyComponent(() => import("./Auth").then((m) => m.Auth));
import { isPublicWebEntry, WebLanding } from "./WebLanding";
import {
  type AttributedPersonalExpenseSave,
  type EditorModalState,
} from "./EditorModal";
import { budgetLedger } from "./offBudget";
import {
  SCOPE_STORAGE_KEY,
  categoriesInScope,
  isHouseholdScope,
  resolveScope,
  scopeLedger,
  transactionsInScope,
  type LedgerScope,
  type ScopeHousehold,
} from "./scope";
import {
  applyPersonalSpendingExclusion,
  findOwnedCategory,
  householdExpenseToVirtualTransaction,
  mergeDisplayCategories,
  openHouseholdExpensesInRange,
  virtualHouseholdExpenseAccount,
  type OwnedHouseholdData,
} from "./householdWorkspaces";
import { OverviewPage, type SpendingItem } from "./OverviewPage";
const AccountsPage = lazyComponent(() => import("./AccountsPage").then((m) => m.AccountsPage), <PageLoading />);
const CategoriesPage = lazyComponent(() => import("./CategoriesPage").then((m) => m.CategoriesPage), <PageLoading />);
import type { WorkspaceItemOperations } from "./WorkspaceItemEditor";
import { SchemaBanner } from "./SchemaBanner";
import { checkSchemaStatus, type SchemaStatus } from "./schemaStatus";
import { AppLockScreen } from "./AppLock";
const SecuritySettings = lazyComponent(() => import("./SecuritySettings").then((m) => m.SecuritySettings));
import {
  clearAppLock,
  loadAppLock,
  loadIdleSessionTimeout,
  shouldLockForIdle,
  shouldSignOutForIdle,
  type AppLockConfig,
  type StorageLike,
} from "./appLockState";
const BudgetsPage = lazyComponent(() => import("./BudgetsView").then((m) => m.BudgetsPage));
const RecurringPage = lazyComponent(() => import("./RecurringView").then((m) => m.RecurringPage));
const ReportsPage = lazyComponent(() => import("./ReportsPage").then((m) => m.ReportsPage));
const GoalsPage = lazyComponent(() => import("./GoalsView").then((m) => m.GoalsPage));
const NetWorthPage = lazyComponent(() => import("./NetWorthView").then((m) => m.NetWorthPage));
import type { GoalDraft } from "./GoalsView";
const GoalContributeModal = lazyComponent(() => import("./GoalsView").then((m) => m.GoalContributeModal));
const GoalEditorModal = lazyComponent(() => import("./GoalsView").then((m) => m.GoalEditorModal));
import type { NetWorthItemDraft } from "./NetWorthView";
const NetWorthItemEditorModal = lazyComponent(() => import("./NetWorthView").then((m) => m.NetWorthItemEditorModal));
const NetWorthValuationModal = lazyComponent(() => import("./NetWorthView").then((m) => m.NetWorthValuationModal));
const LoanPayoffPlanModal = lazyComponent(() => import("./LoanPayoffSection").then((m) => m.LoanPayoffPlanModal));
import {
  accountBalanceAsOf,
  type NetWorthAccountInclusion,
  type NetWorthItem,
  type NetWorthSnapshot,
} from "./netWorth";
import type { LoanPayoffPlan, LoanPayoffPlanDraft } from "./loanPayoff";
import { applyContributionAmount } from "./goals";
import { useRecurringActions } from "./useRecurringActions";
import { useDeletionActions } from "./useDeletionActions";
import { useImportAndBulk } from "./useImportAndBulk";
import type { QadrBackup, RestoreMode } from "./backup";
import { Sidebar } from "./Sidebar";
import { MobileNav } from "./MobileNav";
import { AppModals } from "./AppModals";
import { AppPageHeader, AppTopbar } from "./AppHeader";
import { householdSectionFor } from "./householdPages";
const HouseholdPage = lazyComponent(() => import("./HouseholdPage").then((m) => m.HouseholdPage), <PageLoading />);
import { pendingCapturedAlerts } from "./captureAlerts";
import { summarizeCapturedAlertQueue } from "./triageInbox";
import { saveAttributedExpense } from "./attributedExpenseSave";
import type { ImportTransaction } from "./csv";
import type {
  CapturedAlert,
  EncryptedSmsClusterRecord,
  RecurringSchedule,
} from "./domain";
import {
  platformBridge,
  type UnparsedSmsItem,
} from "./mobile/platformBridge";
import { extractCardLast4, matchSmsToLink, type SmsAccountLink, type SmsLinkAction } from "./mobile/smsLinks";
import { useNativeMobile } from "./mobile/useNativeMobile";
const LearnedTemplatesSection = lazyComponent(() => import("./LearnedTemplatesSection").then((m) => m.LearnedTemplatesSection));
import type { TeachSmsTarget } from "./TeachSmsModal";
import type { TriageTab } from "./TriageInboxPage";
const TriageInboxPage = lazyComponent(() => import("./TriageInboxPage").then((m) => m.TriageInboxPage), <PageLoading />);
const FxReviewPage = lazyComponent(() => import("./FxReviewPage").then((m) => m.FxReviewPage), <PageLoading />);
import type { LearnedTemplate } from "./sms/types";
import { isMobileApkMode } from "./mobile-ui/isMobileApkMode";
const MobileAuth = lazyComponent(() => import("./mobile-ui/MobileAuth").then((m) => m.MobileAuth));
const MobileAppShell = lazyComponent(() => import("./mobile-ui/MobileAppShell").then((m) => m.MobileAppShell));
const ProfilePage = lazyComponent(() => import("./ProfilePage").then((m) => m.ProfilePage), <PageLoading />);
import {
  emptyUserProfile,
  loadLocalProfile,
  normalizeUserProfile,
  saveLocalProfile,
  type UserProfile,
} from "./userProfile";
import {
  accountCurrency,
  balanceAsOfDate,
  defaultUserSettings,
  emptyLedger,
  errorMessage,
  hasBalanceAnchor,
  money,
  reportingCurrency,
  shiftMonth,
  today,
  validateTransaction,
  type Account,
  type Budget,
  type Category,
  type GoalContribution,
  type HouseholdExpense,
  type HouseholdSettlement,
  type HouseholdRole,
  type Ledger,
  type SavingsGoal,
  type Transaction,
  type ImportBatch,
  type TransactionRule,
  type UserSettings,
} from "./domain";
import { transactionCategoryAmounts } from "./enrichment";
import {
  CompositeRateProvider,
  EdgeFunctionRateProvider,
  FawazAhmedProvider,
  FrankfurterProvider,
  fxRateService,
} from "./fxRates";
import {
  accountCurrencyMap,
  estimatedTransactions,
  reportingTotals,
  totalNetBalanceInReporting,
  transactionCategoryAmountsInReporting,
} from "./multiCurrency";
import { validateRule } from "./rules";
import { demoLedger, emptyDemoLedger } from "./demo";
import {
  DEMO_USER_ID,
  clearDemoHousehold,
  demoHouseholdVersion,
  demoHouseholdView,
  seedDemoHousehold,
  subscribeDemoHousehold,
} from "./demoHousehold";
const HelpPage = lazyComponent(() => import("./HelpPage").then((m) => m.HelpPage), <PageLoading />);
const ContextualHelpSheet = lazyComponent(() => import("./help/ContextualHelp").then((m) => m.ContextualHelpSheet));
import { parseHelpDeepLink } from "./help/articles";
const RecommendedCategoriesModal = lazyComponent(() => import("./RecommendedCategoriesChooser").then((m) => m.RecommendedCategoriesModal));
import { canEditHouseholdRole, userRoleInHousehold } from "./household";
import { TourConsumer, TourProvider } from "./onboarding/TourEngine";
import {
  EXISTING_USER_BANNER_TIP,
  ExistingUserTourBanner,
  OnboardingPauseChip,
  PAUSE_CHIP_DISMISSED_TIP,
  SkippedEmptyAccountsCard,
} from "./onboarding/OnboardingPrompts";
import {
  createInitialOnboardingState,
  hasDemoNewOnboardingParam,
  initializeOnboardingForUser,
  isTipDismissed,
  loadLocalOnboarding,
  saveLocalOnboarding,
  type OnboardingState,
} from "./onboarding/onboardingState";
import "@silsilalabs/ui/styles.css";
import { ThemeProvider } from "@silsilalabs/ui";
import { BRAND } from "./brand";
import { useThemeMode } from "./mobile-ui/useThemeMode";
import "./style.css";
import {
  isPeriodSpan,
  monthsBetween,
  periodLabel,
  periodMonths,
} from "./period";
import {
  registerServiceWorker,
  suppressInstallPrompt,
  useOnlineStatus,
} from "./pwa";
import { PwaBanners, QuickAddFab, QuickAddModal } from "./QuickAdd";
import { SyncBanner, useSyncStatus } from "./SyncStatus";
import { offlineEngineOf } from "./offline/offlineBackend";
import { parseQuickAddUrl, type QuickAddDraft } from "./quickAddLogic";
import { LocaleProvider, useLocale } from "./i18n";
import { useMetalPrices } from "./useMetalPrices";
import { useZewarLink } from "./useZewarLink";
const SettingsPage = lazyComponent(() => import("./Settings").then((m) => m.SettingsPage));
const NotificationSettings = lazyComponent(() => import("./NotificationSettings").then((m) => m.NotificationSettings));
const DataBackup = lazyComponent(() => import("./DataBackup").then((m) => m.DataBackup));
const ImportHistory = lazyComponent(() => import("./ImportHistory").then((m) => m.ImportHistory));
/** A notification email links to ?settings=notifications. */
function settingsDeepLink() {
  return new URLSearchParams(window.location.search).get("settings") === "notifications";
}
const ApiKeysSettings = lazyComponent(() => import("./ApiKeysSettings").then((m) => m.ApiKeysSettings));
const ZewarLinkSettings = lazyComponent(() => import("./ZewarLinkSettings").then((m) => m.ZewarLinkSettings));
const ZewarReviewDialog = lazyComponent(() => import("./ZewarReviewDialog").then((m) => m.ZewarReviewDialog));
import {
  readZewarValuedKey,
  writeZewarValuedKey,
  ZEWAR_JEWELLERY_LINE,
  zewarHoldingsKey,
  zewarMoveHoldings,
  zewarNeedsValuation,
  zewarValueIn,
} from "./zewarLink";
import {
  hasMortgageRecorded,
  planZewarInvestments,
  zewarItemDraft,
  zewarLookalikes,
  zewarNeedsReview,
  type ZewarReviewChoice,
} from "./zewarInvestments";
import {
  holdingsToReprice,
  holdingValueIn,
  validateMetalHolding,
  type MetalHolding,
  type MetalHoldingDraft,
  type MetalHoldingInput,
} from "./metalHoldings";

const EMPTY_METAL_HOLDINGS: MetalHolding[] = [];
/** The Net Worth item that shows a connected Zewar portfolio. */
const ZEWAR_ITEM = {
  name: "Zewar",
  kind: "asset",
  category: "gold",
  notes: "",
  color: "#b08448",
  emoji: "💍",
  linked_account_id: null,
} as const;
/** Hide amounts is one switch for the whole app, kept between visits. */
const HIDE_AMOUNTS_KEY = "qadr.hideAmounts";
function useHiddenAmounts() {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(HIDE_AMOUNTS_KEY) === "1";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      if (hidden) localStorage.setItem(HIDE_AMOUNTS_KEY, "1");
      else localStorage.removeItem(HIDE_AMOUNTS_KEY);
    } catch {
      // The switch still works for this visit when storage is unavailable.
    }
  }, [hidden]);
  return [hidden, setHidden] as const;
}

function demoId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  return Array.from(
    bytes,
    (b, i) =>
      ([4, 6, 8, 10].includes(i) ? "-" : "") + b.toString(16).padStart(2, "0"),
  ).join("");
}
type Modal = EditorModalState;
const readOwnedExpenseCategories = backend?.loadOwnedCategories?.bind(backend);

function App() {
  const [webPortalRequested, setWebPortalRequested] = useState(() => {
    const installed = window.matchMedia("(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)").matches
      || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    return !isPublicWebEntry(window.location, installed);
  });
  const { t } = useLocale();
  const initialHelpArticle = useMemo(() => {
    const id = parseHelpDeepLink(window.location.search);
    if (id) {
      const url = new URL(window.location.href);
      url.searchParams.delete("help");
      window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    }
    return id;
  }, []);
  const demoNewOnboarding = useMemo(
    () => hasDemoNewOnboardingParam(window.location.search),
    [],
  );
  const [session, setSession] = useState<Session | null>(null),
    [checking, setChecking] = useState(!!backend),
    [demo, setDemo] = useState(false),
    [ledger, setLedgerRaw] = useState<Ledger>(emptyLedger),
    [page, setPage] = useState(() =>
      initialHelpArticle ? "Help" : settingsDeepLink() ? "Settings" : "Overview",
    ),
    [modal, setModal] = useState<Modal>(null),
    [importOpen, setImportOpen] = useState(false),
    [deleteOpen, setDeleteOpen] = useState(false),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [loadedWorkspaceOwner, setLoadedWorkspaceOwner] = useState<string | null>(null),
    [workspaceLoadFailure, setWorkspaceLoadFailure] = useState<{ owner: string; message: string } | null>(null),
    [busy, setBusy] = useState(false),
    [search, setSearch] = useState(""),
    [accountFilter, setAccountFilter] = useState(""),
    [categoryFilter, setCategoryFilter] = useState(""),
    [kindFilter, setKindFilter] = useState(""),
    [month, setMonth] = useState(today().slice(0, 7)),
    [view, setView] = useState("month"),
    [rangeFrom, setRangeFrom] = useState(today().slice(0, 7)),
    [hidden, setHidden] = useHiddenAmounts();
  const onSettingsPage = page === "Settings";
  // Everything that formats or defaults a currency reads the main currency,
  // so set it before anything below renders.
  setMainCurrency(ledger.user_settings?.reporting_currency);
  const [workspaceParts, setWorkspaceParts] = useState<
    Partial<Record<WorkspaceSection, WorkspacePending | "ready">>
  >({});
  const [reportDrillThrough, setReportDrillThrough] = useState<ReportTransactionDrillThrough | null>(null);
  useEffect(() => setReportDrillThrough(null), [session?.user.id, demo]);
  const readyWorkspaceParts = useRef(new Set<WorkspaceSection>());
  const workspacePartRequests = useRef(new Map<WorkspaceSection, Promise<void>>());
  const lazyWorkspace = Boolean(backend?.loadWorkspaceCore && backend?.loadWorkspaceSection);
  const [loadProgress, setLoadProgress] = useState<LoadProgress | null>(null);
  const [helpDeepLinkArticle, setHelpDeepLinkArticle] = useState<string | null>(
    initialHelpArticle,
  );
  const [contextHelpArticleId, setContextHelpArticleId] = useState<
    string | null
  >(null);
  const [recommendedCatOpen, setRecommendedCatOpen] = useState(false);
  // Households this person can create accounts in (owner or editor).
  const [accountHomes, setAccountHomes] = useState<
    { id: string; name: string }[]
  >([]);
  const [householdRole, setHouseholdRole] = useState<HouseholdRole | null>(
    null,
  );
  // Households you belong to, for the Me / Home / Everything switch.
  const [scopeHouseholds, setScopeHouseholds] = useState<ScopeHousehold[]>([]);
  const [scopeChoice, setScopeChoice] = useState<string | null>(null);
  const [ownedByHome, setOwnedByHome] = useState<
    Record<string, OwnedHouseholdData>
  >({});
  const ownedByHomeRef = useRef(ownedByHome);
  ownedByHomeRef.current = ownedByHome;
  const [sharedExpenses, setSharedExpenses] = useState<HouseholdExpense[]>([]);
  // Settle-ups of your households, to mark transfers that count as one.
  const [sharedSettlements, setSharedSettlements] = useState<HouseholdSettlement[]>([]);
  // Households you can settle up in, for counting a transfer as a settle-up.
  const [settleHomes, setSettleHomes] = useState<SettleHome[]>([]);
  // The demo has no server: its households come from the demo store, which
  // the Household pages change. Leaving the demo clears them.
  const demoHomeVersion = useSyncExternalStore(
    subscribeDemoHousehold,
    demoHouseholdVersion,
    demoHouseholdVersion,
  );
  const wasDemo = useRef(false);
  useEffect(() => {
    if (demo) {
      wasDemo.current = true;
      const view = demoHouseholdView(DEMO_USER_ID);
      setScopeHouseholds(view.households);
      setAccountHomes(view.accountHomes);
      setSharedExpenses(view.expenses);
      return;
    }
    if (!wasDemo.current) return;
    wasDemo.current = false;
    clearDemoHousehold();
    setScopeHouseholds([]);
    setAccountHomes([]);
    setSharedExpenses([]);
    setSharedSettlements([]);
    setSettleHomes([]);
    setScopeChoice(null);
    setOwnedByHome({});
  }, [demo, demoHomeVersion]);
  // In the demo, each home's own categories live in the ledger, and you can
  // use them on that home's accounts like a member who can write.
  useEffect(() => {
    if (!demo) return;
    const next: Record<string, OwnedHouseholdData> = {};
    for (const home of scopeHouseholds) {
      next[home.id] = {
        enabled: true,
        can_write: true,
        can_assign_expenses: true,
        can_attribute_personal_expenses: true,
        categories: ledger.categories.filter(
          (c) => c.household_owned === true && c.household_id === home.id,
        ),
      };
    }
    setOwnedByHome(next);
  }, [demo, scopeHouseholds, ledger.categories]);
  const [attributionFilter, setAttributionFilter] = useState<
    "all" | "personal" | "household"
  >("all");
  const [ownedCategoryCreateSignal, setOwnedCategoryCreateSignal] = useState(0);
  const [ownedBudgetCreateSignal, setOwnedBudgetCreateSignal] = useState(0);
  const [onboardingState, setOnboardingState] = useState<OnboardingState>(() =>
    createInitialOnboardingState(),
  );
  const [onboardingReady, setOnboardingReady] = useState(false);
  const [existingUserBannerPending, setExistingUserBannerPending] =
    useState(false);
  const tourBackRef = useRef<(() => boolean) | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const appStorage = useMemo<StorageLike | undefined>(() => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  }, []);
  const [lockConfig, setLockConfig] = useState<AppLockConfig | null>(null);
  const [locked, setLocked] = useState(false);
  const [idleSignOutMinutes, setIdleSignOutMinutes] = useState(0);
  const lastActiveRef = useRef(Date.now());
  const bootCheckedRef = useRef(false);
  const [density] = useDensity();
  const [smsOpen, setSmsOpen] = useState(false);
  const [pdfOpen, setPdfOpen] = useState(false);
  const [captureAlertsOpen, setCaptureAlertsOpen] = useState(false);
  const [confirmAmountsOpen, setConfirmAmountsOpen] = useState(false);
  const [confirmAmountsTxId, setConfirmAmountsTxId] = useState<string | null>(
    null,
  );
  const [fxRevision, setFxRevision] = useState(0);
  const [smsLinkAction, setSmsLinkAction] = useState<SmsLinkAction>();
  const [smsAutoCaptureOpen, setSmsAutoCaptureOpen] = useState(false);
  const [smsAutoCaptureAccountId, setSmsAutoCaptureAccountId] = useState<
    string | undefined
  >(undefined);
  const [smsLinks, setSmsLinks] = useState<SmsAccountLink[]>([]);
  const [unparsedSmsOpen, setUnparsedSmsOpen] = useState(false);
  const [inboxTab, setInboxTab] = useState<TriageTab | undefined>();
  const [unparsedSmsItems, setUnparsedSmsItems] = useState<UnparsedSmsItem[]>(
    [],
  );
  const [learnedTemplates, setLearnedTemplates] = useState<LearnedTemplate[]>(
    [],
  );
  const [teachSmsTarget, setTeachSmsTarget] = useState<TeachSmsTarget | null>(
    null,
  );
  const [activeEncryptedClusterId, setActiveEncryptedClusterId] = useState<
    string | null
  >(null);
  const [encryptedClusters, setEncryptedClusters] = useState<
    EncryptedSmsClusterRecord[]
  >([]);
  const [isDebugAndroid, setIsDebugAndroid] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Every ledger update keeps accounts, categories and budgets in their
  // manual order, so each list and dropdown shows the same order.
  const setLedger = useCallback(
    (next: Ledger | ((prev: Ledger) => Ledger)) =>
      setLedgerRaw((prev) =>
        orderLedger(typeof next === "function" ? next(prev) : next),
      ),
    [],
  );
  const [selectedCategories, setSelectedCategories] = useState<Set<string>>(
    new Set(),
  );
  const [bulkItems, setBulkItems] = useState<Transaction[] | null>(null);
  const [bulkAddKind, setBulkAddKind] = useState<BulkAddKind | null>(null);
  const [budgetModal, setBudgetModal] = useState<{
    item?: Budget;
    draft?: Partial<BudgetDraft>;
  } | null>(null);
  const [goalModal, setGoalModal] = useState<{
    open: true;
    item?: SavingsGoal;
  } | null>(null);
  const [goalContributeTarget, setGoalContributeTarget] =
    useState<SavingsGoal | null>(null);
  const [netWorthModal, setNetWorthModal] = useState<{
    open: true;
    item?: NetWorthItem;
  } | null>(null);
  const [netWorthValuationTarget, setNetWorthValuationTarget] =
    useState<NetWorthItem | null>(null);
  const [loanPlanModal, setLoanPlanModal] = useState<{
    account: Account;
    plan?: LoanPayoffPlan | null;
  } | null>(null);
  const online = useOnlineStatus();
  // With a copy of the workspace on this device, core changes save offline
  // and sync later (src/offline/).
  const offlineEngine = demo ? null : offlineEngineOf(backend);
  const syncStatus = useSyncStatus(offlineEngine);
  const offlineReady = !demo && syncStatus.hasLocalCopy;
  const canSave = online || offlineReady;
  useEffect(() => suppressInstallPrompt(), []);
  const [swUpdate, setSwUpdate] = useState<(() => void) | null>(null);
  const [quickAdd, setQuickAdd] = useState<Partial<QuickAddDraft> | null>(
    () => {
      const parsed = parseQuickAddUrl(window.location.search);
      if (parsed.open) {
        window.history.replaceState(
          {},
          "",
          window.location.pathname + window.location.hash,
        );
        return parsed.draft;
      }
      return null;
    },
  );
  const mobileHistory = useRef<string[]>([]);
  const apkMobile = useMemo(() => isMobileApkMode(), []);
  const [mobileSelectedTx, setMobileSelectedTx] = useState<Transaction | null>(
    null,
  );
  const [mobileEditQuickTx, setMobileEditQuickTx] =
    useState<Transaction | null>(null);
  const profileOwnerKey = demo ? "demo" : session?.user.id ?? "";
  const [userProfile, setUserProfile] = useState<UserProfile>(emptyUserProfile);
  useEffect(() => {
    if (!profileOwnerKey) {
      setUserProfile(emptyUserProfile);
      return;
    }
    const local = loadLocalProfile(profileOwnerKey);
    const fromSession = normalizeUserProfile({
      display_name: session?.user.displayName ?? local?.display_name ?? "",
      bio: session?.user.bio ?? local?.bio ?? "",
      avatar_data: local?.avatar_data ?? session?.user.avatarUrl ?? null,
      avatar_accent: session?.user.avatarAccent ?? local?.avatar_accent,
    });
    setUserProfile(fromSession);

    if (demo || !session || !backend?.loadUserProfile) return;
    let active = true;
    void backend
      .loadUserProfile()
      .then((remote) => {
        if (!active || !remote) return;
        const merged = normalizeUserProfile({
          display_name: remote.display_name || fromSession.display_name,
          bio: remote.bio || fromSession.bio,
          avatar_data: remote.avatar_data ?? local?.avatar_data ?? fromSession.avatar_data,
          avatar_accent: remote.avatar_accent || fromSession.avatar_accent,
        });
        setUserProfile(merged);
        saveLocalProfile(profileOwnerKey, merged);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [
    profileOwnerKey,
    demo,
    session?.user.id,
    session?.user.displayName,
    session?.user.bio,
    session?.user.avatarUrl,
    session?.user.avatarAccent,
  ]);
  const saveUserProfile = useCallback(
    async (
      next: UserProfile,
    ): Promise<{ profile: UserProfile; syncedAvatar: boolean }> => {
      const normalized = normalizeUserProfile(next);
      setUserProfile(normalized);
      if (profileOwnerKey) {
        saveLocalProfile(profileOwnerKey, normalized);
      }
      if (!demo && session && backend?.saveUserProfile) {
        const res = await backend.saveUserProfile(normalized);
        setUserProfile(res.profile);
        if (profileOwnerKey) {
          saveLocalProfile(profileOwnerKey, res.profile);
        }
        return res;
      }
      return { profile: normalized, syncedAvatar: true };
    },
    [demo, profileOwnerKey, session],
  );
  useEffect(
    () => registerServiceWorker((apply) => setSwUpdate(() => apply)),
    [],
  );
  useEffect(() => {
    if (!session && !demo) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "n" && e.key !== "N") return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (document.querySelector("dialog[open]")) return;
      e.preventDefault();
      setQuickAdd({});
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [session, demo]);
  const generation = useRef(0);
  const mutationKeys = useRef(new Map<string, string>());
  function operationKey(key: string) {
    let value = mutationKeys.current.get(key);
    if (!value) {
      value = crypto.randomUUID();
      mutationKeys.current.set(key, value);
    }
    return value;
  }
  // Background saves keep running while the user moves between pages.
  const queue = useMemo(() => new TaskQueue(), []);
  const owner = useRef<string | null>(null);
  owner.current = demo ? null : (session?.user.id ?? null);
  const { pending: queuePending } = useQueue(queue);
  const ledgerRef = useRef(ledger);
  ledgerRef.current = ledger;
  // Records saved by queued tasks, so a later task builds on them even
  // before React has re-rendered with the new ledger.
  const savedTx = useRef(new Map<string, Transaction>());
  function latestTransaction(id: string) {
    return (
      savedTx.current.get(id) ??
      ledgerRef.current.transactions.find((t) => t.id === id)
    );
  }
  useLeaveWarning(queuePending);
  /** Queued work only runs for the account that queued it. */
  function ownerGuard() {
    const id = owner.current;
    if (!id) throw new Error("Please sign in.");
    return () => owner.current === id;
  }
  function checkOwner(stillOwner: () => boolean) {
    if (!stillOwner())
      throw new Error(
        "You signed out before this finished. Nothing more was saved.",
      );
  }
  /** Add saved records, skipping any a reload already brought in. */
  function mergeRecords<K extends "transactions" | "categories">(
    table: K,
    records: Ledger[K],
  ) {
    if (table === "transactions")
      for (const r of records as Transaction[]) savedTx.current.set(r.id, r);
    setLedger((l) => {
      const byId = new Map(records.map((r) => [r.id, r]));
      const kept = (l[table] as Ledger[K]).map((r) => {
        const next = byId.get(r.id);
        if (next) byId.delete(r.id);
        return next ?? r;
      });
      return { ...l, [table]: [...kept, ...byId.values()] } as Ledger;
    });
  }
  const learningStore = useMemo(
    () => createLearningStore(!demo && !!session),
    [demo, session?.user.id],
  );
  const presetStore = useMemo(
    () => createPresetStore(!demo && !!session),
    [demo, session?.user.id],
  );
  useEffect(() => {
    setSelected(new Set());
    setSelectedCategories(new Set());
    setCategoriesToDelete(null);
    setTransactionsToDelete(null);
    setBudgetModal(null);
    setGoalModal(null);
    setGoalContributeTarget(null);
    setBulkItems(null);
    setRecurringModal(null);
    setConfirmOcc(null);
    setRecurringTab("schedules");
    setRecurringFilter("all");
    queue.cancelQueued();
  }, [session?.user.id, demo]);
  function toggleCategory(id: string) {
    setSelectedCategories((old) => {
      const next = new Set(old);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function toggleSelection(id: string) {
    setSelected((old) => {
      const next = new Set(old);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function updateTransactions(records: Transaction[]) {
    for (const r of records) savedTx.current.set(r.id, r);
    const byId = new Map(records.map((t) => [t.id, t]));
    setLedger((l) => ({
      ...l,
      transactions: l.transactions.map((t) => byId.get(t.id) ?? t),
    }));
    setSelected((old) => new Set([...old].filter((id) => !byId.has(id))));
  }
  const [pendingMfa, setPendingMfa] = useState<PendingMfaChallenge | null>(
    null,
  );
  useEffect(() => {
    if (!backend) return;
    backend
      .getSession()
      .then((s) => {
        if (s && !bootCheckedRef.current) {
          const cfg = loadAppLock(appStorage, s.user.id);
          if (cfg?.lockOnReopen) setLocked(true);
        }
        bootCheckedRef.current = true;
        setPendingMfa(null);
        setSession(s);
      })
      .catch((e) => {
        bootCheckedRef.current = true;
        if (e instanceof MfaRequiredError) {
          setPendingMfa({
            method: e.method,
            mfaId: e.mfaId,
            otpId: "",
            factorId: e.factorId,
            challengeId: e.challengeId,
            email: e.email ?? "",
          });
          setError("");
        } else {
          setError(errorMessage(e));
        }
      })
      .finally(() => setChecking(false));
    return backend.subscribe((s) => {
      setSession(s);
      if (s) {
        setPendingMfa(null);
      } else {
        generation.current++;
        readyWorkspaceParts.current.clear();
        workspacePartRequests.current.clear();
        setWorkspaceParts({});
        setLoadedWorkspaceOwner(null);
        setWorkspaceLoadFailure(null);
        setLoading(false);
        setLoadProgress(null);
        setLedger(emptyLedger);
        setOwnedByHome({});
        setSharedExpenses([]);
        setSharedSettlements([]);
        setSettleHomes([]);
        setAttributionFilter("all");
        setLocked(false);
        setLockConfig(null);
      }
    });
  }, []);
  useEffect(() => {
    if (!session || demo) {
      setLockConfig(null);
      setLocked(false);
      setIdleSignOutMinutes(0);
      return;
    }
    setLockConfig(loadAppLock(appStorage, session.user.id));
    setIdleSignOutMinutes(loadIdleSessionTimeout(appStorage, session.user.id));
    lastActiveRef.current = Date.now();
  }, [session?.user.id, demo, appStorage]);
  useEffect(() => {
    if (!session || demo) return;
    const bump = () => {
      if (!locked) lastActiveRef.current = Date.now();
    };
    const checkIdle = () => {
      const now = Date.now();
      if (
        shouldSignOutForIdle(lastActiveRef.current, now, idleSignOutMinutes)
      ) {
        setError("Signed out due to inactivity.");
        backend?.signOut();
        return;
      }
      if (
        !locked &&
        lockConfig &&
        shouldLockForIdle(lastActiveRef.current, now, lockConfig.idleMinutes)
      ) {
        setLocked(true);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") checkIdle();
    };
    window.addEventListener("pointerdown", bump, { passive: true });
    window.addEventListener("keydown", bump, { passive: true });
    window.addEventListener("touchstart", bump, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    const timer = window.setInterval(checkIdle, 15_000);
    return () => {
      window.removeEventListener("pointerdown", bump);
      window.removeEventListener("keydown", bump);
      window.removeEventListener("touchstart", bump);
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(timer);
    };
  }, [session?.user.id, demo, locked, lockConfig, idleSignOutMinutes]);
  const requestWorkspacePart = useCallback((part: WorkspaceSection) => {
    const api = backend;
    const userId = session?.user.id;
    if (
      demo || !userId || loadedWorkspaceOwner !== userId || loading ||
      !api?.loadWorkspaceSection || readyWorkspaceParts.current.has(part) ||
      workspacePartRequests.current.has(part)
    ) return;
    const token = generation.current;
    const belongsToOwner = () =>
      token === generation.current && owner.current === userId;

    setWorkspaceParts((prev) => ({ ...prev, [part]: { kind: "loading" } }));
    const request = api.loadWorkspaceSection(part).then((data) => {
      if (!belongsToOwner()) return;
      readyWorkspaceParts.current.add(part);
      setLedger((prev) => ({ ...prev, ...data }));
      setWorkspaceParts((prev) => ({ ...prev, [part]: "ready" }));
    }).catch((e) => {
      if (!belongsToOwner()) return;
      setWorkspaceParts((prev) => ({
        ...prev,
        [part]: { kind: "error", message: errorMessage(e) },
      }));
    }).finally(() => {
      if (workspacePartRequests.current.get(part) === request) {
        workspacePartRequests.current.delete(part);
      }
    });
    workspacePartRequests.current.set(part, request);
  }, [demo, session?.user.id, loadedWorkspaceOwner, loading, setLedger]);

  // Items valued from a metal's weight take today's price once a day, as an ordinary valuation.
  const metalHoldings = ledger.net_worth_metal_holdings ?? EMPTY_METAL_HOLDINGS;
  const zewarLink = useZewarLink(demo ? null : backend ?? null, demo ? null : session?.user.id ?? null);
  const zewarStatus = zewarLink.status?.connected ? zewarLink.status : null;
  const zewarItemId = zewarStatus?.itemId ?? null;
  const { prices: metalPrices, error: metalPriceError, fresh: metalPricesFresh } = useMetalPrices(
    metalHoldings.length > 0 || netWorthModal !== null || zewarStatus !== null,
  );
  const repricedMetalItems = useRef(new Set<string>());
  useEffect(() => {
    // Only a fresh price is recorded as today's: a cached one may be from an earlier day.
    if (!metalPrices || !metalPricesFresh || loading || (!demo && (!backend || !session))) return;
    const day = today();
    const currency = reportingCurrency(ledger);
    const due = holdingsToReprice(
      ledger.net_worth_items ?? [],
      metalHoldings,
      (h) => holdingValueIn(h, metalPrices, currency, day),
      day,
    ).filter((d) => !repricedMetalItems.current.has(`${d.item.id}:${day}`));
    if (!due.length) return;
    for (const d of due) repricedMetalItems.current.add(`${d.item.id}:${day}`);
    void (async () => {
      for (const d of due) {
        try {
          await repriceMetalItem(d.item, d.value, day);
        } catch {
          // The item keeps its last value; the next visit tries again.
        }
      }
    })();
  }, [metalPrices, metalPricesFresh, metalHoldings, ledger.net_worth_items, loading, demo, session?.user.id, fxRevision]);

  // Connect Zewar: one Net Worth item shows everything in Zewar. It is made once, then valued
  // each day and whenever the pieces in Zewar change, at the same live price as other metals.
  const zewarNetWorthReady = !lazyWorkspace || workspaceParts.netWorth === "ready";
  useEffect(() => {
    if (zewarStatus && lazyWorkspace) requestWorkspacePart("netWorth");
  }, [zewarStatus !== null, lazyWorkspace, requestWorkspacePart]);
  const zewarValuing = useRef<string | null>(null);
  useEffect(() => {
    if (demo || !backend || !session || loading || !zewarNetWorthReady) return;
    // Totals Zewar hasn't sent yet aren't a portfolio of nothing, so nothing is recorded until they come.
    if (!zewarStatus || !zewarStatus.ready || !metalPrices || !metalPricesFresh) return;
    // Jewellery that isn't shared sends no totals, which says nothing about what is owned: the
    // item keeps its last value. Jewellery removed here stays away.
    if (zewarStatus.shares?.jewellery === false || zewarStatus.hidden.includes(ZEWAR_JEWELLERY_LINE)) return;
    const api = backend;
    const day = today();
    const currency = reportingCurrency(ledger);
    const value = zewarValueIn(zewarStatus.holdings, metalPrices, currency, day);
    const key = zewarHoldingsKey(zewarStatus.holdings);
    const items = ledger.net_worth_items ?? [];
    const linkedItem = zewarItemId ? items.find((i) => i.id === zewarItemId) : undefined;
    // An item made here earlier whose link to Zewar wasn't saved is used again, not doubled.
    const orphan = linkedItem
      ? undefined
      : items.find(
          (i) =>
            i.name === ZEWAR_ITEM.name &&
            i.category === ZEWAR_ITEM.category &&
            i.emoji === ZEWAR_ITEM.emoji &&
            !metalHoldings.some((h) => h.item_id === i.id),
        );
    const item = linkedItem ?? orphan;
    // Saving the link is done on its own, so a failed attach is retried even when the value hasn't moved.
    const needsAttach = Boolean(orphan);
    const needsValue =
      value !== null && (!item || zewarNeedsValuation(item, value, day, key, readZewarValuedKey(item.id)));
    if (!needsAttach && !needsValue) return;
    const marker = `${item?.id ?? "new"}:${needsAttach}:${day}:${key}:${value}`;
    if (zewarValuing.current === marker) return;
    zewarValuing.current = marker;
    void (async () => {
      try {
        if (item) {
          if (needsAttach && !(await zewarLink.attach(item.id))) throw new Error("attach failed");
          if (needsValue && value !== null) {
            await repriceMetalItem(item, value, day);
            writeZewarValuedKey(item.id, day, key);
          }
          return;
        }
        if (value === null) return;
        const current = generation.current;
        const opKey = JSON.stringify(["zewar-item", session.user.id]);
        const result = await api.saveNetWorthItemAtomic(
          { ...ZEWAR_ITEM, current_value: value, as_of_date: day },
          undefined,
          operationKey(opKey),
        );
        mutationKeys.current.delete(opKey);
        if (current !== generation.current) return;
        setLedger((l) => ({
          ...l,
          net_worth_items: [...(l.net_worth_items ?? []), result.item],
          net_worth_snapshots: [...(l.net_worth_snapshots ?? []), ...result.snapshots],
        }));
        writeZewarValuedKey(result.item.id, day, key);
        // If this fails, the next pass finds the item by its name and attaches it.
        if (!(await zewarLink.attach(result.item.id))) zewarValuing.current = null;
      } catch {
        // The item keeps its last value; the next visit tries again.
        zewarValuing.current = null;
      }
    })();
  }, [zewarStatus, zewarItemId, zewarNetWorthReady, metalPrices, metalPricesFresh, ledger.net_worth_items, metalHoldings, loading, demo, session?.user.id, fxRevision]);

  // Connect Zewar: each shared investment and property is its own item. They take Zewar's
  // value as sent, so unlike jewellery they never wait for metal prices.
  const zewarLinkView = zewarStatus?.ready ? zewarStatus : null;
  const zewarPlan = useMemo(
    () =>
      zewarLinkView
        ? planZewarInvestments(zewarLinkView, ledger.net_worth_items ?? [], reportingCurrency(ledger), today())
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [zewarLinkView, ledger.net_worth_items, ledger.user_settings, fxRevision],
  );
  const zewarFresh = useMemo(() => {
    if (!zewarPlan) return [];
    const items = ledger.net_worth_items ?? [];
    const skip = new Set([...(zewarItemId ? [zewarItemId] : []), ...metalHoldings.map((h) => h.item_id)]);
    const mortgage = hasMortgageRecorded(items, ledger.accounts);
    return zewarPlan.fresh.map((f) => {
      const lookalikes = zewarLookalikes(f.entry, items, ledger.accounts, skip);
      return { ...f, lookalikes, review: zewarNeedsReview(lookalikes, f.entry, mortgage), mortgage };
    });
  }, [zewarPlan, ledger.net_worth_items, ledger.accounts, zewarItemId, metalHoldings]);
  const zewarToReview = useMemo(() => zewarFresh.filter((f) => f.review), [zewarFresh]);
  const [zewarReviewOpen, setZewarReviewOpen] = useState(false);
  /** True while review choices are being saved, so lines aren't added on their own meanwhile. */
  const [zewarApplyingReview, setZewarApplyingReview] = useState(false);
  useEffect(() => {
    if (zewarReviewOpen && zewarToReview.length === 0) setZewarReviewOpen(false);
  }, [zewarReviewOpen, zewarToReview.length]);

  /** Set when the database can't tie items to Zewar lines, so nothing is added twice. */
  const zewarStopped = useRef(false);

  async function saveZewarValue(item: NetWorthItem, value: number, day: string, notes: string) {
    await repriceMetalItem(item, value, day, notes);
  }

  /** Makes the item for one Zewar line. The database returns the existing one if it was made before. */
  async function createZewarItem(
    entry: (typeof zewarFresh)[number]["entry"],
    value: number,
    day: string,
    linkedAccountId: string | null = null,
  ) {
    if (!backend || !session) return;
    const current = generation.current;
    const opKey = JSON.stringify(["zewar-entry", session.user.id, entry.id]);
    const result = await backend.saveNetWorthItemAtomic(
      zewarItemDraft(entry, value, day, linkedAccountId),
      undefined,
      operationKey(opKey),
    );
    mutationKeys.current.delete(opKey);
    if (current !== generation.current) return;
    // A database without the Zewar column would drop the link, and the line would be added
    // again on every visit. Stop here instead; the item made is kept and can be deleted.
    if (result.item.zewar_id !== entry.id) {
      zewarStopped.current = true;
      throw new Error(uiText("Zewar couldn't be updated just now. Try again in a moment."));
    }
    setLedger((l) => ({
      ...l,
      net_worth_items: [...(l.net_worth_items ?? []).filter((i) => i.id !== result.item.id), result.item],
      net_worth_snapshots: [
        ...(l.net_worth_snapshots ?? []).filter((snap) => snap.item_id !== result.item.id),
        ...result.snapshots,
      ],
    }));
  }

  async function renameZewarItem(item: NetWorthItem, name: string) {
    if (!backend || !session) return;
    const current = generation.current;
    const { id, ...rest } = item;
    const opKey = JSON.stringify(["zewar-name", id, name]);
    const result = await backend.saveNetWorthItemAtomic({ ...rest, name }, id, operationKey(opKey));
    mutationKeys.current.delete(opKey);
    if (current !== generation.current) return;
    setLedger((l) => ({
      ...l,
      net_worth_items: (l.net_worth_items ?? []).map((i) => (i.id === id ? result.item : i)),
    }));
  }

  const zewarApplying = useRef<string | null>(null);
  useEffect(() => {
    if (demo || !backend || !session || loading || !zewarNetWorthReady || !zewarPlan || zewarStopped.current) return;
    if (zewarApplyingReview) return;
    const autoAdd = zewarFresh.filter((f) => !f.review);
    const { revalue, rename, gone } = zewarPlan;
    if (!revalue.length && !rename.length && !gone.length && !autoAdd.length) {
      // Done: the same work can be due again later (a line shown again after removing it).
      zewarApplying.current = null;
      return;
    }
    const day = today();
    const marker = JSON.stringify([
      day,
      revalue.map((r) => [r.item.id, r.value]),
      rename.map((r) => [r.item.id, r.name]),
      gone.map((i) => i.id),
      autoAdd.map((f) => [f.entry.id, f.value]),
    ]);
    if (zewarApplying.current === marker) return;
    zewarApplying.current = marker;
    void (async () => {
      try {
        for (const r of rename) await renameZewarItem(r.item, r.name);
        for (const r of revalue) await saveZewarValue(r.item, r.value, day, "Value from Zewar");
        for (const item of gone) await saveZewarValue(item, 0, day, "No longer in Zewar");
        for (const f of autoAdd) await createZewarItem(f.entry, f.value, day);
      } catch {
        // Items keep their last values; the next visit tries again.
        zewarApplying.current = null;
      }
    })();
  }, [zewarPlan, zewarFresh, zewarNetWorthReady, zewarApplyingReview, loading, demo, session?.user.id]);

  /** Adds the reviewed Zewar lines, as the person chose for each. */
  async function applyZewarReview(choices: ReadonlyMap<string, ZewarReviewChoice>) {
    if (!backend || !session || !zewarStatus) return;
    setBusy(true);
    setError("");
    setZewarApplyingReview(true);
    try {
      const day = today();
      const items = ledger.net_worth_items ?? [];
      const skipped: string[] = [];
      for (const f of zewarToReview) {
        const choice = choices.get(f.entry.id) ?? { kind: "add" };
        if (choice.kind === "skip") {
          skipped.push(f.entry.id);
          continue;
        }
        if (choice.kind === "replace") {
          const old = items.find((i) => i.id === choice.itemId);
          // The old item keeps its past values and counts nothing from today, so the chart has
          // no gap. It goes first: if adding the new one then fails, the line is still waiting
          // for review and nothing is counted twice.
          if (old && old.current_value !== 0) await saveZewarValue(old, 0, day, "Replaced by Zewar");
        }
        await createZewarItem(f.entry, f.value, day, choice.kind === "account" ? choice.accountId : null);
      }
      if (skipped.length && !(await zewarLink.setHidden([...new Set([...zewarStatus.hidden, ...skipped])]))) {
        throw new Error(uiText("Zewar couldn't be updated just now. Try again in a moment."));
      }
      setZewarReviewOpen(false);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setZewarApplyingReview(false);
      setBusy(false);
    }
  }

  /** Moves this app's metal holdings into Zewar, then removes the ones Zewar now has. */
  async function moveMetalsToZewar() {
    if (!backend || !session) return;
    const items = ledger.net_worth_items ?? [];
    const names = new Map(items.map((i) => [i.id, i.name]));
    const holdings = zewarMoveHoldings(
      metalHoldings.filter((h) => names.has(h.item_id)),
      names,
      reportingCurrency(ledger),
      today(),
    );
    if (!holdings.length) return;
    const moved = await zewarLink.move(holdings);
    for (const id of moved) {
      const item = items.find((i) => i.id === id);
      if (item) await deleteNetWorthItem(item, { keepZewar: true });
    }
  }

  async function repriceMetalItem(item: NetWorthItem, value: number, day: string, notes = "Today's metal price") {
    if (demo) {
      setLedger((l) => {
        const history = (l.net_worth_snapshots ?? []).filter((snap) => snap.item_id === item.id);
        const snap: NetWorthSnapshot = {
          id: demoId(),
          item_id: item.id,
          value,
          date: day,
          notes,
          revision: Math.max(0, ...history.map((x) => x.revision ?? 0)) + 1,
        };
        return {
          ...l,
          net_worth_snapshots: [...(l.net_worth_snapshots ?? []), snap],
          net_worth_items: (l.net_worth_items ?? []).map((i) =>
            i.id === item.id ? { ...i, current_value: value, as_of_date: day } : i,
          ),
        };
      });
      return;
    }
    if (!backend || !session) return;
    const current = generation.current;
    const key = JSON.stringify(["metal-price", item.id, value, day, notes]);
    const result = await backend.saveNetWorthValuationAtomic(
      item.id,
      value,
      day,
      notes,
      operationKey(key),
    );
    mutationKeys.current.delete(key);
    if (current !== generation.current) return;
    setLedger((l) => ({
      ...l,
      net_worth_snapshots: [
        ...(l.net_worth_snapshots ?? []).filter((snap) => snap.item_id !== item.id),
        ...result.snapshots,
      ],
      net_worth_items: (l.net_worth_items ?? []).map((i) =>
        i.id === item.id ? result.item : i,
      ),
    }));
  }

  async function load(options: { quiet?: boolean } = {}) {
    if (!backend || !session) return;
    const quiet = Boolean(options.quiet);
    const api = backend;
    const current = ++generation.current;
    const userId = session.user.id;
    const belongsToOwner = () =>
      current === generation.current && owner.current === userId;
    const sameOwner = loadedWorkspaceOwner === userId;
    const previouslyLoaded = sameOwner ? [...readyWorkspaceParts.current] : [];
    if (!sameOwner) readyWorkspaceParts.current.clear();
    workspacePartRequests.current.clear();
    setWorkspaceParts(Object.fromEntries(previouslyLoaded.map((part) => [part, "ready"])));
    // A quiet reload picks up changes the offline copy fetched in the background.
    if (!quiet) setLoading(true);
    setWorkspaceLoadFailure(null);
    if (!sameOwner) setOnboardingReady(false);
    if (!quiet) setError("");
    // Real loading stages drive the progress line and the loading caption.
    const progressParts = {
      transactions: 0,
      transactionCount: 0,
      sideDone: 0,
      sideTotal: 3,
      coreDone: false,
    };
    // Reads still in flight after a failure must not bring the line back.
    let finished = false;
    const showProgress = () => {
      if (!quiet && !finished && belongsToOwner()) {
        setLoadProgress(combineLoadProgress(progressParts));
      }
    };
    const sidePart = <T,>(promise: Promise<T>): Promise<T> => {
      void promise.then(
        () => { progressParts.sideDone++; showProgress(); },
        () => {},
      );
      return promise;
    };
    showProgress();
    try {
      const readCore = (lazyWorkspace
        ? api.loadWorkspaceCore!((p) => {
            progressParts.transactions = p.transactions.fraction;
            progressParts.transactionCount = p.transactions.loaded;
            showProgress();
          })
        : api.load()
      ).then((core) => {
        progressParts.coreDone = true;
        showProgress();
        return core;
      });
      const readHouseholds = api.loadHouseholds?.() ?? Promise.resolve(null);
      const household = sidePart(
        lazyWorkspace ? readHouseholds : readHouseholds.catch(() => null),
      );
      // Membership must resolve before household endpoints, but the shared
      // ledger need not wait for the larger transaction query to finish.
      const emptyShared = { expenses: [], settlements: [], supported: false };
      const shared = household.then((result) => {
        if (
          !belongsToOwner() || !api.loadSharedExpenses || !result?.supported ||
          !result.households.some((h) =>
            userRoleInHousehold(result.members, h.id, userId, h.owner_id) !== null
          )
        ) return emptyShared;
        const read = api.loadSharedExpenses();
        return lazyWorkspace ? read : read.catch(() => emptyShared);
      });
      void sidePart(shared);
      // Household categories for homes the user can edit only need the
      // membership read, so start them now instead of after every other read.
      const editableHomes = household.then((result) =>
        result?.supported
          ? result.households
              .filter((h) =>
                canEditHouseholdRole(
                  userRoleInHousehold(result.members, h.id, userId, h.owner_id),
                ),
              )
              .map((h) => h.id)
          : [],
      ).catch(() => [] as string[]);
      const readOwned = (homeId: string) =>
        api.loadOwnedCategories!(homeId).then(
          (owned) => [homeId, owned] as const,
          () => [homeId, null] as const,
        );
      const earlyOwned = editableHomes.then((homes) =>
        typeof api.loadOwnedCategories === "function"
          ? Promise.all(homes.map(readOwned))
          : ([] as Array<readonly [string, OwnedHouseholdData | null]>),
      );
      const [core, alertsRes, hhRes, nwPlanRes, refreshParts, sharedRes] = await Promise.all([
        readCore,
        sidePart(api.loadCapturedAlerts().catch(() => ({ alerts: [], supported: false }))),
        household,
        !lazyWorkspace && api.loadNetWorthPlanning
          ? api.loadNetWorthPlanning().catch(() => null)
          : Promise.resolve(null),
        Promise.all(previouslyLoaded.map(async (part) => {
          try {
            return [part, await api.loadWorkspaceSection?.(part), null] as const;
          } catch (e) {
            return [part, undefined, errorMessage(e)] as const;
          }
        })),
        shared,
      ]);
      const data: Ledger = Object.assign({}, core, ...refreshParts.map(([, patch]) => patch ?? {}));
      if (belongsToOwner()) {
        savedTx.current.clear();
        let fallbackSettings = data.user_settings;
        if (!fallbackSettings) {
          try {
            const raw = appStorage?.getItem("qadr.user_settings");
            if (raw) {
              const parsed = JSON.parse(raw) as Partial<UserSettings>;
              fallbackSettings = { ...defaultUserSettings, ...parsed };
            }
          } catch {
            // Ignore corrupt local preference.
          }
        }
        // Determine if this user is restricted to a household viewer role.
        let resolvedRole: HouseholdRole | null = null;
        if (hhRes && hhRes.supported && hhRes.households.length > 0) {
          const roles = hhRes.households
            .map((h) =>
              userRoleInHousehold(hhRes.members, h.id, session.user.id, h.owner_id),
            )
            .filter((r): r is HouseholdRole => r !== null);
          if (roles.includes("owner")) resolvedRole = "owner";
          else if (roles.includes("editor")) resolvedRole = "editor";
          else if (roles.includes("viewer")) resolvedRole = "viewer";
        }
        const nextScopeHouseholds: ScopeHousehold[] =
          hhRes && hhRes.supported
            ? hhRes.households
                .filter(
                  (h) =>
                    userRoleInHousehold(
                      hhRes.members,
                      h.id,
                      session.user.id,
                      h.owner_id,
                    ) !== null,
                )
                .map((h) => ({ id: h.id, name: h.name }))
            : [];
        const nextAccountHomes =
          hhRes && hhRes.supported
            ? hhRes.households
                .filter((h) =>
                  canEditHouseholdRole(
                    userRoleInHousehold(
                      hhRes.members,
                      h.id,
                      session.user.id,
                      h.owner_id,
                    ),
                  ),
                )
                .map((h) => ({ id: h.id, name: h.name }))
            : [];
        const nextSettleHomes: SettleHome[] =
          hhRes && hhRes.supported
            ? hhRes.households
                .filter((h) =>
                  canEditHouseholdRole(
                    userRoleInHousehold(hhRes.members, h.id, session.user.id, h.owner_id),
                  ),
                )
                .map((h) => ({
                  id: h.id,
                  name: h.name,
                  settleMode: h.settle_mode ?? "reimburse",
                  currency: h.currency ?? mainCurrency(),
                  others: hhRes.members
                    .filter(
                      (m) =>
                        m.household_id === h.id &&
                        m.status === "active" &&
                        m.user_id &&
                        m.user_id !== session.user.id,
                    )
                    .map((m) => ({
                      userId: m.user_id as string,
                      label: m.member_email || `${uiText("Member")} ${(m.user_id as string).slice(0, 6)}`,
                    })),
                }))
            : [];
        const legacyCatIds = new Set(data.categories.map((c) => c.id));
        const homesToLoadOwned = new Set(nextAccountHomes.map((h) => h.id));
        if (sharedRes.supported) {
          for (const exp of sharedRes.expenses) {
            if (exp.category_id && !legacyCatIds.has(exp.category_id)) {
              homesToLoadOwned.add(exp.household_id);
            }
          }
        }
        const early = await earlyOwned;
        const earlyHomes = new Set(early.map(([homeId]) => homeId));
        const lateHomes = [...homesToLoadOwned].filter((homeId) => !earlyHomes.has(homeId));
        const ownedEntries = [
          ...early.filter(([homeId]) => homesToLoadOwned.has(homeId)),
          ...(typeof backend.loadOwnedCategories === "function" && lateHomes.length > 0
            ? await Promise.all(lateHomes.map(readOwned))
            : []),
        ];
        if (!belongsToOwner()) return;
        const nextOwnedByHome: Record<string, OwnedHouseholdData> = {};
        for (const [hid, owned] of ownedEntries) {
          if (owned) nextOwnedByHome[hid] = owned;
        }
        setHouseholdRole(resolvedRole);
        setScopeChoice(null);
        setScopeHouseholds(nextScopeHouseholds);
        setAccountHomes(nextAccountHomes);
        setOwnedByHome(nextOwnedByHome);
        setSharedExpenses(sharedRes.supported ? sharedRes.expenses : []);
        setSharedSettlements(sharedRes.supported ? sharedRes.settlements : []);
        setSettleHomes(nextSettleHomes);

        const localOnboarding = loadLocalOnboarding(appStorage, session.user.id);
        const init = initializeOnboardingForUser({
          stored: fallbackSettings?.onboarding ?? localOnboarding,
          accountsCount: data.accounts.length,
          transactionsCount: data.transactions.length,
        });
        setOnboardingState(init.state);
        saveLocalOnboarding(appStorage, session.user.id, init.state);
        setExistingUserBannerPending(
          init.autoCompletedExistingUser &&
            !isTipDismissed(init.state, EXISTING_USER_BANNER_TIP),
        );

        const mergedSettings: UserSettings = {
          ...defaultUserSettings,
          ...(fallbackSettings ?? {}),
          onboarding: init.state,
        };
        setLedger((prev) => ({
          // If a warm section refresh fails, keep its last successful reading.
          ...(sameOwner ? prev : emptyLedger),
          ...data,
          user_settings: mergedSettings,
          captured_alerts: alertsRes.supported ? alertsRes.alerts : (sameOwner ? prev.captured_alerts : []),
          ...(!lazyWorkspace && nwPlanRes?.supported
            ? {
                net_worth_account_inclusions: nwPlanRes.inclusions,
                loan_payoff_plans: nwPlanRes.loanPlans,
              }
            : {}),
        }));
        const partErrors = refreshParts.filter(([, , message]) => message);
        if (partErrors.length) {
          setError(partErrors.map(([part, , message]) => `${workspaceSectionPage[part]}: ${message}`).join(" · "));
        }
        setLoadedWorkspaceOwner(session.user.id);
        setOnboardingReady(true);

        if (init.autoCompletedExistingUser && backend?.saveUserSettings) {
          void backend.saveUserSettings(mergedSettings).catch(() => {});
        }
      }
    } catch (e) {
      if (belongsToOwner() && !(quiet && sameOwner)) {
        const message = errorMessage(e);
        setError(message);
        setWorkspaceLoadFailure({ owner: session.user.id, message });
      }
    } finally {
      finished = true;
      if (belongsToOwner()) {
        setLoading(false);
        setLoadProgress(null);
      }
    }
  }
  async function refreshSharedExpenses() {
    if (demo || !backend?.loadSharedExpenses || !session) return;
    const current = generation.current;
    try {
      const res = await backend.loadSharedExpenses();
      if (current === generation.current) {
        setSharedExpenses(res.supported ? res.expenses : []);
        setSharedSettlements(res.supported ? res.settlements : []);
      }
    } catch {
      // Keep existing shared expenses snapshot if refresh fails transiently.
    }
  }
  async function linkTransferSettleUp(input: SettleFromTransferInput) {
    if (demo || !online || !backend?.settleHouseholdFromTransfer) {
      throw new Error(uiText("Sign in and reconnect to count a transfer as a settle-up."));
    }
    await backend.settleHouseholdFromTransfer(input);
    await refreshSharedExpenses();
  }
  async function unlinkTransferSettleUp(settlementId: string) {
    if (demo || !online || !backend?.deleteHouseholdSettlement) {
      throw new Error(uiText("Sign in and reconnect to count a transfer as a settle-up."));
    }
    // Unlinking never removes the transfer: it was in Activity first.
    await backend.deleteHouseholdSettlement(settlementId, false);
    await refreshSharedExpenses();
  }
  async function handleSaveOwnedCategory(
    householdId: string,
    name: string,
    id?: string,
  ): Promise<void> {
    if (demo || !online || !session || !backend?.saveOwnedCategory) {
      throw new Error("Sign in and reconnect to save household categories.");
    }
    const saved = await backend.saveOwnedCategory(householdId, name, id);
    setOwnedByHome((prev) => {
      const cur = prev[householdId] ?? {
        enabled: true,
        can_write: true,
        can_assign_expenses: true,
        can_attribute_personal_expenses: true,
        categories: [],
      };
      const categories = id
        ? cur.categories.map((c) => (c.id === saved.id ? saved : c))
        : [...cur.categories, saved];
      return { ...prev, [householdId]: { ...cur, categories } };
    });
  }
  async function handleSaveAttributedExpense(
    input: AttributedPersonalExpenseSave,
  ) {
    if (!demo && !online) {
      throw new Error("You're offline. Reconnect to save changes.");
    }
    if (busy) throw new Error("Another operation is running.");
    if (demo || !backend || !session) {
      throw new Error("Please sign in.");
    }
    const targetAccount = ledgerRef.current.accounts.find(
      (a) => a.id === input.accountId,
    );
    if (!targetAccount) throw new Error("Choose an account.");
    setBusy(true);
    const current = generation.current;
    try {
      const savedTx = await saveAttributedExpense(
        backend,
        input,
        targetAccount,
        (id) =>
          Boolean(findOwnedCategory(id, ownedByHome, ledgerRef.current.categories)),
      );

      if (current !== generation.current) return;
      mergeRecords("transactions", [savedTx]);
      await refreshSharedExpenses();
      setModal(null);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (session && !demo) void load();
  }, [session?.user.id, demo]);
  const loadRef = useRef(load);
  loadRef.current = load;
  const quietReloadState = useRef({ loading, owner: loadedWorkspaceOwner, user: session?.user.id });
  quietReloadState.current = { loading, owner: loadedWorkspaceOwner, user: session?.user.id };
  useEffect(() => {
    if (!offlineEngine) return;
    // The device copy changed behind the scenes (server changes, a settled clash).
    return offlineEngine.onChange(() => {
      const st = quietReloadState.current;
      if (st.user && st.owner === st.user && !st.loading) void loadRef.current({ quiet: true });
    });
  }, [offlineEngine]);
  useEffect(() => {
    if (
      demo ||
      !session ||
      !backend?.loadOwnedCategories ||
      page !== "Categories" ||
      scopeHouseholds.length === 0
    ) {
      return;
    }
    const missing = scopeHouseholds.filter((h) => !(h.id in ownedByHome));
    if (!missing.length) return;
    let active = true;
    void Promise.all(
      missing.map(async (home) => {
        try {
          const owned = await backend!.loadOwnedCategories!(home.id);
          return [home.id, owned] as const;
        } catch {
          return [home.id, null] as const;
        }
      }),
    ).then((entries) => {
      if (!active) return;
      setOwnedByHome((prev) => {
        const next = { ...prev };
        for (const [hid, owned] of entries) {
          if (owned) next[hid] = owned;
        }
        return next;
      });
    });
    return () => {
      active = false;
    };
  }, [demo, session?.user.id, page, scopeHouseholds, ownedByHome]);
  const [schemaStatus, setSchemaStatus] = useState<SchemaStatus | null>(null);
  const [schemaDismissed, setSchemaDismissed] = useState(false);
  useEffect(() => {
    if (!backend || !session || demo) {
      setSchemaStatus(null);
      setSchemaDismissed(false);
      return;
    }
    if (lazyWorkspace && (!onSettingsPage || schemaStatus?.checked)) return;
    let active = true;
    const api = backend;
    checkSchemaStatus((table) => api.probeCollection(table)).then((status) => {
      if (active) setSchemaStatus(status);
    });
    return () => {
      active = false;
    };
  }, [session?.user.id, demo, lazyWorkspace, onSettingsPage]);
  function startDemo() {
    clearDemoHousehold();
    setDemo(true);
    setHouseholdRole(null);
    setOwnedByHome({});
    setSharedExpenses([]);
    setSharedSettlements([]);
    setSettleHomes([]);
    setAttributionFilter("all");
    setExistingUserBannerPending(false);
    if (demoNewOnboarding) {
      const saved =
        loadLocalOnboarding(appStorage, "demo-new") ??
        createInitialOnboardingState();
      const empty = emptyDemoLedger();
      setOnboardingState(saved);
      setLedger({
        ...empty,
        user_settings: {
          ...defaultUserSettings,
          ...(empty.user_settings ?? {}),
          onboarding: saved,
        },
      });
      try {
        window.sessionStorage?.setItem("qadr.demo_onboarding_active", "1");
      } catch {
        // Ignore storage errors.
      }
    } else {
      const sample = demoLedger();
      // The sample workspace comes with the sample household "Our flat".
      seedDemoHousehold(today());
      setOnboardingState(
        sample.user_settings?.onboarding ?? createInitialOnboardingState(),
      );
      setLedger(sample);
    }
    setOnboardingReady(true);
    mobileHistory.current = [];
    setPage(helpDeepLinkArticle ? "Help" : settingsDeepLink() ? "Settings" : "Overview");
    setError("");
  }
  useEffect(() => {
    if (!demoNewOnboarding || checking || session || demo) return;
    try {
      if (window.sessionStorage?.getItem("qadr.demo_onboarding_active") === "1") {
        startDemo();
      }
    } catch {
      // Ignore storage errors.
    }
  }, [demoNewOnboarding, checking, session, demo]);
  async function save(
    table: "accounts" | "categories" | "transactions",
    value: Record<string, unknown>,
    id?: string,
    options?: { receiptFile?: File | null; removeReceipt?: boolean },
  ) {
    if (!demo && !canSave) {
      throw new Error("You're offline. Reconnect to save changes.");
    }
    if (busy) throw new Error("Another operation is running.");
    setBusy(true);
    const current = generation.current;
    try {
      if (table === "transactions" && id) {
        // A manual position only means something within its own day.
        const before = ledgerRef.current.transactions.find((t) => t.id === id);
        if (
          before &&
          typeof before.sort_order === "number" &&
          typeof value.date === "string" &&
          value.date !== before.date
        )
          value = { ...value, sort_order: null };
      }
      if (demo) {
        const existing = id
          ? (ledger[table] as unknown as Array<Record<string, unknown>>).find(
              (v) => v.id === id,
            )
          : undefined;
        const next: Record<string, unknown> = {
          ...(existing ?? {}),
          ...value,
          id: id ?? demoId(),
        };
        if (table === "transactions") {
          // Match backend read normalization after clearing optional FX data.
          if (next.to_amount === null) delete next.to_amount;
          if (options?.receiptFile) {
            next.receipt = URL.createObjectURL(options.receiptFile);
          } else if (options?.removeReceipt) {
            delete next.receipt;
          }
        }
        setLedger(
          (l) =>
            ({
              ...l,
              [table]: id
                ? l[table].map((v) => (v.id === id ? next : v))
                : [...l[table], next],
            }) as Ledger,
        );
      } else if (table === "transactions") {
        if (!backend || !session) throw new Error("Please sign in.");
        const api = backend;
        const stillOwner = ownerGuard();
        const payee = String(value.payee ?? "").trim();
        const original = id
          ? ledger.transactions.find((t) => t.id === id)
          : undefined;
        const receiptFile = options?.receiptFile ?? null;
        const removeReceipt = Boolean(options?.removeReceipt);
        queue.enqueue({
          label: `${id ? "Update" : "Add"} transaction${payee ? ` · ${payee.slice(0, 40)}` : ""}`,
          run: async () => {
            checkOwner(stillOwner);
            const latest = id ? latestTransaction(id) : undefined;
            const body =
              original && latest
                ? rebaseEdit<Record<string, unknown>>(
                    { ...original },
                    { ...original, ...value },
                    { ...latest },
                  )
                : { ...value };
            delete body.id;
            const record = await api.saveTransactionWithReceipt(
              body,
              id,
              receiptFile,
              removeReceipt,
            );
            if (stillOwner()) {
              mergeRecords("transactions", [record]);
              if (record.share_household_id || original?.share_household_id) {
                void refreshSharedExpenses();
              }
            }
          },
        });
      } else {
        if (!backend || !session) throw new Error("Please sign in.");
        const record = await backend.save(table, value, id);
        if (current !== generation.current) return;
        setLedger(
          (l) =>
            ({
              ...l,
              [table]: id
                ? l[table].map((v) => (v.id === id ? record : v))
                : [...l[table], record],
            }) as Ledger,
        );
      }
      setModal(null);
    } finally {
      setBusy(false);
    }
  }
  async function saveRule(value: Omit<TransactionRule, "id">, id?: string) {
    if (!demo && !canSave) {
      throw new Error("You're offline. Reconnect to save rules.");
    }
    if (busy) throw new Error("Another operation is running.");
    validateRule(
      { ...value, id },
      withAttributableCategories(ledger, ownedByHome).categories,
    );
    setBusy(true);
    const current = generation.current;
    try {
      let record: TransactionRule;
      if (demo) {
        record = { ...value, id: id ?? demoId() };
      } else {
        if (!backend || !session) throw new Error("Please sign in.");
        record = await backend.save("rules", { ...value }, id);
        if (current !== generation.current) return;
      }
      setLedger((l) => ({
        ...l,
        rules: id
          ? (l.rules ?? []).map((r) => (r.id === id ? record : r))
          : [...(l.rules ?? []), record],
      }));
    } finally {
      setBusy(false);
    }
  }
  async function deleteRule(id: string) {
    if (!demo && !canSave) {
      throw new Error("You're offline. Reconnect to delete rules.");
    }
    if (busy) return;
    setBusy(true);
    const current = generation.current;
    try {
      if (!demo) {
        if (!backend || !session) throw new Error("Please sign in.");
        await backend.remove("rules", id);
        if (current !== generation.current) return;
      }
      setLedger((l) => ({
        ...l,
        rules: (l.rules ?? []).filter((r) => r.id !== id),
      }));
    } finally {
      setBusy(false);
    }
  }
  async function importCapturedAlert(
    alert: CapturedAlert,
    tx: ImportTransaction,
  ) {
    if (!demo && !online) {
      throw new Error("You're offline. Reconnect to import alerts.");
    }
    // A rule can send it to a household category: save it as personal, then move it into the household.
    const split = splitHouseholdRows(
      [tx],
      ledger.accounts,
      ownedByHomeRef.current,
      demo ? undefined : session?.user.id,
    );
    const move = split.moves[0];
    const { id: _splitId, ...plainTx } = split.rows[0];
    void _splitId;
    tx = plainTx;
    if (demo) {
      const id = `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setLedger((l) => ({
        ...l,
        transactions: [
          ...l.transactions,
          {
            ...tx,
            id,
            to_account_id: tx.to_account_id ?? null,
            ...(move
              ? {
                  category_id: move.categoryId,
                  share_household_id: move.householdId,
                  share_amount: move.shareAmount,
                  share_opt_out: false,
                }
              : {}),
          },
        ],
        captured_alerts: (l.captured_alerts ?? []).map((a) =>
          a.id === alert.id ? { ...a, status: "imported" } : a,
        ),
      }));
      return;
    }
    if (!backend || !session) throw new Error("Please sign in.");
    const current = generation.current;
    let savedTx = await backend.importCapturedAlert(alert.id, { ...tx });
    if (current !== generation.current) return;
    if (move && backend.attributePersonalExpense) {
      savedTx = await backend.attributePersonalExpense(
        savedTx.id,
        move.householdId,
        move.categoryId,
        move.shareAmount,
      );
      if (current !== generation.current) return;
    }
    setLedger((l) => ({
      ...l,
      transactions: [
        ...l.transactions.filter((t) => t.id !== savedTx.id),
        savedTx,
      ],
      captured_alerts: (l.captured_alerts ?? []).map((a) =>
        a.id === alert.id ? { ...a, status: "imported" } : a,
      ),
    }));
  }
  async function dismissCapturedAlert(alertId: string) {
    if (!demo && !online) {
      throw new Error("You're offline. Reconnect to dismiss alerts.");
    }
    if (!demo) {
      if (!backend || !session) throw new Error("Please sign in.");
      await backend.updateCapturedAlertStatus(alertId, "dismissed");
    }
    setLedger((l) => ({
      ...l,
      captured_alerts: (l.captured_alerts ?? []).map((a) =>
        a.id === alertId ? { ...a, status: "dismissed" } : a,
      ),
    }));
  }
  async function addCapturedAlert(draft: Omit<CapturedAlert, "id">) {
    if (demo) {
      const id = `demo-alert-${Date.now()}`;
      setLedger((l) => ({
        ...l,
        captured_alerts: [{ ...draft, id }, ...(l.captured_alerts ?? [])],
      }));
      return;
    }
    if (!online) throw new Error("You're offline. Reconnect to save alerts.");
    if (!backend || !session) throw new Error("Please sign in.");
    const saved = await backend.createCapturedAlert(draft);
    setLedger((l) => ({
      ...l,
      captured_alerts: [saved, ...(l.captured_alerts ?? [])],
    }));
  }
  async function categorize(t: Transaction, categoryId: string) {
    setError("");
    try {
      const { id, ...value } = t;
      const next = { ...value, category_id: categoryId };
      validateTransaction({ ...next, id }, ledger);
      await save("transactions", next, id);
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  async function saveGoal(value: GoalDraft, id?: string) {
    setBusy(true);
    setError("");
    try {
      if (demo) {
        const record: SavingsGoal = { ...value, id: id ?? demoId() };
        setLedger((l) => ({
          ...l,
          goals: id
            ? (l.goals ?? []).map((g) => (g.id === id ? record : g))
            : [...(l.goals ?? []), record],
        }));
      } else {
        if (!backend || !session) throw new Error("Please sign in.");
        const current = generation.current;
        const record = await backend.save("goals", value, id);
        if (current !== generation.current) return;
        setLedger((l) => ({
          ...l,
          goals: id
            ? (l.goals ?? []).map((g) => (g.id === id ? record : g))
            : [...(l.goals ?? []), record],
        }));
      }
      setGoalModal(null);
    } finally {
      setBusy(false);
    }
  }
  async function deleteGoal(goal: SavingsGoal) {
    setBusy(true);
    setError("");
    try {
      if (!demo) {
        if (!backend || !session) throw new Error("Please sign in.");
        const current = generation.current;
        await backend.remove("goals", goal.id);
        if (current !== generation.current) return;
      }
      setLedger((l) => ({
        ...l,
        goals: (l.goals ?? []).filter((g) => g.id !== goal.id),
        goal_contributions: (l.goal_contributions ?? []).filter(
          (c) => c.goal_id !== goal.id,
        ),
      }));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function contributeToGoal(payload: {
    goal: SavingsGoal;
    amount: number;
    date: string;
    notes: string;
    recordTransaction?: Omit<Transaction, "id">;
  }) {
    setBusy(true);
    setError("");
    try {
      const { goal, amount, date, notes, recordTransaction } = payload;
      const nextAmount = applyContributionAmount(goal.current_amount, amount);
      const nextStatus =
        nextAmount >= goal.target_amount && goal.status === "active"
          ? "completed"
          : goal.status;

      if (demo) {
        let txId: string | null = null;
        let createdTx: Transaction | null = null;
        if (recordTransaction) {
          txId = demoId();
          createdTx = { ...recordTransaction, id: txId };
        }
        const contrib: GoalContribution = {
          id: demoId(),
          goal_id: goal.id,
          amount,
          date,
          transaction_id: txId,
          notes,
        };
        const updatedGoal: SavingsGoal = {
          ...goal,
          current_amount: nextAmount,
          status: nextStatus,
        };
        setLedger((l) => ({
          ...l,
          transactions: createdTx
            ? [...l.transactions, createdTx]
            : l.transactions,
          goals: (l.goals ?? []).map((g) =>
            g.id === goal.id ? updatedGoal : g,
          ),
          goal_contributions: [
            ...(l.goal_contributions ?? []).filter((c) => c.id !== contrib.id),
            contrib,
          ],
        }));
      } else {
        if (!backend || !session) throw new Error("Please sign in.");
        const current = generation.current;
        const key = JSON.stringify([
          "goal",
          goal.id,
          amount,
          date,
          notes,
          recordTransaction,
        ]);
        const result = await backend.contributeGoal(goal.id, {
          amount,
          date,
          notes,
          record_transaction: recordTransaction,
          operation_key: operationKey(key),
        });
        mutationKeys.current.delete(key);
        const {
          goal: updatedGoal,
          contribution: contrib,
          transaction: createdTx,
        } = result;
        if (current !== generation.current) return;
        setLedger((l) => ({
          ...l,
          transactions: createdTx
            ? [...l.transactions, createdTx]
            : l.transactions,
          goals: (l.goals ?? []).map((g) =>
            g.id === goal.id ? updatedGoal : g,
          ),
          goal_contributions: [
            ...(l.goal_contributions ?? []).filter((c) => c.id !== contrib.id),
            contrib,
          ],
        }));
      }
      setGoalContributeTarget(null);
    } finally {
      setBusy(false);
    }
  }
  async function deleteGoalContribution(c: GoalContribution) {
    setBusy(true);
    setError("");
    try {
      const goal = (ledgerRef.current.goals ?? []).find(
        (g) => g.id === c.goal_id,
      );
      const nextAmount = goal
        ? applyContributionAmount(goal.current_amount, -c.amount)
        : null;
      if (!demo) {
        if (!backend || !session) throw new Error("Please sign in.");
        const current = generation.current;
        const updated = await backend.removeGoalContribution(c.id);
        if (current !== generation.current) return;
        setLedger((l) => ({
          ...l,
          goals: (l.goals ?? []).map((g) =>
            g.id === updated.id ? updated : g,
          ),
          goal_contributions: (l.goal_contributions ?? []).filter(
            (item) => item.id !== c.id,
          ),
        }));
        return;
      }
      setLedger((l) => ({
        ...l,
        goal_contributions: (l.goal_contributions ?? []).filter(
          (item) => item.id !== c.id,
        ),
        goals:
          goal && nextAmount !== null
            ? (l.goals ?? []).map((g) =>
                g.id === goal.id ? { ...g, current_amount: nextAmount } : g,
              )
            : l.goals,
      }));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  /** Applies the editor's metal choice to a saved item: undefined leaves it, null removes it. */
  async function saveMetalForItem(
    itemId: string,
    metal: MetalHoldingInput | null | undefined,
  ) {
    if (metal === undefined) return;
    const existing = (ledgerRef.current.net_worth_metal_holdings ?? []).find(
      (h) => h.item_id === itemId,
    );
    if (metal === null && !existing) return;
    let saved: MetalHolding | null = null;
    if (metal) {
      const draft: MetalHoldingDraft = { ...metal, item_id: itemId };
      validateMetalHolding(draft);
      if (demo) saved = { ...draft, id: existing?.id ?? demoId() };
      else {
        if (!backend?.saveMetalHolding)
          throw new Error("Metal holdings aren't available on this server yet.");
        saved = await backend.saveMetalHolding(draft);
      }
    } else if (!demo) {
      if (!backend?.deleteMetalHolding)
        throw new Error("Metal holdings aren't available on this server yet.");
      await backend.deleteMetalHolding(itemId);
    }
    setLedger((l) => ({
      ...l,
      net_worth_metal_holdings: [
        ...(l.net_worth_metal_holdings ?? []).filter((h) => h.item_id !== itemId),
        ...(saved ? [saved] : []),
      ],
    }));
  }
  async function saveNetWorthItem(
    draft: NetWorthItemDraft,
    id?: string,
    metal?: MetalHoldingInput | null,
  ) {
    setBusy(true);
    setError("");
    try {
      // Check the weight details before anything is saved, so a bad value can't leave
      // a new item behind without them.
      if (metal) validateMetalHolding({ ...metal, item_id: id ?? "new" });
      if (!demo && metal && !backend?.saveMetalHolding)
        throw new Error("Metal holdings aren't available on this server yet.");
      if (demo) {
        const previous = (ledgerRef.current.net_worth_items ?? []).find(
          (item) => item.id === id,
        );
        const saved: NetWorthItem = { ...draft, id: id ?? demoId() };
        const history = (ledgerRef.current.net_worth_snapshots ?? []).filter(
          (snap) => snap.item_id === saved.id,
        );
        const changed =
          !previous ||
          previous.current_value !== draft.current_value ||
          previous.as_of_date !== draft.as_of_date;
        const nextHistory = changed
          ? [
              ...history,
              {
                id: demoId(),
                item_id: saved.id,
                value: draft.current_value,
                date: draft.as_of_date,
                notes: previous ? "Edited valuation" : "Initial valuation",
                revision:
                  Math.max(0, ...history.map((snap) => snap.revision ?? 0)) + 1,
              },
            ]
          : history;
        const latest = [...nextHistory].sort(
          (a, b) =>
            b.date.localeCompare(a.date) ||
            (b.revision ?? 0) - (a.revision ?? 0),
        )[0];
        if (latest) {
          saved.current_value = latest.value;
          saved.as_of_date = latest.date;
        }
        setLedger((l) => ({
          ...l,
          net_worth_items: id
            ? (l.net_worth_items ?? []).map((i) => (i.id === id ? saved : i))
            : [...(l.net_worth_items ?? []), saved],
          net_worth_snapshots: [
            ...(l.net_worth_snapshots ?? []).filter(
              (snap) => snap.item_id !== saved.id,
            ),
            ...nextHistory,
          ],
        }));
        await saveMetalForItem(saved.id, metal);
        setNetWorthModal(null);
        return;
      }
      if (!backend || !session) throw new Error("Please sign in.");
      const current = generation.current;
      const key = JSON.stringify(["net-worth-item", id, draft]);
      const result = await backend.saveNetWorthItemAtomic(
        { ...draft },
        id,
        operationKey(key),
      );
      mutationKeys.current.delete(key);
      const saved = result.item;
      if (current !== generation.current) return;
      setLedger((l) => ({
        ...l,
        net_worth_items: id
          ? (l.net_worth_items ?? []).map((i) => (i.id === id ? saved : i))
          : [...(l.net_worth_items ?? []), saved],
        net_worth_snapshots: [
          ...(l.net_worth_snapshots ?? []).filter(
            (snap) => snap.item_id !== saved.id,
          ),
          ...result.snapshots,
        ],
      }));
      try {
        await saveMetalForItem(saved.id, metal);
      } catch (e) {
        // The item exists now, so a second Save must edit it rather than add another.
        if (!id) setNetWorthModal({ open: true, item: saved });
        throw new Error(
          `The item was saved, but its weight details weren't. Save again to add them. (${errorMessage(e)})`,
        );
      }
      // A server without the Net Worth switch ignores it, so say so rather than show it as saved.
      // The item exists now, so the form edits it from here on.
      if (draft.include_in_net_worth === false && saved.include_in_net_worth !== false) {
        if (!id) setNetWorthModal({ open: true, item: saved });
        throw new Error(
          "This server needs a database update before items can be left out of Net Worth. The rest of the item was saved.",
        );
      }
      setNetWorthModal(null);
    } catch (e) {
      setError(errorMessage(e));
      throw e;
    } finally {
      setBusy(false);
    }
  }
  /** Keeps an item tracked but out of Net Worth totals, or counts it again. Its value doesn't change. */
  async function setNetWorthItemInclusion(item: NetWorthItem, include: boolean) {
    const { id, ...rest } = item;
    try {
      await saveNetWorthItem({ ...rest, include_in_net_worth: include }, id);
    } catch {
      // saveNetWorthItem has already shown the error.
    }
  }
  async function deleteNetWorthItem(item: NetWorthItem, options: { keepZewar?: boolean } = {}) {
    setBusy(true);
    setError("");
    try {
      if (!demo) {
        if (!backend || !session) throw new Error("Please sign in.");
        // A Zewar line would come straight back while the link stands, so it is hidden on the
        // link first. Zewar stays connected for everything else.
        const line = item.zewar_id ?? (item.id === zewarItemId ? ZEWAR_JEWELLERY_LINE : null);
        if (!options.keepZewar && line === ZEWAR_JEWELLERY_LINE && zewarStatus && !zewarStatus.canHide) {
          // A server that can't keep removed lines yet: the jewellery item would come straight
          // back while the link stands, so the link ends first, as it always did.
          if (!(await zewarLink.disconnect())) {
            throw new Error(uiText("Zewar couldn't be disconnected just now, so the item was kept. Please try again."));
          }
        } else if (!options.keepZewar && line && zewarStatus?.canHide && !zewarStatus.hidden.includes(line)) {
          if (!(await zewarLink.setHidden([...zewarStatus.hidden, line]))) {
            throw new Error(uiText("Zewar couldn't be updated just now, so the item was kept. Please try again."));
          }
        }
        const current = generation.current;
        await backend.remove("net_worth_items", item.id);
        if (current !== generation.current) return;
      }
      setLedger((l) => ({
        ...l,
        net_worth_items: (l.net_worth_items ?? []).filter(
          (i) => i.id !== item.id,
        ),
        net_worth_snapshots: (l.net_worth_snapshots ?? []).filter(
          (s) => s.item_id !== item.id,
        ),
        net_worth_metal_holdings: (l.net_worth_metal_holdings ?? []).filter(
          (h) => h.item_id !== item.id,
        ),
      }));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function updateNetWorthValuation(
    item: NetWorthItem,
    value: number,
    date: string,
    notes: string,
  ) {
    setBusy(true);
    setError("");
    try {
      const nextAsOf = date >= item.as_of_date ? date : item.as_of_date;
      const nextVal = date >= item.as_of_date ? value : item.current_value;
      if (demo) {
        const snap: NetWorthSnapshot = {
          id: demoId(),
          item_id: item.id,
          value,
          date,
          notes,
          revision:
            Math.max(
              0,
              ...(ledgerRef.current.net_worth_snapshots ?? [])
                .filter((snap) => snap.item_id === item.id)
                .map((snap) => snap.revision ?? 0),
            ) + 1,
        };
        setLedger((l) => ({
          ...l,
          net_worth_snapshots: [...(l.net_worth_snapshots ?? []), snap],
          net_worth_items: (l.net_worth_items ?? []).map((i) =>
            i.id === item.id
              ? { ...i, current_value: nextVal, as_of_date: nextAsOf }
              : i,
          ),
        }));
        setNetWorthValuationTarget(null);
        return;
      }
      if (!backend || !session) throw new Error("Please sign in.");
      const current = generation.current;
      const key = JSON.stringify(["valuation", item.id, value, date, notes]);
      const result = await backend.saveNetWorthValuationAtomic(
        item.id,
        value,
        date,
        notes,
        operationKey(key),
      );
      mutationKeys.current.delete(key);
      const updated = result.item;
      if (current !== generation.current) return;
      setLedger((l) => ({
        ...l,
        net_worth_snapshots: [
          ...(l.net_worth_snapshots ?? []).filter(
            (snap) => snap.item_id !== item.id,
          ),
          ...result.snapshots,
        ],
        net_worth_items: (l.net_worth_items ?? []).map((i) =>
          i.id === item.id ? updated : i,
        ),
      }));
      setNetWorthValuationTarget(null);
    } catch (e) {
      setError(errorMessage(e));
      throw e;
    } finally {
      setBusy(false);
    }
  }
  async function deleteNetWorthSnapshot(snap: NetWorthSnapshot) {
    setBusy(true);
    setError("");
    try {
      if (!demo) {
        if (!backend || !session) throw new Error("Please sign in.");
        const current = generation.current;
        const result = await backend.deleteNetWorthSnapshotAtomic(snap.id);
        if (current !== generation.current) return;
        setLedger((l) => ({
          ...l,
          net_worth_items: (l.net_worth_items ?? []).map((i) =>
            i.id === result.item.id ? result.item : i,
          ),
          net_worth_snapshots: [
            ...(l.net_worth_snapshots ?? []).filter(
              (s) => s.item_id !== result.item.id,
            ),
            ...result.snapshots,
          ],
        }));
        return;
      }
      const remaining = (ledgerRef.current.net_worth_snapshots ?? [])
        .filter((s) => s.item_id === snap.item_id && s.id !== snap.id)
        .sort(
          (a, b) =>
            b.date.localeCompare(a.date) ||
            (b.revision ?? 0) - (a.revision ?? 0) ||
            b.id.localeCompare(a.id),
        );
      if (!remaining.length)
        throw new Error("Keep at least one valuation for this item.");
      const latest = remaining[0];
      setLedger((l) => ({
        ...l,
        net_worth_items: (l.net_worth_items ?? []).map((i) =>
          i.id === snap.item_id
            ? { ...i, current_value: latest.value, as_of_date: latest.date }
            : i,
        ),
        net_worth_snapshots: (l.net_worth_snapshots ?? []).filter(
          (s) => s.id !== snap.id,
        ),
      }));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function toggleAccountNetWorthInclusion(
    account: Account,
    include: boolean,
  ) {
    setBusy(true);
    setError("");
    try {
      let saved: NetWorthAccountInclusion = {
        account_id: account.id,
        include_in_net_worth: include,
      };
      if (!demo) {
        if (!backend || !session) throw new Error("Please sign in.");
        if (!backend.saveNetWorthAccountInclusion) {
          throw new Error(
            "Including tracking accounts in Net Worth requires the latest database migration.",
          );
        }
        const current = generation.current;
        saved = await backend.saveNetWorthAccountInclusion(account.id, include);
        if (current !== generation.current) return;
      }
      setLedger((l) => {
        const rest = (l.net_worth_account_inclusions ?? []).filter(
          (x) => x.account_id !== account.id,
        );
        return {
          ...l,
          net_worth_account_inclusions: include ? [...rest, saved] : rest,
        };
      });
    } catch (e) {
      setError(errorMessage(e));
      throw e;
    } finally {
      setBusy(false);
    }
  }
  async function saveLoanPayoffPlan(draft: LoanPayoffPlanDraft) {
    setBusy(true);
    setError("");
    try {
      let saved: LoanPayoffPlan;
      if (demo) {
        const existing = (ledgerRef.current.loan_payoff_plans ?? []).find(
          (p) => p.account_id === draft.account_id,
        );
        saved = { ...draft, id: existing?.id ?? demoId() };
      } else {
        if (!backend || !session) throw new Error("Please sign in.");
        if (!backend.saveLoanPayoffPlan) {
          throw new Error(
            "Loan payoff plans require the latest database migration.",
          );
        }
        const current = generation.current;
        saved = await backend.saveLoanPayoffPlan(draft);
        if (current !== generation.current) return;
      }
      setLedger((l) => ({
        ...l,
        loan_payoff_plans: [
          ...(l.loan_payoff_plans ?? []).filter(
            (p) => p.account_id !== saved.account_id,
          ),
          saved,
        ],
      }));
      setLoanPlanModal(null);
    } catch (e) {
      setError(errorMessage(e));
      throw e;
    } finally {
      setBusy(false);
    }
  }
  async function deleteLoanPayoffPlan(account: Account) {
    setBusy(true);
    setError("");
    try {
      if (!demo) {
        if (!backend || !session) throw new Error("Please sign in.");
        if (!backend.deleteLoanPayoffPlan) {
          throw new Error(
            "Loan payoff plans require the latest database migration.",
          );
        }
        const current = generation.current;
        await backend.deleteLoanPayoffPlan(account.id);
        if (current !== generation.current) return;
      }
      setLedger((l) => ({
        ...l,
        loan_payoff_plans: (l.loan_payoff_plans ?? []).filter(
          (p) => p.account_id !== account.id,
        ),
      }));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function createTransferAndSaveLoanPlan(input: {
    transfer: Omit<RecurringSchedule, "id">;
    plan: Omit<LoanPayoffPlanDraft, "recurring_schedule_id">;
  }) {
    setBusy(true);
    setError("");
    try {
      let createdSchedule: RecurringSchedule;
      let savedPlan: LoanPayoffPlan;
      if (demo) {
        createdSchedule = { ...input.transfer, id: demoId() };
        const existing = (ledgerRef.current.loan_payoff_plans ?? []).find(
          (p) => p.account_id === input.plan.account_id,
        );
        savedPlan = {
          ...input.plan,
          recurring_schedule_id: createdSchedule.id,
          id: existing?.id ?? demoId(),
        };
      } else {
        if (!backend || !session) throw new Error("Please sign in.");
        if (!backend.saveLoanPayoffPlan) {
          throw new Error(
            "Loan payoff plans require the latest database migration.",
          );
        }
        const current = generation.current;
        createdSchedule = await backend.save("recurring", input.transfer);
        savedPlan = await backend.saveLoanPayoffPlan({
          ...input.plan,
          recurring_schedule_id: createdSchedule.id,
        });
        if (current !== generation.current) return;
      }
      setLedger((l) => ({
        ...l,
        recurring: [...(l.recurring ?? []), createdSchedule],
        loan_payoff_plans: [
          ...(l.loan_payoff_plans ?? []).filter(
            (p) => p.account_id !== savedPlan.account_id,
          ),
          savedPlan,
        ],
      }));
      setLoanPlanModal(null);
    } catch (e) {
      setError(errorMessage(e));
      throw e;
    } finally {
      setBusy(false);
    }
  }
  async function restoreBackup(backup: QadrBackup, mode: RestoreMode) {
    const { executeRestore } = await import("./backup");
    const { presets: existingPresets } = await presetStore.load();
    if (demo) {
      const { ledger: nextLedger } = await executeRestore({
        backup,
        mode,
        existingLedger: ledgerRef.current,
        existingPresets,
        presetStore,
        demo: true,
        demoId,
      });
      setLedger(nextLedger);
      return;
    }
    if (!backend || !session) throw new Error("Please sign in.");
    const api = backend;
    const stillOwner = ownerGuard();
    const total =
      backup.data.accounts.length +
      backup.data.categories.length +
      backup.data.transactions.length +
      backup.data.recurring.length +
      backup.data.recurring_occurrences.length +
      backup.data.budgets.length +
      backup.data.csv_presets.length +
      1;
    queue.enqueue({
      label: `Restore backup (${backup.data.transactions.length} transactions)`,
      total,
      run: async (ctx) => {
        checkOwner(stillOwner);
        try {
          const complete = await readCompleteWorkspace(api, stillOwner, "restore");
          if (mode === "empty" && (complete.loan_payoff_plans?.length || complete.net_worth_account_inclusions?.length)) {
            throw new Error("An empty-workspace restore cannot replace an existing payoff plan or Net Worth override.");
          }
          const { ledger: nextLedger } = await executeRestore({
            backup,
            mode,
            existingLedger: complete,
            existingPresets,
            presetStore,
            backend: api,
            demo: false,
            demoId,
            viewerId: session.user.id,
            shouldContinue: stillOwner,
            onProgress: (done) => ctx.progress(done),
          });
          if (stillOwner()) {
            setLedger({
              ...nextLedger,
              loan_payoff_plans: complete.loan_payoff_plans,
              net_worth_account_inclusions: complete.net_worth_account_inclusions,
            });
          }
        } catch (e) {
          if (stillOwner()) await load();
          throw e;
        }
      },
    });
  }
  const {
    recurringModal,
    setRecurringModal,
    confirmOcc,
    setConfirmOcc,
    recurringTab,
    setRecurringTab,
    recurringFilter,
    setRecurringFilter,
    saveRecurring,
    savePreferences,
    acceptDetectedPattern,
    editDetectedPattern,
    dismissPattern,
    dismissMatchCandidate,
    restoreDismissed,
    runAutoReconciliation,
    togglePauseRecurring,
    confirmCreateOccurrence,
    confirmLinkOccurrence,
    confirmTransferHistory,
    unlinkOccurrence,
  } = useRecurringActions({
    demo,
    session,
    ledger,
    setLedger,
    busy,
    setBusy,
    setError,
    generation,
    demoId,
  });
  const {
    bulkUpdate,
    moveToHome,
    importTransactions,
    createCategories,
    createCategoriesQueued,
  } = useImportAndBulk({
      demo,
      session,
      queue,
      ledger,
      setLedger,
      ledgerRef,
      busy,
      setBusy,
      generation,
      demoId,
      ownerGuard,
      checkOwner,
      load,
      latestTransaction,
      mergeRecords,
      updateTransactions,
      ownedByHomeRef,
    },
  );
  async function saveBudget(value: BudgetDraft, id?: string) {
    if (busy) return;
    validateBudget({ ...value, id }, ledger);
    setBusy(true);
    const current = generation.current;
    try {
      let record: Budget;
      if (demo) {
        // Like the server, an edit keeps fields the form doesn't send (such as household sharing).
        const existing = id ? (ledger.budgets ?? []).find((b) => b.id === id) : undefined;
        record = { ...existing, ...value, id: id ?? demoId() };
      } else {
        if (!backend || !session) throw new Error("Please sign in.");
        record = await backend.save("budgets", { ...value }, id);
        if (current !== generation.current) return;
      }
      setLedger((l) => ({
        ...l,
        budgets: id
          ? (l.budgets ?? []).map((b) => (b.id === id ? record : b))
          : [...(l.budgets ?? []), record],
      }));
      setBudgetModal(null);
    } finally {
      setBusy(false);
    }
  }
  /**
   * Deletes a money account with its recurring schedules and every transaction touching it.
   * The account leaves the screen at once and the server work runs in the background queue,
   * so its progress shows in the corner panel instead of inside the dialog.
   */
  const {
    accountToDelete,
    setAccountToDelete,
    categoriesToDelete,
    setCategoriesToDelete,
    transactionsToDelete,
    setTransactionsToDelete,
    deleteMoneyAccount,
    deleteCategories,
    deleteTransactions,
  } = useDeletionActions({
    demo,
    session,
    queue,
    ledger,
    setLedger,
    ledgerRef,
    savedTx,
    ownerGuard,
    checkOwner,
    load,
    setError,
    setSelected,
    setSelectedCategories,
    accountFilter,
    setAccountFilter,
    updateTransactions,
  });
  /** Import history: the batches, plus the sections the undo check reads links from. */
  async function loadImportBatches() {
    if (demo || !backend || !session) return;
    requestWorkspacePart("recurring");
    requestWorkspacePart("goals");
    const stillOwner = ownerGuard();
    let batches: ImportBatch[] = [];
    try {
      batches = await backend.list("import_batches");
    } catch (e) {
      if (!(e instanceof MissingCollectionError)) throw e;
    }
    if (stillOwner()) setLedger((l) => ({ ...l, import_batches: batches }));
  }
  const routeSections = workspacePageSections(page);
  const hasPendingDeletion = Boolean(accountToDelete || categoriesToDelete || transactionsToDelete);
  useEffect(() => {
    if (demo || !lazyWorkspace) return;
    const needed = new Set(workspacePageSections(page));
    if (hasPendingDeletion) needed.add("recurring");
    for (const part of needed) requestWorkspacePart(part);
  }, [page, demo, lazyWorkspace, hasPendingDeletion, requestWorkspacePart]);

  function workspacePartPending(part: WorkspaceSection): WorkspacePending | null {
    if (demo || !lazyWorkspace || !session) return null;
    const state = loadedWorkspaceOwner === session.user.id ? workspaceParts[part] : undefined;
    return state === "ready" ? null : (state ?? { kind: "loading" });
  }
  const pendingRoutePart = routeSections.find((part) => workspacePartPending(part));
  const pendingDeletionPart = hasPendingDeletion ? workspacePartPending("recurring") : null;
  const retryWorkspace = () => {
    if (pendingRoutePart && loadedWorkspaceOwner === session?.user.id)
      requestWorkspacePart(pendingRoutePart);
    else void load();
  };

  async function remove(
    table: "categories" | "transactions" | "recurring" | "budgets",
    id: string,
  ) {
    if (busy) return;
    const noun =
      table === "categories"
        ? "category"
        : table === "transactions"
          ? "transaction"
          : table === "recurring"
            ? "recurring schedule"
            : "budget";
    const message =
      table === "recurring"
        ? "Past recorded transactions will stay in your ledger."
        : table === "budgets"
          ? "Your transactions are not affected."
          : table === "categories" &&
              (ledger.budgets ?? []).some((b) => b.category_id === id)
            ? "Its budgets will be removed too. This cannot be undone."
            : "This cannot be undone.";
    const ok = await confirmDialog({
      title: `Delete this ${noun}?`,
      message,
      confirmLabel: `Delete ${noun}`,
      tone: "danger",
    });
    if (!ok || busy) return;
    const currentLedger = ledgerRef.current;
    setBusy(true);
    setError("");
    try {
      if (table === "categories") {
        if (currentLedger.transactions.some((t) => t.category_id === id))
          throw new Error("Reassign this category’s transactions first.");
        if ((currentLedger.recurring ?? []).some((r) => r.category_id === id))
          throw new Error(
            "Reassign this category’s recurring schedules first.",
          );
      }
      const applyRemoval = (l: Ledger): Ledger => {
        if (table === "recurring") {
          return {
            ...l,
            recurring: (l.recurring ?? []).filter((r) => r.id !== id),
            recurring_occurrences: (l.recurring_occurrences ?? []).filter(
              (o) => o.recurring_id !== id,
            ),
          };
        }
        if (table === "budgets") {
          return {
            ...l,
            budgets: (l.budgets ?? []).filter((b) => b.id !== id),
          };
        }
        if (table === "categories") {
          return {
            ...l,
            categories: l.categories.filter((c) => c.id !== id),
            budgets: (l.budgets ?? []).filter((b) => b.category_id !== id),
          };
        }
        if (table === "transactions") {
          return {
            ...l,
            transactions: l.transactions.filter((t) => t.id !== id),
            recurring_occurrences: (l.recurring_occurrences ?? []).filter(
              (o) => o.transaction_id !== id,
            ),
          };
        }
        return l;
      };
      if (demo) setLedger(applyRemoval);
      else {
        if (!backend || !session) throw new Error("Please sign in.");
        const current = generation.current;
        await backend.remove(table, id);
        if (table === "transactions") savedTx.current.delete(id);
        if (current !== generation.current) return;
        setLedger(applyRemoval);
        setSelected((old) => new Set([...old].filter((value) => value !== id)));
        if (table === "transactions" && scopeHouseholds.length > 0) {
          void refreshSharedExpenses();
        }
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  /** Friendly text when a save fails because the sort_order column is missing. */
  function orderError(e: unknown) {
    const text = errorMessage(e);
    return /sort_order/i.test(text)
      ? "Reordering needs a small database update first (the sort_order column). Run the 20261211000000_sort_order.sql migration, then try again."
      : text;
  }
  /**
   * Saves new sort_order numbers. The rows move on screen at once; the
   * writes run in the background queue. On failure the ledger reloads.
   */
  function persistOrder(
    table: "accounts" | "categories" | "budgets" | "transactions",
    updates: OrderUpdate[],
  ) {
    if (!updates.length) return;
    setLedger((l) =>
      table === "budgets"
        ? { ...l, budgets: applyOrder(l.budgets ?? [], updates) }
        : ({ ...l, [table]: applyOrder(l[table] as Orderable[], updates) } as Ledger),
    );
    if (table === "transactions")
      for (const u of updates) {
        const saved = savedTx.current.get(u.id);
        if (saved) savedTx.current.set(u.id, { ...saved, sort_order: u.sort_order });
      }
    if (demo) return;
    if (!backend || !session) return;
    const api = backend;
    const stillOwner = ownerGuard();
    queue.enqueue({
      label: `Reorder ${updates.length === 1 ? "1 item" : `${updates.length} items`}`,
      run: async () => {
        try {
          for (let i = 0; i < updates.length; i += 8) {
            checkOwner(stillOwner);
            await Promise.all(
              updates
                .slice(i, i + 8)
                .map((u) => api.save(table, { sort_order: u.sort_order }, u.id)),
            );
          }
        } catch (e) {
          if (stillOwner()) {
            setError(orderError(e));
            void load();
          }
          throw e;
        }
      },
    });
  }
  const itemActions: ItemActionsApi = {
    busy,
    // PocketBase has no sort_order field, so manual order is Supabase only.
    canReorder: demo || (online && backend?.kind === "supabase"),
    edit(kind, item) {
      if (kind === "budget") setBudgetModal({ item: item as Budget });
      else
        setModal({ kind, item } as EditorModalState);
    },
    duplicate(kind, item) {
      if (kind === "budget") {
        const b = item as Budget;
        setBudgetModal({
          draft: {
            amount: b.amount,
            start_month: b.start_month > month ? b.start_month : month,
            end_month: b.end_month && b.end_month >= month ? b.end_month : null,
          },
        });
        return;
      }
      if (kind === "transaction") {
        const t = item as Transaction;
        const copy: Transaction = { ...t, id: "" };
        delete copy.receipt;
        delete copy.sort_order;
        setModal({ kind: "transaction", item: copy });
      } else if (kind === "category") {
        const c = item as Category;
        const copy: Category = { ...c, id: "", name: `${c.name} copy` };
        delete copy.sort_order;
        delete copy.household_id;
        setModal({ kind: "category", item: copy });
      } else {
        const a = item as Account;
        const copy: Account = { ...a, id: "", name: `${a.name} copy` };
        delete copy.sort_order;
        delete copy.household_id;
        delete copy.household_owned;
        delete copy.user_id;
        setModal({ kind: "account", item: copy });
      }
    },
    remove(kind, item) {
      if (kind === "transaction") void remove("transactions", item.id);
      else if (kind === "budget") void remove("budgets", item.id);
      else if (kind === "category") setCategoriesToDelete([item.id]);
      else setAccountToDelete(item as Account);
    },
    reorder(kind, list, id, targetId, position) {
      const table =
        kind === "account"
          ? "accounts"
          : kind === "category"
            ? "categories"
            : "budgets";
      persistOrder(table, planMove(list, id, targetId, position));
    },
    reorderTransaction(id, targetId, position) {
      const all = ledgerRef.current.transactions;
      const moved = all.find((t) => t.id === id);
      const target = all.find((t) => t.id === targetId);
      if (!moved || !target || moved.date !== target.date) return;
      persistOrder(
        "transactions",
        planMove(transactionsOnDay(all, moved.date), id, targetId, position),
      );
    },
  };
  /** Adds many categories (and budgets) at once from the bulk-add dialog. */
  async function bulkAdd(plan: BulkAddPlan) {
    if (!demo && !online) throw new Error("You're offline. Reconnect to add these.");
    if (busy) throw new Error("Another operation is running.");
    setBusy(true);
    setError("");
    const current = generation.current;
    try {
      let created: Category[] = [];
      if (plan.categories.length) {
        // Each saved batch joins the ledger at once, so if a later batch
        // fails, the dialog already shows the earlier ones as existing.
        const addCategories = (records: Category[]) => {
          created.push(...records);
          if (current === generation.current)
            setLedger((l) => ({ ...l, categories: [...l.categories, ...records] }));
        };
        if (demo) addCategories(plan.categories.map((c) => ({ ...c, id: demoId() })));
        else {
          if (!backend || !session) throw new Error("Please sign in.");
          await backend.createMany("categories", plan.categories, (_n, records) =>
            addCategories(records),
          );
        }
        if (current !== generation.current) return;
      }
      if (plan.budgets.length) {
        const byName = new Map(
          [...ledgerRef.current.categories, ...created].map((c) => [
            normalizeCategoryName(c.name),
            c.id,
          ]),
        );
        const budgets = plan.budgets.flatMap((b) => {
          const category_id = b.category_id || byName.get(b.categoryKey);
          return category_id
            ? [
                {
                  category_id,
                  amount: b.amount,
                  start_month: b.start_month,
                  end_month: b.end_month,
                },
              ]
            : [];
        });
        const addBudgets = (records: Budget[]) => {
          if (current === generation.current)
            setLedger((l) => ({ ...l, budgets: [...(l.budgets ?? []), ...records] }));
        };
        if (demo) addBudgets(budgets.map((b) => ({ ...b, id: demoId() })));
        else {
          if (!backend || !session) throw new Error("Please sign in.");
          await backend.createMany("budgets", budgets, (_n, records) =>
            addBudgets(records),
          );
        }
        if (current !== generation.current) return;
      }
      setBulkAddKind(null);
    } finally {
      setBusy(false);
    }
  }
  const end = new Date(`${month}-01T00:00:00Z`);
  end.setUTCMonth(end.getUTCMonth() + 1);
  const start = new Date(`${month}-01T00:00:00Z`);
  const span = isPeriodSpan(view) ? view : "month";
  const firstMonth = periodMonths(span, month, rangeFrom)?.first ?? month;
  start.setTime(Date.parse(`${firstMonth}-01T00:00:00Z`));
  const rangeLabel = periodLabel(span, month, rangeFrom);
  const activeMonths = useMemo(
    () => new Set(ledger.transactions.map((t) => t.date.slice(0, 7))),
    [ledger.transactions],
  );
  const startIso = start.toISOString().slice(0, 10);
  const endIso = end.toISOString().slice(0, 10);
  const monthly = useMemo(
    () =>
      view === "all"
        ? ledger.transactions
        : ledger.transactions.filter(
            (t) => t.date >= startIso && t.date < endIso,
          ),
    [ledger.transactions, view, startIso, endIso],
  );
  // The Me / Home / Everything switch narrows every stat to its accounts.
  const scopeUserId = demo ? null : (session?.user.id ?? null);
  const scope: LedgerScope = resolveScope(
    scopeChoice ??
      (scopeUserId
        ? appStorage?.getItem(`${SCOPE_STORAGE_KEY}.${scopeUserId}`)
        : null),
    scopeHouseholds,
  );
  const changeScope = (next: LedgerScope) => {
    if (next !== scope) {
      setReportDrillThrough(null);
      setSelectedCategories(new Set());
      if (apkMobile) {
        setAccountFilter("");
        setMobileSelectedTx(null);
      }
    }
    setScopeChoice(next);
    if (scopeUserId) {
      try {
        appStorage?.setItem(`${SCOPE_STORAGE_KEY}.${scopeUserId}`, next);
      } catch {
        // Storage full or blocked: the choice still applies for this visit.
      }
    }
  };
  const householdScope = isHouseholdScope(scope);
  const scopedAccountHome = householdScope
    ? accountHomes.find((home) => home.id === scope)
    : undefined;
  const canAddScopedAccount = !householdScope || !!scopedAccountHome;
  const openScopedAccount = () => {
    if (canAddScopedAccount)
      setModal({ kind: "account", home: scopedAccountHome });
  };
  const scopedLedger = useMemo(
    () => scopeLedger(ledger, scope, scopeUserId),
    [ledger, scope, scopeUserId],
  );
  const displayCategories = useMemo(
    () => mergeDisplayCategories(ledger.categories, ownedByHome),
    [ledger.categories, ownedByHome],
  );
  // To review also offers the household categories you can send your own expenses to.
  const reviewLedger = useMemo(
    () => withAttributableCategories(ledger, ownedByHome),
    [ledger, ownedByHome],
  );
  const attributableCategoryIds = useMemo(
    () => attributableCategories(ownedByHome).map((c) => c.id),
    [ownedByHome],
  );
  const ownedCategoryIds = useMemo(
    () =>
      new Set(
        Object.values(ownedByHome).flatMap((d) =>
          d.categories.map((c) => c.id),
        ),
      ),
    [ownedByHome],
  );
  // Transactions touching an in-scope account (null: no filter). Lists use it
  // as a row filter so running balances still come from the full ledger.
  const scopedRows = useMemo(() => {
    if (scope === "all") return null;
    const rows = new Set(transactionsInScope(ledger, scope, scopeUserId));
    if (isHouseholdScope(scope)) {
      for (const tx of ledger.transactions) {
        if (tx.share_household_id === scope) rows.add(tx);
      }
    }
    return rows;
  }, [ledger, scope, scopeUserId]);
  const scopedMonthly = useMemo(
    () => (scopedRows ? monthly.filter((t) => scopedRows.has(t)) : monthly),
    [scopedRows, monthly],
  );
  // Overview's account list: only the accounts in scope, with full histories.
  const overviewLedger = useMemo(
    () =>
      scope === "all" ? ledger : { ...ledger, accounts: scopedLedger.accounts },
    [ledger, scopedLedger, scope],
  );
  // Off-budget accounts keep their history but stay out of every stat.
  const statsLedger = useMemo(() => budgetLedger(scopedLedger), [scopedLedger]);
  const statsMonthly = useMemo(() => {
    if (statsLedger === ledger) return monthly;
    const kept = new Set(statsLedger.transactions);
    return monthly.filter((t) => kept.has(t));
  }, [statsLedger, ledger, monthly]);
  const workspaceStats = useMemo(() => {
    if (scope === "me") {
      return {
        transactions: applyPersonalSpendingExclusion(
          statsMonthly,
          ownedCategoryIds,
        ),
        accounts: ledger.accounts,
      };
    }
    if (isHouseholdScope(scope)) {
      const projected = openHouseholdExpensesInRange(
        sharedExpenses,
        scope,
        view === "all" ? undefined : { from: startIso, to: endIso },
      );
      if (projected.length > 0) {
        const currencies = [
          ...new Set(projected.map((e) => e.currency || mainCurrency())),
        ];
        return {
          transactions: [
            ...statsMonthly,
            ...projected.map(householdExpenseToVirtualTransaction),
          ],
          accounts: [
            ...ledger.accounts,
            ...currencies.map(virtualHouseholdExpenseAccount),
          ],
        };
      }
    }
    return {
      transactions: statsMonthly,
      accounts: ledger.accounts,
    };
  }, [
    scope,
    statsMonthly,
    ownedCategoryIds,
    sharedExpenses,
    view,
    startIso,
    endIso,
    ledger.accounts,
  ]);
  const repCurr = reportingCurrency(ledger);
  const estimatedList = useMemo(
    () => estimatedTransactions(ledger.transactions),
    [ledger.transactions],
  );
  // Bank messages that couldn't be read, counted per message on this device and from the phone.
  const unreadMessageCount =
    unparsedSmsItems.length +
    encryptedClusters.reduce((sum, c) => sum + Math.max(0, c.message_count || 0), 0);

  // Configure FX rate provider (Supabase Edge Function when signed in, direct public providers in demo/offline).
  useEffect(() => {
    const fallback = new CompositeRateProvider([
      new FawazAhmedProvider(),
      new FrankfurterProvider(),
    ]);
    if (!demo && session && backend?.fetchFxRate) {
      const invoke = backend.fetchFxRate.bind(backend);
      fxRateService.setProvider(
        new CompositeRateProvider([
          new EdgeFunctionRateProvider((from, to, date) =>
            invoke(from, to, date),
          ),
          fallback,
        ]),
      );
    } else {
      fxRateService.setProvider(fallback);
    }
    void fxRateService.hydrate().then(() => setFxRevision((v) => v + 1));
  }, [demo, session?.user.id]);

  // Prefetch historical rates needed for reporting-currency conversion.
  useEffect(() => {
    const requests: Array<{ from: string; to: string; date: string }> = [];
    const todayIso = today();
    const accCurrMap = accountCurrencyMap(ledger.accounts);
    for (const acc of ledger.accounts) {
      const curr = accountCurrency(acc);
      if (curr !== repCurr) {
        requests.push({ from: curr, to: repCurr, date: todayIso });
      }
    }
    for (const tx of monthly) {
      const curr = accCurrMap.get(tx.account_id) ?? repCurr;
      if (curr !== repCurr) {
        requests.push({ from: curr, to: repCurr, date: tx.date });
      }
    }
    // Metal prices are in AED, so weighed items need today's AED rate too.
    if (repCurr !== "AED" && (metalHoldings.length > 0 || netWorthModal !== null || zewarStatus !== null)) {
      requests.push({ from: "AED", to: repCurr, date: todayIso });
    }
    if (!requests.length) return;
    let active = true;
    void fxRateService.prefetchPairs(requests).then(() => {
      if (active) setFxRevision((v) => v + 1);
    });
    return () => {
      active = false;
    };
  }, [ledger.accounts, monthly, repCurr, metalHoldings.length, netWorthModal !== null, zewarStatus !== null]);

  async function handleSaveUserSettings(next: UserSettings) {
    const normalized: UserSettings = {
      ...defaultUserSettings,
      ...next,
    };
    setLedger((l) => ({ ...l, user_settings: normalized }));
    try {
      appStorage?.setItem("qadr.user_settings", JSON.stringify(normalized));
    } catch {
      // Ignore storage quota errors.
    }
    if (!demo && session && backend?.saveUserSettings) {
      try {
        const saved = await backend.saveUserSettings(normalized);
        setLedger((l) => ({ ...l, user_settings: saved }));
      } catch {
        // Non-fatal if migration not yet applied; local preference remains active.
      }
    }
  }

  const onboardingOwnerKey = demo
    ? demoNewOnboarding
      ? "demo-new"
      : "demo"
    : (session?.user.id ?? "");

  function persistOnboardingState(next: OnboardingState) {
    setOnboardingState(next);
    if (onboardingOwnerKey) {
      saveLocalOnboarding(appStorage, onboardingOwnerKey, next);
    }
    if (isTipDismissed(next, EXISTING_USER_BANNER_TIP)) {
      setExistingUserBannerPending(false);
    }
    const base = ledgerRef.current.user_settings ?? defaultUserSettings;
    const merged: UserSettings = { ...base, onboarding: next };
    if (demo) {
      setLedger((l) => ({ ...l, user_settings: merged }));
    } else if (session) {
      void handleSaveUserSettings(merged);
    }
  }

  async function handleConfirmForeignAmount(
    tx: Transaction,
    patch: Pick<Transaction, "amount" | "fx_rate" | "fx_source" | "fx_status">,
  ) {
    await save(
      "transactions",
      {
        type: tx.type,
        amount: patch.amount,
        ...(tx.to_amount !== undefined ? { to_amount: tx.to_amount } : {}),
        original_amount: tx.original_amount ?? tx.amount,
        original_currency:
          tx.original_currency ??
          accountCurrency(ledger.accounts.find((a) => a.id === tx.account_id)),
        fx_rate: patch.fx_rate,
        fx_rate_date: tx.fx_rate_date ?? tx.date,
        fx_source: patch.fx_source,
        fx_status: patch.fx_status,
        account_id: tx.account_id,
        to_account_id: tx.to_account_id,
        category_id: tx.category_id,
        date: tx.date,
        payee: tx.payee,
        notes: tx.notes,
        ...(tx.tags ? { tags: tx.tags } : {}),
        ...(tx.splits ? { splits: tx.splits } : {}),
      },
      tx.id,
    );
  }

  function openConfirmAmounts(txId?: string) {
    setConfirmAmountsTxId(txId ?? null);
    setConfirmAmountsOpen(true);
  }

  const summary = useMemo(
    () =>
      reportingTotals(
        workspaceStats.transactions,
        workspaceStats.accounts,
        repCurr,
      ),
    [workspaceStats, repCurr, fxRevision],
  );
  const net = useMemo(
    () =>
      totalNetBalanceInReporting(
        statsLedger.accounts,
        statsLedger.transactions,
        repCurr,
      ).total,
    [statsLedger, repCurr, fxRevision],
  );
  const concealed = (v: number, currency?: string) =>
    hidden ? "••••••" : money(v, currency ?? repCurr);
  const balanceNote = (a: Account, short = false) =>
    hasBalanceAnchor(a)
      ? `${concealed(a.opening_balance, accountCurrency(a))}${short ? " · " : " at end of "}${new Date(
          balanceAsOfDate(a) + "T12:00:00Z",
        ).toLocaleDateString("en-GB", {
          day: "numeric",
          month: "short",
          year: "numeric",
        })}`
      : "Sum of transactions";
  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    const countedTxIds = new Set<string>();
    for (const t of scopedRows ?? ledger.transactions) {
      countedTxIds.add(t.id);
      const seen = new Set<string>();
      for (const part of transactionCategoryAmounts(t)) {
        if (part.category_id && !seen.has(part.category_id)) {
          seen.add(part.category_id);
          counts.set(part.category_id, (counts.get(part.category_id) ?? 0) + 1);
        }
      }
    }
    if (isHouseholdScope(scope)) {
      for (const expense of openHouseholdExpensesInRange(sharedExpenses, scope)) {
        if (
          expense.category_id &&
          (!expense.transaction_id ||
            !countedTxIds.has(expense.transaction_id))
        ) {
          counts.set(
            expense.category_id,
            (counts.get(expense.category_id) ?? 0) + 1,
          );
        }
      }
    }
    return counts;
  }, [ledger.transactions, scopedRows, scope, sharedExpenses]);
  const visibleCategories = useMemo(
    () => categoriesInScope(ledger.categories, scope, scopeUserId),
    [ledger.categories, scope, scopeUserId],
  );
  const spending = useMemo<SpendingItem[]>(() => {
    const byCategory = new Map<string, number>();
    const accCurrMap = accountCurrencyMap(workspaceStats.accounts);
    let uncategorized = 0;
    for (const t of workspaceStats.transactions) {
      if (t.type !== "expense") continue;
      const fromCurr = accCurrMap.get(t.account_id) ?? repCurr;
      for (const part of transactionCategoryAmountsInReporting(
        t,
        fromCurr,
        repCurr,
      ).parts) {
        if (part.category_id) {
          byCategory.set(
            part.category_id,
            (byCategory.get(part.category_id) ?? 0) + part.amount,
          );
        } else {
          uncategorized += part.amount;
        }
      }
    }
    const items: SpendingItem[] = [];
    for (const c of displayCategories) {
      const total = byCategory.get(c.id) ?? 0;
      if (total > 0) items.push({ ...c, total });
    }
    items.sort((a, b) => b.total - a.total);
    if (uncategorized > 0) {
      items.push({
        id: "uncategorized",
        name: "Uncategorized",
        description: "",
        color: "#929b96",
        total: uncategorized,
      });
    }
    return items;
  }, [workspaceStats, displayCategories, repCurr, fxRevision]);
  const budgetRangeStart =
    view === "all"
      ? (ledger.budgets ?? []).reduce(
          (first, b) => (b.start_month < first ? b.start_month : first),
          month,
        )
      : start.toISOString().slice(0, 7);

  const smsOwnerKey = demo
    ? "demo"
    : session && backend?.url
      ? `${backend.url.trim().replace(/\/+$/, "")}|${session.user.id}`
      : "";

  const homeScopeKey = smsOwnerKey ? JSON.stringify([smsOwnerKey, scope]) : "";
  const currentSmsOwner = useRef(smsOwnerKey);
  currentSmsOwner.current = smsOwnerKey;

  const refreshUnparsedSms = useCallback(async () => {
    if (!smsOwnerKey) {
      setUnparsedSmsItems([]);
      return;
    }
    const items = await platformBridge.getUnparsedSms(smsOwnerKey, demo);
    setUnparsedSmsItems(items);
  }, [smsOwnerKey, demo]);

  const smsToolsOpen = apkMobile || page === "Inbox" || importOpen || smsOpen ||
    captureAlertsOpen || smsAutoCaptureOpen || unparsedSmsOpen || page === "Settings";
  const remoteTemplatesOwner = useRef("");
  const remoteClustersOwner = useRef("");
  useEffect(() => {
    let live = true;
    const isLive = () => live && smsOwnerKey === currentSmsOwner.current;
    if (!smsOwnerKey) {
      setSmsLinks([]);
      setUnparsedSmsItems([]);
      setLearnedTemplates([]);
      setEncryptedClusters([]);
      remoteTemplatesOwner.current = "";
      remoteClustersOwner.current = "";
      return () => {
        live = false;
      };
    }
    void platformBridge.getLinks(smsOwnerKey).then((loaded) => {
      if (isLive()) setSmsLinks(loaded);
    });
    void platformBridge.getUnparsedSms(smsOwnerKey, demo).then((items) => {
      if (isLive()) setUnparsedSmsItems(items);
    });
    void (async () => {
      const localTemplates = await platformBridge.getLearnedTemplates(smsOwnerKey);
      if (!isLive()) return;
      if (
        !demo && smsToolsOpen && loadedWorkspaceOwner === session?.user.id &&
        remoteTemplatesOwner.current !== smsOwnerKey && backend?.loadLearnedTemplates
      ) {
        try {
          const remote = await backend.loadLearnedTemplates();
          if (isLive() && remote.supported) {
            const byId = new Map<string, LearnedTemplate>();
            for (const t of localTemplates) byId.set(t.id, t);
            // A newly downloaded legacy template can evaluate this owner's backlog.
            // Saving a format locally only evaluates the samples selected in Teach.
            const arrivals = remote.templates.filter(t => !byId.has(t.id));
            const backlog = arrivals.length ? await platformBridge.getUnparsedSms(smsOwnerKey, false) : [];
            const links = backlog.length ? await platformBridge.getLinks(smsOwnerKey) : [];
            // This local rule evaluation needs just the accounts already loaded
            // for this owner, never another unfiltered workspace fetch.
            const accounts = links.length ? ledgerRef.current.accounts : [];
            for (const rt of remote.templates) {
              if (!isLive()) return;
              const existing = byId.get(rt.id);
              if (existing) continue;
              let newHits = 0;
              for (const item of backlog) {
                if (!isLive()) return;
                const link = matchSmsToLink(item.sender, extractCardLast4(item.body, null), links);
                const account = accounts.find(a => a.id === link?.account_id);
                if (!account || !item.sms_hash) continue;
                const result = await stageLearnedSamples(rt, {
                  ...item, accountId: account.id, currency: accountCurrency(account),
                }, isLive);
                newHits += result.newHits;
              }
              if (!isLive()) return;
              const downloaded = newHits ? {...rt, hits: rt.hits + newHits, last_hit_at: new Date().toISOString()} : rt;
              if (await platformBridge.saveLearnedTemplate(downloaded, smsOwnerKey)) byId.set(rt.id, downloaded);
            }
            if (isLive()) {
              remoteTemplatesOwner.current = smsOwnerKey;
              setLearnedTemplates([...byId.values()]);
            }
            return;
          }
        } catch {
          /* fall back to local templates */
        }
      }
      if (isLive()) setLearnedTemplates(localTemplates);
    })();
    if (
      !demo && smsToolsOpen && loadedWorkspaceOwner === session?.user.id &&
      remoteClustersOwner.current !== smsOwnerKey && backend?.loadEncryptedSmsClusters
    ) {
      void backend
        .loadEncryptedSmsClusters()
        .then((res) => {
          if (isLive() && res.supported) {
            remoteClustersOwner.current = smsOwnerKey;
            setEncryptedClusters(res.clusters);
          }
        })
        .catch(() => {});
    }
    void platformBridge.getPermissionStatus().then((status) => {
      if (isLive()) setIsDebugAndroid(Boolean(status.isDebugBuild));
    });
    return () => {
      live = false;
    };
  }, [smsOwnerKey, demo, smsToolsOpen, loadedWorkspaceOwner]);

  async function handleDismissUnparsedSms(item: UnparsedSmsItem) {
    const ok = await platformBridge.dismissUnparsedSms(
      item.id,
      smsOwnerKey || undefined,
      demo,
    );
    if (ok) {
      setUnparsedSmsItems((prev) => prev.filter((x) => x.id !== item.id));
    }
  }

  async function handleDismissUnparsedMany(items: UnparsedSmsItem[]) {
    const dismissedIds = new Set<number>();
    for (const it of items) {
      const ok = await platformBridge.dismissUnparsedSms(
        it.id,
        smsOwnerKey || undefined,
        demo,
      );
      if (ok) dismissedIds.add(it.id);
    }
    if (dismissedIds.size > 0) {
      setUnparsedSmsItems((prev) => prev.filter((x) => !dismissedIds.has(x.id)));
    }
  }

  async function handleStageToInbox(
    drafts: Omit<CapturedAlert, "id">[],
    onProgress?: (done: number, total: number) => void,
    isActive: () => boolean = () => true,
  ): Promise<number> {
    if (!drafts.length) return 0;
    if (demo) {
      const existingHashes = new Set(
        (ledger.captured_alerts ?? []).map((a) => a.sms_hash).filter(Boolean),
      );
      const fresh: CapturedAlert[] = [];
      drafts.forEach((d, i) => {
        if (d.sms_hash && existingHashes.has(d.sms_hash)) return;
        fresh.push({
          ...d,
          raw_text: "",
          id: d.sms_hash ? `demo-staged-${d.sms_hash}` : `demo-staged-${Date.now()}-${i}`,
        });
      });
      if (fresh.length) {
        setLedger((prev) => ({
          ...prev,
          captured_alerts: [...fresh, ...(prev.captured_alerts ?? [])],
        }));
      }
      onProgress?.(drafts.length, drafts.length);
      return fresh.length;
    }
    if (!backend) throw new Error("Please sign in.");
    if (backend.createCapturedAlertsMany) {
      const created = await backend.createCapturedAlertsMany(drafts, onProgress);
      if (created.length && isActive()) {
        setLedger((prev) => ({
          ...prev,
          captured_alerts: [...created, ...(prev.captured_alerts ?? [])],
        }));
      }
      return created.length;
    }
    const created: CapturedAlert[] = [];
    for (let i = 0; i < drafts.length; i++) {
      const rec = await backend.createCapturedAlert(drafts[i]);
      created.push(rec);
      onProgress?.(i + 1, drafts.length);
    }
    setLedger((prev) => ({
      ...prev,
      captured_alerts: [...created, ...(prev.captured_alerts ?? [])],
    }));
    return created.length;
  }

  async function handleApproveStagedGroup(
    alerts: CapturedAlert[],
    transactions: ImportTransaction[],
  ) {
    if (!alerts.length || !transactions.length) return;
    await importTransactions(transactions, () => {}, "Triage inbox:", undefined, [], false, { source: "capture" });
    const alertIds = alerts.map((a) => a.id);
    if (!demo && backend) {
      if (backend.updateCapturedAlertsStatusMany) {
        await backend.updateCapturedAlertsStatusMany(alertIds, "imported");
      } else {
        for (const id of alertIds) {
          await backend.updateCapturedAlertStatus(id, "imported");
        }
      }
    }
    const idSet = new Set(alertIds);
    setLedger((prev) => ({
      ...prev,
      captured_alerts: (prev.captured_alerts ?? []).map((a) =>
        idSet.has(a.id) ? { ...a, status: "imported" } : a,
      ),
    }));
  }

  async function handleDismissStagedAlerts(alertIds: string[]) {
    if (!alertIds.length) return;
    if (!demo && backend) {
      if (backend.updateCapturedAlertsStatusMany) {
        await backend.updateCapturedAlertsStatusMany(alertIds, "dismissed");
      } else {
        for (const id of alertIds) {
          await backend.updateCapturedAlertStatus(id, "dismissed");
        }
      }
    }
    const idSet = new Set(alertIds);
    setLedger((prev) => ({
      ...prev,
      captured_alerts: (prev.captured_alerts ?? []).map((a) =>
        idSet.has(a.id) ? { ...a, status: "dismissed" } : a,
      ),
    }));
  }

  async function handleCategoriseLedgerGroup(
    txIds: string[],
    categoryId: string,
  ) {
    const idSet = new Set(txIds);
    const updatedRows = ledger.transactions
      .filter((t) => idSet.has(t.id))
      .map((t) => ({ ...t, category_id: categoryId }));
    if (!updatedRows.length) return;
    await bulkUpdate(updatedRows, () => {});
  }

  async function handleConvertLedgerGroupToTransfer(
    txIds: string[],
    fromAccountId: string,
    toAccountId: string,
  ) {
    if (!fromAccountId || !toAccountId || fromAccountId === toAccountId) {
      throw new Error("Choose two different accounts.");
    }
    const idSet = new Set(txIds);
    const updatedRows = ledger.transactions
      .filter((t) => idSet.has(t.id))
      .map((t) => ({
        ...t,
        type: "transfer" as const,
        account_id: fromAccountId,
        to_account_id: toAccountId,
        category_id: null,
      }));
    if (!updatedRows.length) return;
    await bulkUpdate(updatedRows, () => {});
  }

  async function handleUploadEncryptedClusters(
    clusters: Omit<EncryptedSmsClusterRecord, "id">[],
  ) {
    if (!clusters.length) return;
    if (demo) {
      const next: EncryptedSmsClusterRecord[] = clusters.map((c, idx) => ({
        ...c,
        id: `demo-enc-${c.cluster_hash}-${idx}`,
        created_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 7 * 86400_000).toISOString(),
      }));
      setEncryptedClusters((prev) => {
        const byHash = new Map(prev.map((x) => [x.cluster_hash, x]));
        for (const n of next) byHash.set(n.cluster_hash, n);
        return [...byHash.values()];
      });
      return;
    }
    if (!backend?.upsertEncryptedSmsClusters) {
      throw new Error(
        "Encrypted cluster sync requires the latest Supabase migration.",
      );
    }
    const saved = await backend.upsertEncryptedSmsClusters(clusters);
    setEncryptedClusters((prev) => {
      const byHash = new Map(prev.map((x) => [x.cluster_hash, x]));
      for (const s of saved) byHash.set(s.cluster_hash, s);
      return [...byHash.values()];
    });
  }

  async function handleDeleteEncryptedCluster(id: string) {
    if (!demo && backend?.deleteEncryptedSmsCluster) {
      await backend.deleteEncryptedSmsCluster(id);
    }
    setEncryptedClusters((prev) => prev.filter((c) => c.id !== id));
  }

  async function stageLearnedSamples(template: LearnedTemplate, target: TeachSmsTarget,
    isActive: () => boolean, onHit?: () => Promise<void>) {
    const defaultAccCurr = target.currency ?? accountCurrency(ledger.accounts.find(a => a.id === target.accountId) ?? ledger.accounts[0]);
    const candidates = target.samples ?? [target];
    const seen = new Set<string>();
    const known = new Set(demo ? (ledger.captured_alerts ?? []).map(a => a.sms_hash) : []);
    const localRows = demo ? await platformBridge.getUnparsedSms(smsOwnerKey, true) : [];
    const [{ parseSmsV1 }, { computeSmsHash }] = await Promise.all([
      import("./sms/parse"),
      import("./mobile/smsPipeline"),
    ]);
    let newHits = 0;
    for (const item of candidates) {
      if (!isActive()) break;
      if (item.previewOnly) continue;
      const parsed = parseSmsV1(item.body, {
        sender: item.sender,
        received_at: item.received_at || new Date().toISOString(),
        sms_hash: item.sms_hash,
        account_currency: defaultAccCurr,
        learned_templates: [template],
      });
      if (parsed.kind !== "transaction" || !parsed.amount) continue;
      if (parsed.parsed_by !== `learned:${template.id}`) continue;

      const hash = item.sms_hash || computeSmsHash({sender: item.sender, body: item.body, timestampMs: Date.parse(item.received_at ?? "")});
      if (seen.has(hash)) continue;
      seen.add(hash);
      // Queue as a pending review alert with zero raw SMS text synced to cloud
      const amountMinor = parsed.amount.minor;
      const currency = parsed.amount.currency;
      const cardHint = parsed.instrument.last4
        ? `Card ${parsed.instrument.last4}`
        : "";
      const draft: Omit<CapturedAlert, "id"> = {
        source: "sms_native",
        status: "pending",
        raw_text: "",
        sms_sender: item.sender,
        sms_hash: hash,
        account_id: target.accountId,
        card_last4: parsed.instrument.last4 || undefined,
        subject: `${parsed.bank.id || item.sender} SMS`,
        created_at_iso: item.received_at || new Date().toISOString(),
        parsed_type: parsed.direction === "credit" ? "income" : "expense",
        parsed_amount: currency === defaultAccCurr ? amountMinor : 0,
        parsed_date: parsed.date || today(),
        parsed_payee: parsed.counterparty.clean || "",
        parsed_notes: `From ${parsed.bank.id || item.sender} SMS (learned format)${cardHint ? ` · ${cardHint}` : ""}`,
        account_hint: cardHint,
        parsed_original_amount: amountMinor,
        parsed_currency: currency,
        parsed_fx_rate: currency === defaultAccCurr ? 1 : undefined,
        parsed_fx_rate_date: parsed.date || today(),
        parsed_fx_source: currency === defaultAccCurr ? "same_currency" : undefined,
        parsed_fx_status: currency === defaultAccCurr ? "exact" : "estimated",
      };
      if (!known.has(hash)) {
        const count = await handleStageToInbox([draft], undefined, isActive);
        if (!isActive()) break;
        const verified = !demo && backend?.hasCapturedAlertHash
          ? await backend.hasCapturedAlertHash(hash)
          : count > 0 || Boolean(backend && (await backend.loadCapturedAlerts()).alerts.some(a => a.sms_hash === hash));
        if (!verified) {
          throw new Error("Could not verify the saved alert. Retry to continue.");
        }
        if (!isActive()) break;
        if (count > 0) {
          newHits++;
          await onHit?.();
        }
        known.add(hash);
      }
      const local = localRows.find(row => row.sms_hash === hash);
      if (local || !demo) {
        if (!await platformBridge.finishTaughtSms(hash, local?.id, smsOwnerKey, demo)) throw new Error("Alert saved. Retry to finish removing the reviewed message.");
        if (isActive()) setUnparsedSmsItems(prev => prev.filter(row => row.sms_hash !== hash));
      }
    }
    return {matched: seen.size, newHits};
  }

  async function handleSaveLearnedTemplate(
    template: LearnedTemplate,
    target: TeachSmsTarget,
  ) {
    if (!smsOwnerKey) throw new Error("Please sign in.");
    const isActive = () => currentSmsOwner.current === smsOwnerKey;
    const stored = await platformBridge.getLearnedTemplates(smsOwnerKey);
    const previous = stored.find(t => t.id === template.id);
    template = {...template, hits: previous?.hits ?? 0, last_hit_at: previous?.last_hit_at ?? null};
    if (!await platformBridge.saveLearnedTemplate(template, smsOwnerKey)) throw new Error("Could not save this format on the device.");
    if (!isActive()) return;
    setLearnedTemplates([template, ...stored.filter(t => t.id !== template.id)]);
    const { matched } = await stageLearnedSamples(template, target, isActive,
      () => platformBridge.recordTemplateHit(template.id, smsOwnerKey));
    const refreshed = await platformBridge.getLearnedTemplates(smsOwnerKey);
    if (!isActive()) return;
    setLearnedTemplates(refreshed);
    if (activeEncryptedClusterId && encryptedClusters.find(c => c.id === activeEncryptedClusterId)?.message_count === matched) {
      await handleDeleteEncryptedCluster(activeEncryptedClusterId);
      setActiveEncryptedClusterId(null);
    }
  }

  async function handleDeleteLearnedTemplate(tpl: LearnedTemplate) {
    const ok = await platformBridge.deleteLearnedTemplate(
      tpl.id,
      smsOwnerKey || undefined,
    );
    if (!demo && backend?.deleteLearnedTemplateRemote) {
      void backend.deleteLearnedTemplateRemote(tpl.id).catch(() => {});
    }
    if (ok) {
      setLearnedTemplates((prev) => prev.filter((x) => x.id !== tpl.id));
    }
  }

  const handleRunInboxDryRun =
    demo || isDebugAndroid
      ? () => platformBridge.runInboxDryRun(smsOwnerKey || undefined, demo)
      : undefined;

  async function handleSmsLinksChange(next: SmsAccountLink[]) {
    if (smsOwnerKey) await platformBridge.saveLinks(next, smsOwnerKey);
    setSmsLinks(next);
  }

  function openSmsAutoCapture(accountId?: string, action?: SmsLinkAction) {
    setSmsLinkAction(action);
    setSmsAutoCaptureAccountId(accountId);
    setSmsAutoCaptureOpen(true);
  }

  function backOnMobile() {
    if (tourBackRef.current?.()) return true;
    const previous = mobileHistory.current.pop();
    if (previous) {
      setPage(previous);
      return true;
    }
    if (page === "Overview") return false;
    setPage("Overview");
    return true;
  }

  const navigatePage = (requested: string) => {
    // Foreign amounts are part of the one review list on the web.
    const name = !apkMobile && requested === "FX review" ? "Inbox" : requested;
    if (name === "Inbox") setInboxTab(requested === "FX review" ? "foreign" : undefined);
    if (apkMobile && page !== name) {
      const visited = mobileHistory.current.indexOf(name);
      if (visited === -1) mobileHistory.current.push(page);
      else mobileHistory.current.splice(visited);
    }
    setPage(name);
    setSearch("");
    setAccountFilter("");
    setCategoryFilter("");
    setKindFilter("");
    setAttributionFilter("all");
    if (name === "Recurring") {
      setRecurringFilter("all");
      setRecurringTab("schedules");
    }
  };

  const hasOpenModal = Boolean(
    confirmAmountsOpen ||
      teachSmsTarget ||
      unparsedSmsOpen ||
      rulesOpen ||
      smsAutoCaptureOpen ||
      captureAlertsOpen ||
      importOpen ||
      smsOpen ||
      pdfOpen ||
      deleteOpen ||
      modal ||
      quickAdd ||
      mobileEditQuickTx ||
      mobileSelectedTx ||
      bulkItems ||
      budgetModal ||
      goalModal ||
      goalContributeTarget ||
      netWorthModal ||
      zewarReviewOpen ||
      netWorthValuationTarget ||
      loanPlanModal ||
      recurringModal ||
      confirmOcc ||
      recommendedCatOpen ||
      contextHelpArticleId,
  );

  useNativeMobile({
    demo,
    nativeAuth: nativeAuthRegistration(session),
    onResumeSession: syncNativeSession,
    session,
    ledger,
    householdCategoryIds: attributableCategoryIds,
    links: smsLinks,
    learningStore,
    page,
    hasOpenModal,
    onCloseTopModal: () => {
      if (contextHelpArticleId) setContextHelpArticleId(null);
      else if (recommendedCatOpen) setRecommendedCatOpen(false);
      else if (confirmAmountsOpen) setConfirmAmountsOpen(false);
      else if (teachSmsTarget) { setTeachSmsTarget(null); setActiveEncryptedClusterId(null); }
      else if (unparsedSmsOpen) setUnparsedSmsOpen(false);
      else if (quickAdd) setQuickAdd(null);
      else if (mobileEditQuickTx) setMobileEditQuickTx(null);
      else if (mobileSelectedTx) setMobileSelectedTx(null);
      else if (smsAutoCaptureOpen) setSmsAutoCaptureOpen(false);
      else if (captureAlertsOpen) setCaptureAlertsOpen(false);
      else if (rulesOpen) setRulesOpen(false);
      else if (importOpen) setImportOpen(false);
      else if (smsOpen) setSmsOpen(false);
      else if (pdfOpen) setPdfOpen(false);
      else if (modal) setModal(null);
      else if (bulkItems) setBulkItems(null);
      else if (budgetModal) setBudgetModal(null);
      else if (goalModal) setGoalModal(null);
      else if (goalContributeTarget) setGoalContributeTarget(null);
      else if (netWorthModal) setNetWorthModal(null);
      else if (zewarReviewOpen) setZewarReviewOpen(false);
      else if (netWorthValuationTarget) setNetWorthValuationTarget(null);
      else if (loanPlanModal) setLoanPlanModal(null);
      else if (recurringModal) setRecurringModal(null);
      else if (confirmOcc) setConfirmOcc(null);
      else if (deleteOpen) setDeleteOpen(false);
    },
    onNavigate: navigatePage,
    onBack: backOnMobile,
    onOpenCaptureAlerts: () => {
      if (apkMobile) navigatePage("SmsReview");
      else setCaptureAlertsOpen(true);
    },
    onOpenSmsAutoCapture: () => openSmsAutoCapture(),
    onReloadLedger: () => {
      if (!demo && session) void load();
      void refreshUnparsedSms();
    },
  });

  if (checking)
    return <div className="loading">{uiText("Opening {app}…")}</div>;
  if (!session && !demo && !apkMobile && !webPortalRequested && !error && !pendingMfa)
    return <WebLanding onDemo={startDemo} />;
  if (!session && !demo)
    return apkMobile ? (
      <MobileAuth
        onDemo={startDemo}
        externalError={error}
        initialMfa={pendingMfa}
        onClearInitialMfa={() => setPendingMfa(null)}
      />
    ) : (
      <Auth
        onDemo={startDemo}
        externalError={error}
        initialMfa={pendingMfa}
        onClearInitialMfa={() => setPendingMfa(null)}
      />
    );
  if (session && !demo && locked && lockConfig)
    return (
      <AppLockScreen
        email={session.user.email}
        config={lockConfig}
        storage={appStorage}
        onUnlock={() => {
          lastActiveRef.current = Date.now();
          setLocked(false);
        }}
        onSignOut={() => {
          setLocked(false);
          backend?.signOut();
        }}
        onLockout={() => {
          clearAppLock(appStorage, session.user.id);
          setLocked(false);
          setError("Signed out after too many incorrect PIN attempts.");
          backend?.signOut();
        }}
      />
    );
  const canAddOwnedCategoryInScope = Boolean(
    householdScope &&
      ownedByHome[scope]?.enabled &&
      ownedByHome[scope]?.can_write &&
      !demo &&
      online &&
      session &&
      backend?.saveOwnedCategory,
  );
  const canAddOwnedBudgetInScope = Boolean(
    householdScope &&
      ownedByHome[scope]?.enabled &&
      ownedByHome[scope]?.can_write &&
      !demo &&
      online &&
      session,
  );
  const workspaceItemOperations: WorkspaceItemOperations | undefined =
    !demo && online && session && backend?.applyCategoryBatch &&
    backend.moveWorkspaceBudget && backend.loadOwnedCategories ? {
      userId: session.user.id,
      categoryBatch: async (items, move) => {
        await backend!.applyCategoryBatch!(items, move);
        await load();
      },
      previewCategoryMove: backend.previewCategoryMove
        ? (ids, destination) => backend!.previewCategoryMove!(ids, destination)
        : undefined,
      formatAmount: (amount, currency) => concealed(amount, currency),
      moveBudget: async (id, destination, categoryId) => {
        await backend!.moveWorkspaceBudget!(id, destination, categoryId);
        await load();
      },
      destinationCategories: async (householdId) => {
        if (!householdId) {
          return ledger.categories.filter((c) => !c.household_owned && !c.household_id && c.user_id === session.user.id);
        }
        const data = await backend!.loadOwnedCategories!(householdId);
        if (!data?.enabled || !data.can_write) throw new Error(uiText("You cannot edit this workspace."));
        return data.categories;
      },
    } : undefined;

  const secondaryPages = (
    <>
      {page === "FX review" && (
        <FxReviewPage
          ledger={ledger}
          reportingCurrency={repCurr}
          busy={busy}
          hidden={hidden}
          onConfirm={handleConfirmForeignAmount}
        />
      )}
      {page === "Recurring" && (
        <Suspense
          fallback={<div className="loading-inline">{uiText("Loading…")}</div>}
        >
          <RecurringPage
            ledger={ledger}
            concealed={concealed}
            busy={busy}
            initialTab={recurringTab}
            initialFilter={recurringFilter}
            onAddSchedule={() => setRecurringModal({ open: true })}
            onEditSchedule={(item) => setRecurringModal({ open: true, item })}
            onTogglePause={(item) => void togglePauseRecurring(item)}
            onDeleteSchedule={(item) => void remove("recurring", item.id)}
            onConfirmOccurrence={(schedule, occurrenceDate) =>
              setConfirmOcc({ schedule, occurrenceDate })
            }
            onUnlinkOccurrence={(occurrenceId) =>
              void unlinkOccurrence(occurrenceId)
            }
            onRelinkOccurrence={(existing, schedule, occurrenceDate) =>
              setConfirmOcc({
                schedule,
                occurrenceDate,
                existingConfirmation: existing,
              })
            }
            onAcceptPattern={(pattern) => void acceptDetectedPattern(pattern)}
            onEditPattern={(pattern) => editDetectedPattern(pattern)}
            onDismissPattern={(patternKey) => void dismissPattern(patternKey)}
            onConfirmMatchCandidate={(candidate) =>
              void confirmLinkOccurrence(
                candidate.schedule,
                candidate.occurrenceDate,
                candidate.transaction.id,
                undefined,
                "manual",
                candidate.summaryReason,
              )
            }
            onDismissMatchCandidate={(matchKey) =>
              void dismissMatchCandidate(matchKey)
            }
            onUpdatePreferences={(prefs) => void savePreferences(prefs)}
            onRestoreDismissed={() => void restoreDismissed()}
            onRunReconciliation={() => void runAutoReconciliation()}
          />
        </Suspense>
      )}
      {page === "Goals" && (
        <Suspense
          fallback={<div className="loading-inline">{uiText("Loading…")}</div>}
        >
          <GoalsPage
            ledger={ledger}
            concealed={concealed}
            busy={busy}
            onAddGoal={() => setGoalModal({ open: true })}
            onEditGoal={(item) => setGoalModal({ open: true, item })}
            onDeleteGoal={deleteGoal}
            onContributeGoal={(goal) => setGoalContributeTarget(goal)}
            onDeleteContribution={deleteGoalContribution}
          />
        </Suspense>
      )}
      {page === "Net Worth" && (
        <Suspense
          fallback={<div className="loading-inline">{uiText("Loading…")}</div>}
        >
          <NetWorthPage
            accountLedger={overviewLedger}
            ledger={apkMobile && householdScope
              ? { ...statsLedger, net_worth_items: [], net_worth_snapshots: [] }
              : statsLedger}
            concealed={concealed}
            busy={busy}
            onAddItem={apkMobile && householdScope ? undefined : () => setNetWorthModal({ open: true })}
            onEditItem={(item) => setNetWorthModal({ open: true, item })}
            onDeleteItem={(item) => void deleteNetWorthItem(item)}
            onUpdateValuation={setNetWorthValuationTarget}
            onToggleItemInclusion={(item, include) =>
              void setNetWorthItemInclusion(item, include)
            }
            onDeleteSnapshot={(snap) => void deleteNetWorthSnapshot(snap)}
            onNavigateAccounts={() => setPage("Accounts")}
            onToggleAccountInclusion={(acc, include) =>
              void toggleAccountNetWorthInclusion(acc, include)
            }
            onEditLoanPlan={(acc, plan) =>
              setLoanPlanModal({ account: acc, plan })
            }
            onDeleteLoanPlan={(acc) => void deleteLoanPayoffPlan(acc)}
            onNavigateCashFlow={() => {
              setRecurringTab("insights");
              setPage("Recurring");
            }}
            metalHoldings={metalHoldings}
            zewar={
              zewarStatus?.ready && zewarItemId
                ? { itemId: zewarItemId, holdings: zewarStatus.holdings }
                : null
            }
            zewarLink={zewarLinkView}
            zewarToReview={zewarToReview.length}
            zewarUnpriced={zewarPlan?.unpriced.length ?? 0}
            onReviewZewar={() => setZewarReviewOpen(true)}
          />
        </Suspense>
      )}
      {page === "Reports" && (
        <Suspense
          fallback={<div className="loading-inline">{uiText("Loading…")}</div>}
        >
          <ReportsPage
            ledger={statsLedger}
            budgetRangeStart={budgetRangeStart}
            month={month}
            view={view}
            rangeLabel={rangeLabel}
            summary={summary}
            spending={spending}
            concealed={concealed}
            onManageBudgets={() => setPage("Budgets")}
            onOpenTransactions={(filter) => {
              setReportDrillThrough(filter);
              setSearch("");
              setAccountFilter("");
              setKindFilter("");
              setAttributionFilter("all");
              setPage("Transactions");
            }}
          />
        </Suspense>
      )}
      {(page === "Household" || householdSectionFor(page)) && (
        <HouseholdPage
          onCreateAccount={(home) => setModal({ kind: "account", home })}
          section={apkMobile ? undefined : householdSectionFor(page)}
          onNavigate={navigatePage}
          demo={demo}
          session={session}
          ledger={ledger}
          displayCategories={displayCategories}
          setLedger={setLedger}
          busy={busy}
          load={load}
          onSettleUpsChanged={(modeChange) => {
            if (modeChange) {
              setSettleHomes((homes) =>
                homes.map((h) =>
                  h.id === modeChange.householdId ? { ...h, settleMode: modeChange.mode } : h,
                ),
              );
            }
            void refreshSharedExpenses();
          }}
          onOpenBudgets={
            apkMobile
              ? undefined
              : (householdId) => {
                  changeScope(householdId);
                  navigatePage("Budgets");
                }
          }
        />
      )}
      {page === "Categories" && (
        <CategoriesPage
          workspaceItemOperations={workspaceItemOperations}
          ledger={ledger}
          visibleCategories={visibleCategories}
          scope={scope}
          households={scopeHouseholds}
          ownedByHome={ownedByHome}
          onSaveOwnedCategory={
            !demo && online && session && backend?.saveOwnedCategory
              ? handleSaveOwnedCategory
              : undefined
          }
          ownedCreateSignal={ownedCategoryCreateSignal}
          showScopeGroups={scopeHouseholds.length > 0}
          canAdd={!householdScope}
          density={density}
          busy={busy}
          categoryCounts={categoryCounts}
          selectedCategories={selectedCategories}
          setSelectedCategories={setSelectedCategories}
          toggleCategory={toggleCategory}
          onDeleteCategories={setCategoriesToDelete}
          onOpenModal={setModal}
          onSelectCategory={(categoryId) => {
            setPage("Transactions");
            setCategoryFilter(categoryId);
            setAccountFilter("");
            setKindFilter("");
            setAttributionFilter("all");
          }}
          onOpenRules={() => setRulesOpen(true)}
          onOpenRecommendedCategories={householdScope ? undefined : () => setRecommendedCatOpen(true)}
          onBulkAdd={householdScope ? undefined : () => setBulkAddKind("categories")}
        />
      )}
    </>
  );

  const ledgerOwner = demo ? "demo" : (session?.user.id ?? "anonymous");

  const renderHelpPage = (tour: {
    resumeWalkthrough: () => void;
    restartWalkthrough: () => void;
    startChapter: (ch: import("./onboarding/onboardingState").ChapterId) => void;
    startShortTour: (id: import("./onboarding/tourTypes").ShortTourId) => void;
  }) =>
    page === "Help" ? (
      <HelpPage
        onboardingState={onboardingState}
        initialArticleId={helpDeepLinkArticle}
        onClearInitialArticle={() => setHelpDeepLinkArticle(null)}
        onContinueWalkthrough={tour.resumeWalkthrough}
        onRestartWalkthrough={tour.restartWalkthrough}
        onStartChapter={tour.startChapter}
        onStartShortTour={tour.startShortTour}
        onOpenRecommendedCategories={() => setRecommendedCatOpen(true)}
      />
    ) : null;

  const renderSettingsPage = (tour: {
    restartWalkthrough: () => void;
    startChapter: (ch: import("./onboarding/onboardingState").ChapterId) => void;
  }) => {
    if (page !== "Settings") return null;
    const importLinksReady =
      !workspacePartPending("recurring") && !workspacePartPending("goals");
    return (
      <Suspense fallback={<div className="loading-inline">{uiText("Loading…")}</div>}>
        <SettingsPage
          onOpenRules={() => setRulesOpen(true)}
          onOpenCaptureAlerts={() => setCaptureAlertsOpen(true)}
          onOpenSmsAutoCapture={() => openSmsAutoCapture()}
          onOpenUnparsedSms={() => {
            void refreshUnparsedSms();
            setUnparsedSmsOpen(true);
          }}
          onRunInboxDryRun={handleRunInboxDryRun}
          onOpenHelp={() => navigatePage("Help")}
          onOpenHelpArticle={(id) => setContextHelpArticleId(id)}
          onRestartWalkthrough={tour.restartWalkthrough}
          onStartChapter={tour.startChapter}
          pendingAlertCount={pendingCapturedAlerts(ledger.captured_alerts).length}
          unparsedSmsCount={unparsedSmsItems.length}
          linkedSmsCount={smsLinks.length}
          userSettings={ledger.user_settings}
          onSaveUserSettings={handleSaveUserSettings}
          security={
            !demo && session ? (
              <SecuritySettings
                session={session}
                storage={appStorage}
                onLockNow={() => setLocked(true)}
                onLockConfigChanged={setLockConfig}
                onIdleTimeoutChanged={setIdleSignOutMinutes}
                onCloseSettings={() => navigatePage("Overview")}
              />
            ) : undefined
          }
          connectedApps={
            <>
              <ZewarLinkSettings
                link={zewarLink}
                signedIn={!demo && Boolean(session)}
                valueText={(() => {
                  if (!zewarStatus?.ready) return null;
                  const currency = reportingCurrency(ledger);
                  const value = zewarValueIn(zewarStatus.holdings, metalPrices, currency, today());
                  return value === null ? null : concealed(value, currency);
                })()}
                movable={
                  zewarNetWorthReady
                    ? metalHoldings.filter((h) =>
                        (ledger.net_worth_items ?? []).some((i) => i.id === h.item_id),
                      ).length
                    : 0
                }
                onMove={moveMetalsToZewar}
                toReview={zewarToReview.length}
                unpriced={zewarPlan?.unpriced.length ?? 0}
                onReview={() => {
                  if (lazyWorkspace) requestWorkspacePart("netWorth");
                  setZewarReviewOpen(true);
                }}
                onShowHidden={async () => {
                  await zewarLink.setHidden([]);
                }}
              />
              <ApiKeysSettings
                key={demo ? "demo" : session?.user.id ?? "signed-out"}
                api={demo ? undefined : backend?.apiKeys}
                signedIn={!demo && Boolean(session)}
              />
            </>
          }
          smsSection={
            <LearnedTemplatesSection
              templates={learnedTemplates}
              busy={busy}
              onDelete={(tpl) => void handleDeleteLearnedTemplate(tpl)}
            />
          }
          notifications={
            <NotificationSettings
              demo={demo}
              userEmail={session?.user.email}
              busy={busy}
              onLoadPrefs={
                !demo && backend
                  ? () => backend!.loadNotificationPrefs()
                  : undefined
              }
              onSavePrefs={
                !demo && backend
                  ? (p) => backend!.saveNotificationPrefs(p)
                  : undefined
              }
              onSendTestEmail={
                !demo && backend
                  ? () => backend!.sendTestNotificationEmail()
                  : undefined
              }
              onLoadPushSubscriptions={
                !demo && backend
                  ? () => backend!.loadPushSubscriptions()
                  : undefined
              }
              onSavePushSubscription={
                !demo && backend
                  ? (sub) => backend!.savePushSubscription(sub)
                  : undefined
              }
              onDeletePushSubscription={
                !demo && backend
                  ? (id) => backend!.deletePushSubscription(id)
                  : undefined
              }
              onSendTestPush={
                !demo && backend
                  ? () => backend!.sendTestPushNotification()
                  : undefined
              }
            />
          }
          dataBackup={
            <>
              <DataBackup
                ledger={ledger}
                demo={demo}
                ownerId={session?.user.id}
                presetStore={presetStore}
                busy={busy || queuePending > 0}
                onRestore={restoreBackup}
              />
              <ImportHistory
                ledger={ledger}
                busy={busy || queuePending > 0 || !importLinksReady}
                onLoad={demo ? undefined : loadImportBatches}
                onUndo={deleteTransactions}
              />
            </>
          }
          onDeleteAccount={!demo && session ? () => setDeleteOpen(true) : undefined}
        />
      </Suspense>
    );
  };

  const renderHomePrompts = (tour: {
    resumeWalkthrough: () => void;
    startWalkthrough: () => void;
    dismissTip: (id: string) => void;
  }) => (
    <>
      <ExistingUserTourBanner
        visible={
          existingUserBannerPending &&
          !isTipDismissed(onboardingState, EXISTING_USER_BANNER_TIP)
        }
        onOpenHelp={() => {
          tour.dismissTip(EXISTING_USER_BANNER_TIP);
          navigatePage("Help");
        }}
        onDismiss={() => tour.dismissTip(EXISTING_USER_BANNER_TIP)}
      />
      <OnboardingPauseChip
        state={onboardingState}
        onResume={tour.resumeWalkthrough}
        onDismiss={() => tour.dismissTip(PAUSE_CHIP_DISMISSED_TIP)}
      />
      <SkippedEmptyAccountsCard
        state={onboardingState}
        accountsCount={ledger.accounts.length}
        onAddAccount={() => setModal({ kind: "account" })}
        onStartWalkthrough={tour.startWalkthrough}
      />
    </>
  );

  const renderSharedModals = (tour: {
    restartWalkthrough: () => void;
    startChapter: (ch: import("./onboarding/onboardingState").ChapterId) => void;
    startShortTour: (id: import("./onboarding/tourTypes").ShortTourId) => void;
  }) => (
    <>
      <QueueDock queue={queue} />
      <ItemMenuHost />
      {bulkAddKind && (
        <BulkAddModal
          kind={bulkAddKind}
          ledger={ledger}
          month={month}
          busy={busy}
          onClose={() => setBulkAddKind(null)}
          onAdd={bulkAdd}
        />
      )}
      {pendingDeletionPart && (
        <WorkspaceDependencyDialog
          page="Recurring"
          state={pendingDeletionPart}
          onRetry={() => requestWorkspacePart("recurring")}
          onClose={() => {
            setAccountToDelete(null);
            setCategoriesToDelete(null);
            setTransactionsToDelete(null);
          }}
        />
      )}
      <AppModals
        accountHomes={accountHomes}
        scope={scope}
        ownedByHome={ownedByHome}
        periodRange={
          view === "all"
            ? { label: rangeLabel }
            : { from: startIso, to: endIso, label: rangeLabel }
        }
        onDrillDownAccount={(accId, filter) => {
          setModal(null);
          setAccountFilter(accId);
          setAttributionFilter(filter);
          setPage("Transactions");
        }}
        onSaveAttributedExpense={
          !demo && session ? handleSaveAttributedExpense : undefined
        }
        demo={demo}
        session={session}
        ledger={ledger}
        setLedger={setLedger}
        busy={busy}
        hidden={hidden}
        concealed={concealed}
        load={load}
        save={save}
        onOpenHelpArticle={(id) => setContextHelpArticleId(id)}
        confirmAmountsOpen={confirmAmountsOpen}
        confirmAmountsTxId={confirmAmountsTxId}
        setConfirmAmountsOpen={setConfirmAmountsOpen}
        onConfirmForeignAmount={handleConfirmForeignAmount}
        unparsedSmsOpen={unparsedSmsOpen}
        setUnparsedSmsOpen={(v) => {
          setUnparsedSmsOpen(v);
          if (v) void refreshUnparsedSms();
        }}
        unparsedSmsItems={unparsedSmsItems}
        onDismissUnparsedSms={(item) => void handleDismissUnparsedSms(item)}
        onDismissUnparsedMany={(items) => void handleDismissUnparsedMany(items)}
        onUploadEncryptedClusters={handleUploadEncryptedClusters}
        learnedTemplates={learnedTemplates}
        onStageToInbox={handleStageToInbox}
        onOpenTriageInbox={() => navigatePage("Inbox")}
        onUnparsedAdded={() => void refreshUnparsedSms()}
        smsOwnerKey={smsOwnerKey}
        onTeachUnparsedSms={(items) => {
          setActiveEncryptedClusterId(null);
          setTeachSmsTarget({...items[0], samples: items});
        }}
        teachSmsTarget={teachSmsTarget}
        setTeachSmsTarget={target => { setActiveEncryptedClusterId(null); setTeachSmsTarget(target); }}
        onSaveLearnedTemplate={handleSaveLearnedTemplate}
        deleteOpen={deleteOpen}
        setDeleteOpen={setDeleteOpen}
        accountToDelete={pendingDeletionPart ? null : accountToDelete}
        setAccountToDelete={setAccountToDelete}
        deleteMoneyAccount={deleteMoneyAccount}
        categoriesToDelete={pendingDeletionPart ? null : categoriesToDelete}
        setCategoriesToDelete={setCategoriesToDelete}
        deleteCategories={deleteCategories}
        transactionsToDelete={pendingDeletionPart ? null : transactionsToDelete}
        setTransactionsToDelete={setTransactionsToDelete}
        deleteTransactions={deleteTransactions}
        bulkItems={bulkItems}
        setBulkItems={setBulkItems}
        bulkUpdate={bulkUpdate}
        moveToHome={moveToHome}
        importOpen={importOpen}
        setImportOpen={setImportOpen}
        smsOpen={smsOpen}
        setSmsOpen={setSmsOpen}
        pdfOpen={pdfOpen}
        setPdfOpen={setPdfOpen}
        captureAlertsOpen={captureAlertsOpen}
        setCaptureAlertsOpen={setCaptureAlertsOpen}
        smsAutoCaptureOpen={smsAutoCaptureOpen}
        smsAutoCaptureAccountId={smsAutoCaptureAccountId}
        smsLinkAction={smsLinkAction}
        setSmsAutoCaptureOpen={(v) => {
          setSmsAutoCaptureOpen(v);
          if (!v) setSmsAutoCaptureAccountId(undefined);
        }}
        smsLinks={smsLinks}
        onSmsLinksChange={handleSmsLinksChange}
        onImportCapturedAlert={importCapturedAlert}
        onDismissCapturedAlert={dismissCapturedAlert}
        onAddCapturedAlert={addCapturedAlert}
        importTransactions={importTransactions}
        createCategories={createCategories}
        presetStore={presetStore}
        learningStore={learningStore}
        recurringModal={recurringModal}
        setRecurringModal={setRecurringModal}
        saveRecurring={saveRecurring}
        unlinkOccurrence={unlinkOccurrence}
        transferSettleUp={
          !demo && backend?.settleHouseholdFromTransfer
            ? {
                homes: settleHomes,
                settlements: sharedSettlements,
                onLink: linkTransferSettleUp,
                onUnlink: unlinkTransferSettleUp,
              }
            : undefined
        }
        budgetModal={budgetModal}
        setBudgetModal={setBudgetModal}
        saveBudget={saveBudget}
        confirmOcc={confirmOcc}
        setConfirmOcc={setConfirmOcc}
        confirmCreateOccurrence={confirmCreateOccurrence}
        confirmLinkOccurrence={confirmLinkOccurrence}
        confirmTransferHistory={confirmTransferHistory}
        modal={modal}
        setModal={setModal}
        rulesOpen={rulesOpen}
        setRulesOpen={setRulesOpen}
        saveRule={saveRule}
        deleteRule={deleteRule}      />
      {goalModal && (
        <GoalEditorModal
          ledger={ledger}
          item={goalModal.item}
          busy={busy}
          onClose={() => {
            if (!busy) setGoalModal(null);
          }}
          onSave={saveGoal}
        />
      )}
      {goalContributeTarget && (
        <GoalContributeModal
          ledger={ledger}
          goal={goalContributeTarget}
          busy={busy}
          onClose={() => {
            if (!busy) setGoalContributeTarget(null);
          }}
          onSubmit={contributeToGoal}
        />
      )}
      {netWorthModal && (
        <NetWorthItemEditorModal
          item={netWorthModal.item}
          accounts={overviewLedger.accounts}
          existingItems={ledger.net_worth_items ?? []}
          inclusions={ledger.net_worth_account_inclusions ?? []}
          transactions={overviewLedger.transactions}
          concealed={concealed}
          currency={repCurr}
          busy={busy}
          onClose={() => {
            if (!busy) setNetWorthModal(null);
          }}
          onSave={saveNetWorthItem}
          onIncludeAccountInNetWorth={async (acc) => {
            await toggleAccountNetWorthInclusion(acc, true);
          }}
          metalHolding={
            netWorthModal.item
              ? metalHoldings.find((h) => h.item_id === netWorthModal.item?.id) ?? null
              : null
          }
          metalPrices={metalPrices}
          metalPriceError={metalPriceError}
          reportingCurrency={reportingCurrency(ledger)}
        />
      )}
      {zewarReviewOpen && zewarToReview.length > 0 && (
        <Suspense fallback={null}>
          <ZewarReviewDialog
            entries={zewarToReview}
            concealed={(v) => concealed(v, repCurr)}
            busy={busy}
            onClose={() => {
              if (!busy) setZewarReviewOpen(false);
            }}
            onApply={applyZewarReview}
          />
        </Suspense>
      )}
      {netWorthValuationTarget && (
        <NetWorthValuationModal
          item={netWorthValuationTarget}
          currency={repCurr}
          busy={busy}
          onClose={() => {
            if (!busy) setNetWorthValuationTarget(null);
          }}
          onSave={updateNetWorthValuation}
        />
      )}
      {loanPlanModal && (
        <LoanPayoffPlanModal
          loanAccount={loanPlanModal.account}
          currentBalanceFils={accountBalanceAsOf(
            loanPlanModal.account,
            overviewLedger.transactions,
            today(),
          )}
          existingPlan={loanPlanModal.plan}
          accounts={overviewLedger.accounts}
          schedules={ledger.recurring ?? []}
          concealed={concealed}
          busy={busy}
          onClose={() => {
            if (!busy) setLoanPlanModal(null);
          }}
          onSavePlan={saveLoanPayoffPlan}
          onCreateTransferAndSavePlan={createTransferAndSaveLoanPlan}
        />
      )}
      {recommendedCatOpen && (
        <RecommendedCategoriesModal
          existingCategories={ledger.categories}
          owner={ledgerOwner}
          busy={busy}
          onCreateCategories={createCategoriesQueued}
          onClose={() => setRecommendedCatOpen(false)}
        />
      )}
      <ContextualHelpSheet
        articleId={contextHelpArticleId}
        onClose={() => setContextHelpArticleId(null)}
        onOpenFullHelp={(id) => {
          setHelpDeepLinkArticle(id);
          navigatePage("Help");
        }}
        onSelectArticle={(id) => setContextHelpArticleId(id)}
        onStartShortTour={tour.startShortTour}
        onOpenRecommendedCategories={() => setRecommendedCatOpen(true)}
      />
    </>
  );

  const clearDemoSessionFlag = () => {
    try {
      window.sessionStorage?.removeItem("qadr.demo_onboarding_active");
    } catch {
      // Ignore storage errors.
    }
  };

  const openingWorkspace = !demo && !!session && loadedWorkspaceOwner !== session.user.id;
  const workspacePending: WorkspacePending | null = openingWorkspace
    ? workspaceLoadFailure?.owner === session.user.id
      ? { kind: "error", message: workspaceLoadFailure.message }
      : { kind: "loading" }
    : pendingRoutePart ? workspacePartPending(pendingRoutePart) : null;
  const refreshingWorkspace = !demo && !workspacePending && loading;

  return (
    <ItemActionsContext.Provider value={itemActions}>
    <LoadProgressContext.Provider value={demo ? null : loadProgress}>
    <LoadProgressBar progress={demo ? null : loadProgress} />
    <AccountViewerContext.Provider value={demo ? null : (session?.user.id ?? null)}>
    <TourProvider
      state={onboardingState}
      onPersistState={persistOnboardingState}
      ledger={ledger}
      page={page}
      apkMobile={apkMobile}
      demo={demo}
      demoNewSwitch={demoNewOnboarding}
      locked={locked}
      loading={!!workspacePending || loading || !onboardingReady}
      householdRole={householdRole}
      owner={onboardingOwnerKey || ledgerOwner}
      busy={busy}
      hasExternalModalOpen={hasOpenModal}
      navigatePage={navigatePage}
      onSaveUserSettings={handleSaveUserSettings}
      onSaveAccount={(value) => save("accounts", value)}
      onCreateCategoriesQueued={createCategoriesQueued}
      onSaveBudget={(draft) => saveBudget(draft)}
      onOpenSmsAutoCapture={(accountId) => openSmsAutoCapture(accountId)}
      onOpenQuickAdd={() => setQuickAdd({})}
      backHandlerRef={tourBackRef}
    >
      <TourConsumer>
        {(tour) =>
          apkMobile ? (
            <>
              <CrashBoundary resetKeys={[page]} onGoHome={() => navigatePage("Overview")}>
              <MobileAppShell
                workspacePending={workspacePending}
                refreshingWorkspace={refreshingWorkspace}
                page={page}
                ledger={ledger}
                displayLedger={overviewLedger}
                statsLedger={statsLedger}
                scope={scope}
                scopeHouseholds={openingWorkspace ? [] : scopeHouseholds}
                onScopeChange={changeScope}
                statsMonthly={statsMonthly}
                homeScopeKey={homeScopeKey}
                fxRevision={fxRevision}
                session={session}
                userProfile={userProfile}
                demo={demo}
                online={online}
                month={month}
                net={net}
                summary={summary}
                monthly={scopedMonthly}
                spending={spending}
                hidden={hidden}
                busy={busy}
                error={error}
                search={search}
                kindFilter={kindFilter}
                accountFilter={accountFilter}
                lockConfig={lockConfig}
                smsLinks={smsLinks}
                learningStore={learningStore}
                quickAdd={quickAdd}
                editingQuickTx={mobileEditQuickTx}
                selectedTx={mobileSelectedTx}
                onSelectTx={setMobileSelectedTx}
                onNavigate={navigatePage}
                onBack={backOnMobile}
                onToggleHidden={() => setHidden((v) => !v)}
                onChangeMonth={(next) => {
                  setView("month");
                  setMonth(next);
                }}
                onSearch={setSearch}
                onKindFilter={setKindFilter}
                onAccountFilter={setAccountFilter}
                onOpenQuickAdd={(draft) => {
                  setMobileEditQuickTx(null);
                  setQuickAdd(draft ?? {});
                }}
                onCloseQuickAdd={() => {
                  setQuickAdd(null);
                  setMobileEditQuickTx(null);
                }}
                onQuickEditTx={(tx) => {
                  setQuickAdd(null);
                  setMobileEditQuickTx(tx);
                }}
                onOpenFullTxEditor={(tx) =>
                  setModal({ kind: "transaction", item: tx })
                }
                onDeleteTx={(tx) => void remove("transactions", tx.id)}
                onSaveTransaction={save}
                onSaveProfile={saveUserProfile}
                onAddAccount={() => setModal({ kind: "account" })}
                onAddScopedAccount={canAddScopedAccount ? openScopedAccount : undefined}
                onEditAccount={(acc) => setModal({ kind: "account", item: acc })}
                onDeleteAccount={setAccountToDelete}
                onAddBudget={householdScope ? undefined : (categoryId) =>
                  setBudgetModal({
                    draft: {
                      start_month: month,
                      ...(categoryId ? { category_id: categoryId } : {}),
                    },
                  })
                }
                onEditBudget={(item) => setBudgetModal({ item })}
                onBulkAddBudgets={householdScope ? undefined : () => setBulkAddKind("budgets")}
                onOpenSmsAutoCapture={(accountId) => openSmsAutoCapture(accountId)}
                onSmsLinkAction={(action) => openSmsAutoCapture(undefined, action)}
                onSmsLinksChange={handleSmsLinksChange}
                unparsedSmsCount={unreadMessageCount}
                onOpenUnparsedSms={() => {
                  void refreshUnparsedSms();
                  setUnparsedSmsOpen(true);
                }}
                estimatedCount={estimatedList.length}
                onOpenConfirmAmounts={openConfirmAmounts}
                onImportCapturedAlert={importCapturedAlert}
                onDismissCapturedAlert={dismissCapturedAlert}
                onAddCapturedAlert={addCapturedAlert}
                onOpenRules={() => setRulesOpen(true)}
                onOpenImport={() => setImportOpen(true)}
                onOpenSettings={() => navigatePage("Settings")}
                onSignOut={() => {
                  if (demo) {
                    clearDemoSessionFlag();
                    setDemo(false);
                    setLedger(emptyLedger);
                  } else {
                    backend?.signOut();
                  }
                }}
                onRetry={retryWorkspace}
                showPrimarySubpageAction={
                  !householdScope || (page !== "Categories" && page !== "Net Worth")
                }
                onPrimarySubpageAction={() => {
                  if (page === "Recurring") setRecurringModal({ open: true });
                  else if (page === "Goals") setGoalModal({ open: true });
                  else if (page === "Net Worth") setNetWorthModal({ open: true });
                  else if (page === "Categories") setModal({ kind: "category" });
                }}
                homeTopBanner={renderHomePrompts(tour)}
                syncBanner={<SyncBanner engine={offlineEngine} status={syncStatus} online={online} />}
                canSave={canSave}
                onboardingState={onboardingState}
                onContinueWalkthrough={tour.resumeWalkthrough}
                onRestartWalkthrough={tour.restartWalkthrough}
                onStartChapter={tour.startChapter}
                onOpenHelpArticle={(id) => setContextHelpArticleId(id)}
                ownedByHome={ownedByHome}
                onSaveAttributedExpense={
                  !demo && session ? handleSaveAttributedExpense : undefined
                }
                sharedExpenses={sharedExpenses}
                secondaryContent={
                  <>
                    {secondaryPages}
                    {renderHelpPage(tour)}
                    {renderSettingsPage(tour)}
                  </>
                }
              />
              </CrashBoundary>
              {!workspacePending && renderSharedModals(tour)}
            </>
          ) : (
            <div className="shell web-workspace">
              <Sidebar
                page={page}
                demo={demo}
                session={session}
                userProfile={userProfile}
                capturedAlerts={openingWorkspace ? [] : ledger.captured_alerts}
                unparsedSmsCount={openingWorkspace ? 0 : unreadMessageCount}
                foreignCount={openingWorkspace ? 0 : estimatedList.length}
                onNavigate={navigatePage}
                onOpenSettings={() => navigatePage("Settings")}
                onSignOutDemo={(empty) => {
                  clearDemoSessionFlag();
                  setDemo(false);
                  setLedger(empty);
                }}
              />
              <MobileNav
                page={page}
                demo={demo}
                session={session}
                reviewCount={workspacePending ? 0 : summarizeCapturedAlertQueue(ledger.captured_alerts, unreadMessageCount, estimatedList.length).totalNeedsReview}
                linkedSmsCount={workspacePending ? 0 : smsLinks.length}
                onNavigate={navigatePage}
                onOpenSettings={() => navigatePage("Settings")}
                onOpenRules={() => setRulesOpen(true)}
                onOpenSmsAutoCapture={() => openSmsAutoCapture()}
                onSignOutDemo={(empty) => {
                  clearDemoSessionFlag();
                  setDemo(false);
                  setLedger(empty);
                }}
              />
      <main>
        <AppTopbar
          page={page}
          demo={demo}
          session={session}
          userProfile={userProfile}
          currency={repCurr}
          hidden={hidden}
          onToggleHidden={() => setHidden((v) => !v)}
          onOpenProfile={() => navigatePage("Profile")}
          onOpenSettings={() => navigatePage("Settings")}
        />
        <div className="content">
          <PwaBanners
            online={online || offlineReady}
            demo={demo}
            updateAvailable={Boolean(swUpdate)}
            onApplyUpdate={() => swUpdate?.()}
          />
          <SyncBanner engine={offlineEngine} status={syncStatus} online={online} />
          <AppPageHeader
            page={page}
            demo={demo}
            loading={refreshingWorkspace}
            busy={busy}
            error={workspacePending ? "" : error}
            month={month}
            rangeFrom={rangeFrom}
            span={span}
            activeMonths={activeMonths}
            scopes={apkMobile || workspacePending ? [] : scopeHouseholds}
            scope={scope}
            onScopeChange={changeScope}
            onExitDemo={() => {
              setWebPortalRequested(true);
              setDemo(false);
              setLedger(emptyLedger);
            }}
            showPrimaryAction={
              !workspacePending &&
              (page === "Accounts"
                ? canAddScopedAccount
                : page === "Categories"
                  ? !householdScope || canAddOwnedCategoryInScope
                  : true)
            }
            onPrimaryAction={() => {
              if (page === "Accounts") {
                openScopedAccount();
              } else if (page === "Recurring") {
                setRecurringModal({ open: true });
              } else if (page === "Budgets") {
                if (canAddOwnedBudgetInScope) {
                  setOwnedBudgetCreateSignal((n) => n + 1);
                } else {
                  setBudgetModal({ draft: { start_month: month } });
                }
              } else if (page === "Categories") {
                if (canAddOwnedCategoryInScope) {
                  setOwnedCategoryCreateSignal((n) => n + 1);
                } else {
                  setModal({ kind: "category" });
                }
              } else if (page === "Goals") {
                setGoalModal({ open: true });
              } else if (page === "Net Worth") {
                setNetWorthModal({ open: true });
              } else {
                setQuickAdd({});
              }
            }}
            onRetry={retryWorkspace}
            onPeriodChange={(next) => {
              setView(next.span);
              setMonth(next.month);
              if (next.from) setRangeFrom(next.from);
            }}
          />
          {!demo && (
            <SchemaBanner
              status={schemaStatus}
              dismissed={schemaDismissed}
              onDismiss={() => setSchemaDismissed(true)}
              backendKind={backend?.kind}
            />
          )}
          {workspacePending ? (
            <WorkspacePlaceholder page={page} state={workspacePending} onRetry={retryWorkspace} />
          ) : (
          <CrashBoundary resetKeys={[page]} onGoHome={() => navigatePage("Overview")}>
          <div key={page} className="content-stage">
          {page === "Profile" && (
            <ProfilePage
              profile={userProfile}
              session={session}
              demo={demo}
              ledger={ledger}
              onSaveProfile={saveUserProfile}
              onOpenSettings={() => navigatePage("Settings")}
              onSignOut={() => {
                if (demo) {
                  setDemo(false);
                  setLedger(emptyLedger);
                } else {
                  backend?.signOut();
                }
              }}
            />
          )}
          {page === "Overview" && (
            <OverviewPage
              ledger={overviewLedger}
              displayCategories={displayCategories}
              statsLedger={statsLedger}
              firstMonth={span === "all" ? null : firstMonth}
              homeScopeKey={homeScopeKey}
              sectionPending={workspacePartPending}
              onRequestSection={requestWorkspacePart}
              fxRevision={fxRevision}
              net={net}
              summary={summary}
              rangeLabel={rangeLabel}
              hidden={hidden}
              concealed={concealed}
              spending={spending}
              monthly={scopedMonthly}
              month={month}
              busy={busy}
              estimatedCount={estimatedList.length}
              unparsedSmsCount={unreadMessageCount}
              topBanner={renderHomePrompts(tour)}
              onNavigate={navigatePage}
              onOpenActivity={({ kind, accountId }) => {
                navigatePage("Transactions");
                setKindFilter(kind ?? "");
                setAccountFilter(accountId ?? "");
              }}
              onAddAccount={canAddScopedAccount ? openScopedAccount : undefined}
              onOpenModal={setModal}
              onOpenRecurring={(tab = "schedules", filter = "all") => {
                setRecurringTab(tab);
                setRecurringFilter(filter);
                setPage("Recurring");
              }}
              onConfirmOccurrence={(schedule, occurrenceDate) =>
                setConfirmOcc({ schedule, occurrenceDate })
              }
              onAddGoal={() => setGoalModal({ open: true })}
              onContributeGoal={(goal) => setGoalContributeTarget(goal)}
            />
          )}
          {page === "Budgets" && (
            <Suspense
              fallback={
                <div className="loading-inline">{uiText("Loading…")}</div>
              }
            >
              <BudgetsPage
                workspaceItemOperations={workspaceItemOperations}
                ledger={statsLedger}
                ownedBackend={!demo && session ? backend : undefined}
                households={scopeHouseholds}
                householdExpenses={sharedExpenses}
                ownedCreateSignal={ownedBudgetCreateSignal}
                scope={scope}
                month={month}
                onMonthChange={(next) => {
                  // Keep a custom range's length when Budgets moves the shared month.
                  if (span === "custom")
                    setRangeFrom((from) =>
                      shiftMonth(from, monthsBetween(month, next) - 1),
                    );
                  setMonth(next);
                }}
                concealed={concealed}
                busy={busy}
                onAdd={(draft) => setBudgetModal({ draft })}
                onEdit={(item) => setBudgetModal({ item })}
                onDelete={(item) => void remove("budgets", item.id)}
                onBulkAdd={() => setBulkAddKind("budgets")}
                onOpenHelpArticle={(id) => setContextHelpArticleId(id)}
              />
            </Suspense>
          )}
          {secondaryPages}
          {renderHelpPage(tour)}
          {renderSettingsPage(tour)}
          {page === "Inbox" && (
            <TriageInboxPage
              key={inboxTab ?? "inbox"}
              initialTab={inboxTab}
              foreignCount={estimatedList.length}
              foreignReview={
                <FxReviewPage
                  ledger={ledger}
                  reportingCurrency={repCurr}
                  busy={busy}
                  hidden={hidden}
                  onConfirm={handleConfirmForeignAmount}
                />
              }
              ledger={reviewLedger}
              owner={demo ? "demo" : (session?.user.id ?? "anonymous")}
              learning={learningStore}
              busy={busy}
              concealed={concealed}
              unparsedItems={unparsedSmsItems}
              encryptedClusters={encryptedClusters}
              onApproveStagedGroup={handleApproveStagedGroup}
              onDismissStagedAlerts={handleDismissStagedAlerts}
              onImportAllStagedUncategorised={handleApproveStagedGroup}
              onCategoriseLedgerGroup={handleCategoriseLedgerGroup}
              onConvertLedgerGroupToTransfer={handleConvertLedgerGroupToTransfer}
              onSaveRule={(rule) => saveRule(rule)}
              onTeachSms={(target, meta) => {
                setActiveEncryptedClusterId(meta?.encryptedClusterId ?? null);
                setTeachSmsTarget(target);
              }}
              onDismissUnparsedItems={handleDismissUnparsedMany}
              onUploadEncryptedClusters={handleUploadEncryptedClusters}
              onDeleteEncryptedCluster={handleDeleteEncryptedCluster}
              onOpenSmsAutoCapture={() => openSmsAutoCapture()}
              onOpenHelpArticle={(id) => setContextHelpArticleId(id)}
            />
          )}
          {page === "Accounts" && (
            <AccountsPage
              ledger={ledger}
              visibleAccounts={scopedLedger.accounts}
              scope={scope}
              households={scopeHouseholds}
              canAdd={canAddScopedAccount}
              net={net}
              density={density}
              busy={busy}
              concealed={concealed}
              balanceNote={balanceNote}
              onSelectAccount={(accountId) => {
                setPage("Transactions");
                setAccountFilter(accountId);
                setAttributionFilter("all");
              }}
              onOpenModal={(modal) => {
                if (modal?.kind === "account" && !modal.item) openScopedAccount();
                else setModal(modal);
              }}
              onDeleteAccount={setAccountToDelete}
              smsLinks={smsLinks}
              onOpenSmsAutoCapture={(accountId) => {
                setSmsAutoCaptureAccountId(accountId ?? undefined);
                setSmsAutoCaptureOpen(true);
              }}
            />
          )}
          {page === "Transactions" && (
            <TransactionsPanel
              key={demo ? "demo" : session?.user.id}
              ledger={ledger}
              visibleTransactions={reportDrillThrough ? new Set(statsLedger.transactions) : scopedRows ?? undefined}
              drillThroughFilter={reportDrillThrough}
              onClearDrillThrough={() => setReportDrillThrough(null)}
              displayCategories={displayCategories}
              households={scopeHouseholds}
              settlements={sharedSettlements}
              attributionFilter={attributionFilter}
              onAttributionFilter={setAttributionFilter}
              from={
                view === "all" ? undefined : start.toISOString().slice(0, 10)
              }
              to={view === "all" ? undefined : end.toISOString().slice(0, 10)}
              hidden={hidden}
              busy={busy}
              loading={loading}
              search={search}
              onSearch={setSearch}
              accountFilter={accountFilter}
              onAccountFilter={(next) => {
                setAccountFilter(next);
                setAttributionFilter("all");
              }}
              categoryFilter={categoryFilter}
              onCategoryFilter={setCategoryFilter}
              kindFilter={kindFilter}
              onKindFilter={setKindFilter}
              selected={selected}
              onSelectionChange={setSelected}
              onImport={() => setImportOpen(true)}
              onImportSms={() => setSmsOpen(true)}
              onImportPdf={() => setPdfOpen(true)}
              pendingAlertCount={
                pendingCapturedAlerts(ledger.captured_alerts).length
              }
              estimatedCount={estimatedList.length}
              onOpenConfirmAmounts={openConfirmAmounts}
              onOpenCaptureAlerts={() => setCaptureAlertsOpen(true)}
              onEditSelected={setBulkItems}
              onDeleteSelected={(items) =>
                setTransactionsToDelete(items.map((t) => t.id))
              }
              onEdit={(t) => setModal({ kind: "transaction", item: t })}
              onDelete={(t) => void remove("transactions", t.id)}
              onCategorize={(t, categoryId) => void categorize(t, categoryId)}
              ownedCategoryReader={!demo && online && session && backend?.assignOwnedExpenseCategory ? readOwnedExpenseCategories : undefined}
              ownedCategoryHomes={accountHomes}
              onAssignOwnedCategory={async (home, transaction, category) => {
                if (demo || !online || !session || !backend?.assignOwnedExpenseCategory) throw new Error("Sign in and reconnect to change the household category.");
                const current = generation.current;
                const saved = await backend.assignOwnedExpenseCategory(home, transaction.id, category?.id ?? null);
                if (current !== generation.current) return;
                if (saved.id !== transaction.id || saved.category_id !== (category?.id ?? null))
                  throw new Error("Could not confirm the household category change.");
                setLedger((l) => ({
                  ...l,
                  categories: category && !l.categories.some((item) => item.id === category.id) ? [...l.categories, category] : l.categories,
                  transactions: l.transactions.map((item) => item.id === saved.id ? { ...item, category_id: saved.category_id } : item),
                }));
              }}
            />
          )}
          </div>
          </CrashBoundary>
          )}
          <footer>
            <img src="/icons/icon.svg" alt="" width={14} height={14} />
            <span>{t("footer.tagline")}</span>
            <span className="footer-brand">{t("footer.brand")}</span>
          </footer>
        </div>
      </main>
      {!workspacePending && renderSharedModals(tour)}
      {!workspacePending && <QuickAddFab disabled={busy} onClick={() => setQuickAdd({})} />}
      {!workspacePending && quickAdd && (
        <QuickAddModal
          ledger={ledger}
          initialDraft={quickAdd}
          busy={busy}
          online={canSave}
          demo={demo}
          scope={scope}
          userId={session?.user.id}
          households={scopeHouseholds}
          ownedByHome={ownedByHome}
          onClose={() => setQuickAdd(null)}
          onSave={save}
          onSaveAttributedExpense={
            !demo && session ? handleSaveAttributedExpense : undefined
          }
          onAddAccount={() => setModal({ kind: "account" })}
          onMoreDetails={(draft) => {
            setQuickAdd(null);
            setModal({ kind: "transaction", item: draft });
          }}
        />
      )}
    </div>
          )
        }
      </TourConsumer>
    </TourProvider>
    </AccountViewerContext.Provider>
    </LoadProgressContext.Provider>
    </ItemActionsContext.Provider>
  );
}
function SifrThemeBridge({ children }: { children: React.ReactNode }) {
  const { locale } = useLocale();
  const { theme } = useThemeMode();
  return (
    <ThemeProvider
      brand="sifr"
      theme={theme}
      locale={locale}
      messages={{
        app: locale === "ar" ? BRAND.nameAr : BRAND.name,
        appFull: locale === "ar" ? BRAND.fullNameAr : BRAND.fullName,
      }}
    >
      {children}
    </ThemeProvider>
  );
}

// Fetch the most visited pages in the background after the first screen is up,
// so opening them feels instant.
preloadWhenIdle([TransactionsPanel, AccountsPage, CategoriesPage, TriageInboxPage]);

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <LocaleProvider>
      <SifrThemeBridge>
        <CrashBoundary fullPage>
          <App />
        </CrashBoundary>
        <ConfirmHost />
      </SifrThemeBridge>
    </LocaleProvider>
  </React.StrictMode>,
);
