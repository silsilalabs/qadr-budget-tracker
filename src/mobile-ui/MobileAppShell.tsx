import { Button, IconButton, Spinner } from "@silsilalabs/ui";
import { withAttributableCategories } from "../householdImport";
import { summarizeCapturedAlertQueue } from "../triageInbox";
import { WorkspacePlaceholder, type WorkspacePending } from "../WorkspacePlaceholder";
import React, { useEffect } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import type { AppLockConfig } from "../appLockState";
import { pendingCapturedAlerts } from "../captureAlerts";
import type { Session } from "../client";
import type { ImportTransaction } from "../csv";
import type {
  Account,
  Budget,
  CapturedAlert,
  Category,
  HouseholdExpense,
  Ledger,
  Transaction,
} from "../domain";
import { translateText as uiText } from "../i18n";
import type { LearningStore } from "../ledger/learningStore";
import { LedgerScopeSwitch } from "../LedgerScopeSwitch";
import type { SmsAccountLink, SmsLinkAction } from "../mobile/smsLinks";
import type { SpendingItem } from "../OverviewPage";
import type { QuickAddDraft } from "../quickAddLogic";
import { isHouseholdScope, type LedgerScope, type ScopeHousehold } from "../scope";
import { MobileAccounts } from "./MobileAccounts";
import { MobileBottomNav, mobileTabs, type MobileTabId } from "./MobileBottomNav";
import { MobileHome } from "./MobileHome";
import { MobileInsights } from "./MobileInsights";
import { MobileMore } from "./MobileMore";
import { MobilePlan } from "./MobilePlan";
import { MobileQuickAddSheet } from "./MobileQuickAddSheet";
import { MobileSmsInbox } from "./MobileSmsInbox";
import { MobileTransactions } from "./MobileTransactions";
import { MobileTxDetailSheet } from "./MobileTxRow";
import { ProfilePage } from "../ProfilePage";
import type { UserProfile } from "../userProfile";
import type { AttributedPersonalExpenseSave } from "../EditorModal";
import { mergeDisplayCategories, type OwnedHouseholdData } from "../householdWorkspaces";
import type { ChapterId, OnboardingState } from "../onboarding/onboardingState";

const SECONDARY_PAGES = new Set([
  "Recurring",
  "Goals",
  "Net Worth",
  "Reports",
  "Categories",
  "Help",
  "Household",
  "FX review",
  "Settings",
]);

export function MobileAppShell({
  page,
  ledger,
  displayLedger = ledger,
  statsLedger,
  scope = "all",
  scopeHouseholds = [],
  onScopeChange,
  statsMonthly,
  homeScopeKey,
  fxRevision,
  session,
  userProfile,
  demo,
  online,
  month,
  net,
  summary,
  monthly,
  spending,
  hidden,
  busy,
  error,
  search,
  kindFilter,
  accountFilter,
  lockConfig,
  smsLinks,
  learningStore,
  quickAdd,
  editingQuickTx,
  selectedTx,
  onSelectTx,
  onNavigate,
  onBack,
  onToggleHidden,
  onChangeMonth,
  onSearch,
  onKindFilter,
  onAccountFilter,
  onOpenQuickAdd,
  onCloseQuickAdd,
  onQuickEditTx,
  onOpenFullTxEditor,
  onDeleteTx,
  onSaveTransaction,
  onSaveProfile,
  onAddAccount,
  onAddScopedAccount,
  onEditAccount,
  onDeleteAccount,
  onAddBudget,
  onEditBudget,
  onBulkAddBudgets,
  onOpenSmsAutoCapture,
  onSmsLinkAction,
  onSmsLinksChange,
  onOpenUnparsedSms,
  unparsedSmsCount = 0,
  onOpenConfirmAmounts,
  estimatedCount = 0,
  onImportCapturedAlert,
  onDismissCapturedAlert,
  onAddCapturedAlert,
  onOpenRules,
  onOpenImport,
  onOpenSettings,
  onSignOut,
  onRetry,
  onPrimarySubpageAction,
  showPrimarySubpageAction = true,
  secondaryContent,
  workspacePending,
  refreshingWorkspace,
  homeTopBanner,
  syncBanner,
  canSave,
  onboardingState,
  onContinueWalkthrough,
  onRestartWalkthrough,
  onStartChapter,
  onOpenHelpArticle,
  ownedByHome,
  onSaveAttributedExpense,
  sharedExpenses = [],
}: {
  page: string;
  /** Full authorized ledger for editors and global tools. */
  ledger: Ledger;
  /** Only visible accounts, while retaining full history for account balances. */
  displayLedger?: Ledger;
  scope?: LedgerScope;
  scopeHouseholds?: ScopeHousehold[];
  onScopeChange?: (next: LedgerScope) => void;
  /** Scoped ledger without off-budget accounts, for totals and charts. */
  statsLedger?: Ledger;
  statsMonthly?: Transaction[];
  homeScopeKey: string;
  fxRevision: number;
  session: Session | null;
  userProfile: UserProfile;
  demo: boolean;
  online: boolean;
  month: string;
  net: number;
  summary: { income: number; expense: number; estimatedCount?: number };
  monthly: Transaction[];
  spending: SpendingItem[];
  hidden: boolean;
  busy: boolean;
  error: string;
  search: string;
  kindFilter: string;
  accountFilter: string;
  lockConfig: AppLockConfig | null;
  smsLinks: SmsAccountLink[];
  learningStore: LearningStore;
  quickAdd: Partial<QuickAddDraft> | null;
  editingQuickTx: Transaction | null;
  selectedTx: Transaction | null;
  onSelectTx: (tx: Transaction | null) => void;
  onNavigate: (next: string) => void;
  onBack: () => void;
  onToggleHidden: () => void;
  onChangeMonth: (nextMonth: string) => void;
  onSearch: (q: string) => void;
  onKindFilter: (k: string) => void;
  onAccountFilter: (id: string) => void;
  onOpenQuickAdd: (draft?: Partial<QuickAddDraft>) => void;
  onCloseQuickAdd: () => void;
  onQuickEditTx: (tx: Transaction) => void;
  onOpenFullTxEditor: (tx?: Transaction) => void;
  onDeleteTx: (tx: Transaction) => void;
  onSaveTransaction: (
    table: "transactions",
    value: Record<string, unknown>,
    id?: string,
  ) => Promise<void>;
  onSaveProfile: (
    next: UserProfile,
  ) => Promise<{ profile: UserProfile; syncedAvatar: boolean }>;
  onAddAccount: () => void;
  onAddScopedAccount?: () => void;
  onEditAccount: (acc: Account) => void;
  onDeleteAccount: (acc: Account) => void;
  onAddBudget?: (categoryId?: string) => void;
  onEditBudget: (budget: Budget) => void;
  onBulkAddBudgets?: () => void;
  onOpenSmsAutoCapture: (accountId?: string) => void;
  onSmsLinkAction: (action: SmsLinkAction) => void;
  onSmsLinksChange: (links: SmsAccountLink[]) => Promise<void>;
  onOpenUnparsedSms?: () => void;
  unparsedSmsCount?: number;
  onOpenConfirmAmounts?: (txId?: string) => void;
  estimatedCount?: number;
  onImportCapturedAlert: (
    alert: CapturedAlert,
    tx: ImportTransaction,
  ) => Promise<void>;
  onDismissCapturedAlert: (alertId: string) => Promise<void>;
  onAddCapturedAlert: (draft: Omit<CapturedAlert, "id">) => Promise<void>;
  onOpenRules: () => void;
  onOpenImport: () => void;
  onOpenSettings: () => void;
  onSignOut: () => void;
  onRetry: () => void;
  onPrimarySubpageAction: () => void;
  showPrimarySubpageAction?: boolean;
  secondaryContent: React.ReactNode;
  workspacePending?: WorkspacePending | null;
  refreshingWorkspace?: boolean;
  homeTopBanner?: React.ReactNode;
  /** Offline and sync status, shown above every page. */
  syncBanner?: React.ReactNode;
  /** Saving works: online, or offline with a copy of the workspace on the device. */
  canSave?: boolean;
  onboardingState?: OnboardingState;
  onContinueWalkthrough?: () => void;
  onRestartWalkthrough?: () => void;
  onStartChapter?: (chapterId: ChapterId) => void;
  onOpenHelpArticle?: (articleId: string) => void;
  /** Household-owned categories by household, for filing quick adds under them. */
  ownedByHome?: Record<string, OwnedHouseholdData>;
  onSaveAttributedExpense?: (input: AttributedPersonalExpenseSave) => Promise<void>;
  /** Open shared expenses across the user's households, for the Plan hub. */
  sharedExpenses?: HouseholdExpense[];
}) {
  // To review also offers the household categories you can send your own expenses to.
  const reviewLedger = React.useMemo(
    () => withAttributableCategories(ledger, ownedByHome ?? {}),
    [ledger, ownedByHome],
  );
  // Expenses filed under a household category keep its name on every row.
  const displayCategories: Category[] = React.useMemo(
    () => mergeDisplayCategories(ledger.categories, ownedByHome ?? {}),
    [ledger.categories, ownedByHome],
  );
  useEffect(() => {
    document.body.classList.add("is-apk-mode");
    return () => document.body.classList.remove("is-apk-mode");
  }, []);

  const pendingAlerts = pendingCapturedAlerts(ledger.captured_alerts);
  // One number for everything waiting: new bank messages, unread ones and foreign amounts.
  const queueSummary = summarizeCapturedAlertQueue(ledger.captured_alerts, unparsedSmsCount, estimatedCount);
  const householdScope = isHouseholdScope(scope);
  // The workspace switch sits in the title bar so it doesn't push each tab's content down.
  const scopePicker = (
    <LedgerScopeSwitch page={page} households={scopeHouseholds} scope={scope} onChange={onScopeChange} compact />
  );
  const pendingAlertPreview = pendingAlerts
    .slice(0, 2)
    .map((a) => a.parsed_payee || a.sms_sender || a.subject)
    .filter(Boolean)
    .join(" · ");

  const activeTab: MobileTabId =
    page === "Overview"
      ? "Overview"
      : page === "Transactions"
        ? "Transactions"
        : page === "Insights" || page === "Budgets"
          ? "Insights"
          : page === "Accounts" ? "Accounts" : "More";

  const isSecondaryPage = SECONDARY_PAGES.has(page);
  const isSmsReview = page === "SmsReview";
  const isPlan = page === "Plan";
  const isSubpage =
    isSecondaryPage || isSmsReview || isPlan || page === "Accounts" || page === "Profile";
  // The five bottom-nav tabs get the sticky title bar; sub-pages have their own.
  const isTabPage = !isSecondaryPage && !isSmsReview && !isPlan && page !== "Profile";
  const accountsById = new Map(ledger.accounts.map((a) => [a.id, a]));
  const categoriesById = new Map(displayCategories.map((c) => [c.id, c]));
  const owner = demo ? "demo" : session?.user.id ?? "demo";

  return (
    <div className="m-app">
      {isTabPage && (
        <header className="m-companion-header">
          <h1 className="m-page-title">{uiText(mobileTabs.find(tab => tab.id === activeTab)!.label)}</h1>
          {!workspacePending && <div className="m-header-scope">{scopePicker}</div>}
          {/* Adding a transaction belongs to Home and Activity; the other tabs
              have their own add action (new account, add budget). */}
          {!workspacePending && (page === "Overview" || page === "Transactions") && (
            <Button
              variant="primary"
              size="sm"
              leadingIcon={Plus}
              className="m-add-action"
              data-tour="apk-quick-add"
              disabled={busy}
              aria-label={uiText("Add transaction")}
              onClick={() => onOpenQuickAdd({})}
            >
              {uiText("Add")}
            </Button>
          )}
        </header>
      )}
      <div
        key={page}
        className={isSubpage ? "m-subpage-stage" : "m-view-stage"}
      >
      {workspacePending ? (
        <WorkspacePlaceholder page={page} state={workspacePending} onRetry={onRetry} />
      ) : (<>
      {syncBanner}
      {refreshingWorkspace && (
        <p className="workspace-refresh-note" role="status">
          <Spinner size="sm" /> {uiText("Refreshing workspace…")}
        </p>
      )}
      {page === "Overview" && (
        <MobileHome
          ledger={displayLedger}
          displayCategories={displayCategories}
          statsLedger={statsLedger}
          demo={demo}
          online={canSave ?? online}
          month={month}
          homeScopeKey={homeScopeKey}
          fxRevision={fxRevision}
          summary={summary}
          monthly={monthly}
          spending={spending}
          hidden={hidden}
          queueSummary={householdScope ? summarizeCapturedAlertQueue([]) : queueSummary}
          pendingAlertPreview={householdScope ? "" : pendingAlertPreview}
          error={error}
          topBanner={homeTopBanner}
          onToggleHidden={onToggleHidden}
          onChangeMonth={onChangeMonth}
          onOpenActivity={() => onNavigate("Transactions")}
          onOpenActivityKind={(kind) => {
            onNavigate("Transactions");
            onKindFilter(kind);
          }}
          onOpenInsights={() => onNavigate("Insights")}
          onOpenAccounts={() => onNavigate("Accounts")}
          onAddAccount={onAddScopedAccount}
          onOpenSmsReview={() => onNavigate("SmsReview")}
          onOpenNetWorth={() => onNavigate("Net Worth")}
          householdScope={householdScope}
          onSelectTransaction={onSelectTx}
          onExitDemo={onSignOut}
          onRetry={onRetry}
        />
      )}

      {page === "Transactions" && (
        <MobileTransactions
          ledger={ledger}
          displayCategories={displayCategories}
          monthly={monthly}
          month={month}
          search={search}
          kindFilter={kindFilter}
          accountFilter={accountFilter}
          hidden={hidden}
          pendingAlertCount={householdScope ? 0 : queueSummary.totalNeedsReview}
          onChangeMonth={onChangeMonth}
          onSearch={onSearch}
          onKindFilter={onKindFilter}
          onAccountFilter={onAccountFilter}
          onSelectTransaction={onSelectTx}
          onOpenSmsReview={() => onNavigate("SmsReview")}
        />
      )}

      {(page === "Insights" || page === "Budgets") && (
        <MobileInsights
          key={page}
          ledger={statsLedger ?? ledger}
          monthly={statsMonthly ?? monthly}
          spending={spending}
          month={month}
          hidden={hidden}
          initialSubTab={page === "Budgets" ? "budgets" : "analytics"}
          onChangeMonth={onChangeMonth}
          onAddBudget={onAddBudget}
          onEditBudget={onEditBudget}
          onBulkAddBudgets={onBulkAddBudgets}
          onOpenHelpArticle={onOpenHelpArticle}
        />
      )}

      {page === "Accounts" && (
        <MobileAccounts
          ledger={displayLedger}
          monthly={monthly}
          net={net}
          hidden={hidden}
          smsLinks={smsLinks}
          onAddAccount={onAddScopedAccount}
          onEditAccount={onEditAccount}
          onDeleteAccount={onDeleteAccount}
          onViewTransactions={(accountId) => {
            onNavigate("Transactions");
            onAccountFilter(accountId);
          }}
          onOpenSmsAutoCapture={onOpenSmsAutoCapture}
        />
      )}

      {isSmsReview && (
        <MobileSmsInbox
          ledger={reviewLedger}
          queueSummary={queueSummary}
          onOpenUnparsedSms={onOpenUnparsedSms}
          onOpenConfirmAmounts={onOpenConfirmAmounts ? () => onOpenConfirmAmounts() : undefined}
          owner={owner}
          learning={learningStore}
          smsLinks={smsLinks}
          onBack={onBack}
          onImportAlert={onImportCapturedAlert}
          onDismissAlert={onDismissCapturedAlert}
          onAddAlert={onAddCapturedAlert}
          demo={demo}
          onLinkAction={onSmsLinkAction}
          onLinksChange={onSmsLinksChange}
        />
      )}

      {page === "More" && (
        <MobileMore
          ledger={ledger}
          session={session}
          userProfile={userProfile}
          demo={demo}
          online={online}
          hidden={hidden}
          lockConfig={lockConfig}
          queueSummary={queueSummary}
          smsLinks={smsLinks}
          onboardingState={onboardingState}
          onContinueWalkthrough={onContinueWalkthrough}
          onRestartWalkthrough={onRestartWalkthrough}
          onStartChapter={onStartChapter}
          onNavigate={onNavigate}
          onOpenSmsReview={() => onNavigate("SmsReview")}
          onOpenRules={onOpenRules}
          onOpenImport={onOpenImport}
          onOpenSettings={onOpenSettings}
          onSignOut={onSignOut}
        />
      )}

      {page === "Profile" && (
        <ProfilePage
          profile={userProfile}
          session={session}
          demo={demo}
          ledger={ledger}
          mobile
          onSaveProfile={onSaveProfile}
          onOpenSettings={onOpenSettings}
          onSignOut={onSignOut}
          onBack={onBack}
        />
      )}

      {isPlan && (
        <>
          <div className="m-subpage-bar">
            <div className="m-subpage-left">
              <IconButton
                icon={ArrowLeft}
                label={uiText("Back")}
                variant="secondary"
                size="sm"
                flipInRtl
                onClick={onBack}
              />
              <h1 className="m-page-title" style={{ fontSize: 18 }}>
                {uiText("Plan")}
              </h1>
            </div>
          </div>
          <div className="m-subpage-body">
            <MobilePlan
              ledger={displayLedger}
              sharedExpenses={sharedExpenses}
              userId={demo ? null : (session?.user.id ?? null)}
              hidden={hidden}
              onNavigate={onNavigate}
            />
          </div>
        </>
      )}

      {isSecondaryPage && (
        <>
          <div className="m-subpage-bar" data-tour="apk-subpage-bar">
            <div className="m-subpage-left">
              <IconButton
                icon={ArrowLeft}
                label={uiText("Back")}
                variant="secondary"
                size="sm"
                flipInRtl
                onClick={onBack}
              />
              <h1 className="m-page-title" style={{ fontSize: 18 }}>
                {uiText(page)}
              </h1>
            </div>
            <div className="m-header-scope">{scopePicker}</div>
            {showPrimarySubpageAction && page !== "Reports" && page !== "Help" && page !== "Household" && page !== "Settings" && (
              <Button
                variant="primary"
                size="sm"
                leadingIcon={Plus}
                disabled={busy}
                onClick={onPrimarySubpageAction}
              >
                {uiText("Add")}
              </Button>
            )}
          </div>
          <div className="m-subpage-body">{secondaryContent}</div>
        </>
      )}
      </>)}
      </div>

      {!isSmsReview && (
        <MobileBottomNav
          activeTab={activeTab}
          pendingAlertCount={workspacePending ? 0 : queueSummary.totalNeedsReview}
          onSelectTab={(tab) => onNavigate(tab)}
        />
      )}

      {!workspacePending && selectedTx && (
        <MobileTxDetailSheet
          tx={selectedTx}
          category={
            selectedTx.category_id
              ? categoriesById.get(selectedTx.category_id)
              : undefined
          }
          account={accountsById.get(selectedTx.account_id)}
          toAccount={
            selectedTx.to_account_id
              ? accountsById.get(selectedTx.to_account_id)
              : undefined
          }
          hidden={hidden}
          busy={busy}
          onClose={() => onSelectTx(null)}
          onQuickEdit={onQuickEditTx}
          onFullEdit={onOpenFullTxEditor}
          onConfirmAmount={
            onOpenConfirmAmounts
              ? (tx) => onOpenConfirmAmounts(tx.id)
              : undefined
          }
          onDelete={onDeleteTx}
        />
      )}

      {!workspacePending && (quickAdd || editingQuickTx) && (
        <MobileQuickAddSheet
          ledger={ledger}
          initialDraft={quickAdd ?? undefined}
          editingTx={editingQuickTx}
          busy={busy}
          online={canSave ?? online}
          demo={demo}
          onClose={onCloseQuickAdd}
          onSave={onSaveTransaction}
          onAddAccount={onAddAccount}
          onOpenFullEditor={onOpenFullTxEditor}
          scope={scope}
          userId={demo ? undefined : session?.user.id}
          households={scopeHouseholds}
          ownedByHome={ownedByHome}
          onSaveAttributedExpense={onSaveAttributedExpense}
        />
      )}
    </div>
  );
}
