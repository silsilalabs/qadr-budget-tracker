import { Suspense, useMemo, useState, useEffect, type ComponentProps, type ReactNode } from "react";
import { withAttributableCategories } from "./householdImport";
import { lazyComponent } from "./lazyComponent";
import { planAccountDeletion } from "./accountDeletion";
const BulkEdit = lazyComponent(() => import("./BulkEdit").then((m) => m.BulkEdit));
import type { MoveRequest } from "./moveToHomePlan";
import type { BudgetDraft } from "./BudgetsView";
const BudgetEditorModal = lazyComponent(() => import("./BudgetsView").then((m) => m.BudgetEditorModal));
import { planCategoryDeletion } from "./categoryDeletion";
import {
  backend,
  createLearningStore,
  createPresetStore,
  type Session,
} from "./client";
import type { ImportTransaction } from "./csv";
import type { ImportBatchInfo } from "./useImportAndBulk";
const DeleteAccountDialog = lazyComponent(() => import("./DeleteAccount").then((m) => m.DeleteAccountDialog));
const DeleteCategoriesDialog = lazyComponent(() => import("./DeleteCategories").then((m) => m.DeleteCategoriesDialog));
const DeleteMoneyAccountDialog = lazyComponent(() => import("./DeleteMoneyAccount").then((m) => m.DeleteMoneyAccountDialog));
const DeleteTransactionsDialog = lazyComponent(() => import("./DeleteTransactions").then((m) => m.DeleteTransactionsDialog));
import {
  accountCurrency,
  emptyLedger,
  type Account,
  type Budget,
  type CapturedAlert,
  type Category,
  type EncryptedSmsClusterRecord,
  type Ledger,
  type RecurringOccurrenceRecord,
  type RecurringSchedule,
  type Transaction,
  type TransactionRule,
} from "./domain";
const ConfirmAmountsModal = lazyComponent(() => import("./ConfirmAmountsModal").then((m) => m.ConfirmAmountsModal));
import type { AttributedPersonalExpenseSave, EditorModalState } from "./EditorModal";
const Editor = lazyComponent(() => import("./EditorModal").then((m) => m.Editor));
import type { OwnedHouseholdData } from "./householdWorkspaces";
import type { LedgerScope } from "./scope";
const RulesManagerModal = lazyComponent(() => import("./RulesManager").then((m) => m.RulesManagerModal));
const ConfirmOccurrenceModal = lazyComponent(() => import("./RecurringView").then((m) => m.ConfirmOccurrenceModal));
const RecurringEditorModal = lazyComponent(() => import("./RecurringView").then((m) => m.RecurringEditorModal));
import type { TeachSmsTarget } from "./TeachSmsModal";
const TeachSmsModal = lazyComponent(() => import("./TeachSmsModal").then((m) => m.TeachSmsModal));
const UnparsedSmsModal = lazyComponent(() => import("./UnparsedSmsModal").then((m) => m.UnparsedSmsModal));
import { planTransactionDeletion } from "./transactionDeletion";
import type {
  UnparsedSmsItem,
} from "./mobile/platformBridge";
import { normalizeSender, type SmsAccountLink, type SmsLinkAction } from "./mobile/smsLinks";
import type { LearnedTemplate } from "./sms/types";
import { Button } from "@silsilalabs/ui";

const CsvImport = lazyComponent(() => import("./CsvImport").then((m) => m.CsvImport));
const SmsImport = lazyComponent(() => import("./SmsImport").then((m) => m.SmsImport));
const PdfImport = lazyComponent(() => import("./PdfImport").then((m) => m.PdfImport));
const CaptureAlertsModal = lazyComponent(() => import("./CaptureAlertsModal").then((m) => m.CaptureAlertsModal));
const SmsAutoCaptureModal = lazyComponent(() => import("./SmsAutoCaptureModal").then((m) => m.SmsAutoCaptureModal));

export function AppModals({
  accountHomes,
  scope,
  ownedByHome,
  periodRange,
  onDrillDownAccount,
  onSaveAttributedExpense,
  demo,
  session,
  ledger,
  setLedger,
  busy,
  hidden,
  concealed,
  load,
  save,
  confirmAmountsOpen = false,
  confirmAmountsTxId,
  setConfirmAmountsOpen,
  onConfirmForeignAmount,
  unparsedSmsOpen = false,
  setUnparsedSmsOpen,
  unparsedSmsItems = [],
  onDismissUnparsedSms,
  onDismissUnparsedMany,
  smsOwnerKey,
  onTeachUnparsedSms,
  onUploadEncryptedClusters,
  learnedTemplates = [],
  onStageToInbox,
  onOpenTriageInbox,
  onUnparsedAdded,
  teachSmsTarget = null,
  setTeachSmsTarget,
  onSaveLearnedTemplate,
  deleteOpen,
  setDeleteOpen,
  accountToDelete,
  setAccountToDelete,
  deleteMoneyAccount,
  categoriesToDelete,
  setCategoriesToDelete,
  deleteCategories,
  transactionsToDelete,
  setTransactionsToDelete,
  deleteTransactions,
  bulkItems,
  setBulkItems,
  bulkUpdate,
  moveToHome,
  importOpen,
  setImportOpen,
  smsOpen,
  setSmsOpen,
  pdfOpen,
  setPdfOpen,
  captureAlertsOpen,
  setCaptureAlertsOpen,
  smsAutoCaptureOpen,
  smsAutoCaptureAccountId,
  smsLinkAction,
  setSmsAutoCaptureOpen,
  smsLinks,
  onSmsLinksChange,
  onImportCapturedAlert,
  onDismissCapturedAlert,
  onAddCapturedAlert,
  importTransactions,
  createCategories,
  presetStore,
  learningStore,
  recurringModal,
  setRecurringModal,
  saveRecurring,
  unlinkOccurrence,
  transferSettleUp,
  budgetModal,
  setBudgetModal,
  saveBudget,
  confirmOcc,
  setConfirmOcc,
  confirmCreateOccurrence,
  confirmLinkOccurrence,
  confirmTransferHistory,
  modal,
  setModal,
  rulesOpen,
  setRulesOpen,
  saveRule,
  deleteRule,
  onOpenHelpArticle,
}: {
  accountHomes?: { id: string; name: string }[];
  scope?: LedgerScope;
  ownedByHome?: Record<string, OwnedHouseholdData>;
  periodRange?: { from?: string; to?: string; label: string };
  onDrillDownAccount?: (
    accountId: string,
    filter: "all" | "personal" | "household",
  ) => void;
  onSaveAttributedExpense?: (
    input: AttributedPersonalExpenseSave,
  ) => Promise<void>;
  demo: boolean;
  session: Session | null;
  ledger: Ledger;
  setLedger: (l: Ledger) => void;
  busy: boolean;
  hidden: boolean;
  concealed: (v: number, currency?: string) => string;
  load: () => Promise<void>;
  save: (
    table: "accounts" | "categories" | "transactions",
    value: Record<string, unknown>,
    id?: string,
    options?: { receiptFile?: File | null; removeReceipt?: boolean },
  ) => Promise<void>;
  rulesOpen: boolean;
  setRulesOpen: (v: boolean) => void;
  saveRule: (rule: Omit<TransactionRule, "id">, id?: string) => Promise<void>;
  deleteRule: (id: string) => Promise<void>;
  confirmAmountsOpen?: boolean;
  confirmAmountsTxId?: string | null;
  setConfirmAmountsOpen?: (v: boolean) => void;
  onConfirmForeignAmount?: (
    tx: Transaction,
    patch: Pick<Transaction, "amount" | "fx_rate" | "fx_source" | "fx_status">,
  ) => Promise<void>;
  unparsedSmsOpen?: boolean;
  setUnparsedSmsOpen?: (v: boolean) => void;
  unparsedSmsItems?: UnparsedSmsItem[];
  onDismissUnparsedSms?: (item: UnparsedSmsItem) => void;
  onDismissUnparsedMany?: (items: UnparsedSmsItem[]) => Promise<void> | void;
  smsOwnerKey: string;
  onTeachUnparsedSms?: (items: UnparsedSmsItem[]) => void;
  onUploadEncryptedClusters?: (
    clusters: Omit<EncryptedSmsClusterRecord, "id">[],
  ) => Promise<void>;
  learnedTemplates?: LearnedTemplate[];
  onStageToInbox?: (
    drafts: Omit<CapturedAlert, "id">[],
    onProgress?: (done: number, total: number) => void,
  ) => Promise<number>;
  onOpenTriageInbox?: () => void;
  onUnparsedAdded?: () => void;
  teachSmsTarget?: TeachSmsTarget | null;
  setTeachSmsTarget?: (target: TeachSmsTarget | null) => void;
  onSaveLearnedTemplate?: (
    template: LearnedTemplate,
    target: TeachSmsTarget,
  ) => Promise<void> | void;
  deleteOpen: boolean;
  setDeleteOpen: (v: boolean) => void;
  accountToDelete: Account | null;
  setAccountToDelete: (a: Account | null) => void;
  deleteMoneyAccount: (a: Account) => void;
  categoriesToDelete: string[] | null;
  setCategoriesToDelete: (ids: string[] | null) => void;
  deleteCategories: (ids: string[], target: string | null) => void;
  transactionsToDelete: string[] | null;
  setTransactionsToDelete: (ids: string[] | null) => void;
  deleteTransactions: (ids: string[]) => void;
  bulkItems: Transaction[] | null;
  setBulkItems: (items: Transaction[] | null) => void;
  moveToHome?: (
    requests: MoveRequest[],
    progress: (records: Transaction[]) => void,
  ) => Promise<void>;
  bulkUpdate: (
    rows: Transaction[],
    progress: (records: Transaction[]) => void,
  ) => Promise<void>;
  importOpen: boolean;
  setImportOpen: (v: boolean) => void;
  smsOpen: boolean;
  setSmsOpen: (v: boolean) => void;
  pdfOpen: boolean;
  setPdfOpen: (v: boolean) => void;
  captureAlertsOpen: boolean;
  setCaptureAlertsOpen: (v: boolean) => void;
  smsAutoCaptureOpen: boolean;
  smsAutoCaptureAccountId?: string;
  smsLinkAction?: SmsLinkAction;
  setSmsAutoCaptureOpen: (v: boolean) => void;
  smsLinks: SmsAccountLink[];
  onSmsLinksChange: (next: SmsAccountLink[]) => Promise<void>;
  onImportCapturedAlert: (
    alert: CapturedAlert,
    tx: ImportTransaction,
  ) => Promise<void>;
  onDismissCapturedAlert: (alertId: string) => Promise<void>;
  onAddCapturedAlert: (draft: Omit<CapturedAlert, "id">) => Promise<void>;
  importTransactions: (
    rows: ImportTransaction[],
    progress: (n: number) => void,
    source?: string,
    onSaved?: (n: number) => void,
    paired?: Transaction[],
    confirmExistingSms?: boolean,
    batch?: ImportBatchInfo,
  ) => Promise<void>;
  createCategories: (
    rows: Omit<Category, "id">[],
    progress: (n: number) => void,
  ) => Promise<void>;
  presetStore: ReturnType<typeof createPresetStore>;
  learningStore: ReturnType<typeof createLearningStore>;
  recurringModal: {
    open: true;
    item?: RecurringSchedule;
    initialDraft?: Partial<Omit<RecurringSchedule, "id">>;
  } | null;
  setRecurringModal: (v: null) => void;
  saveRecurring: (
    value: Omit<RecurringSchedule, "id">,
    id?: string,
  ) => Promise<void>;
  unlinkOccurrence: (occurrenceId: string) => Promise<void>;
  /** Counting a saved transfer as a household settle-up, in the transaction editor. */
  transferSettleUp?: ComponentProps<typeof Editor>["transferSettleUp"];
  budgetModal: { item?: Budget; draft?: Partial<BudgetDraft> } | null;
  setBudgetModal: (v: null) => void;
  saveBudget: (value: BudgetDraft, id?: string) => Promise<void>;
  confirmOcc: {
    schedule: RecurringSchedule;
    occurrenceDate: string;
    existingConfirmation?: RecurringOccurrenceRecord;
  } | null;
  setConfirmOcc: (v: null) => void;
  confirmCreateOccurrence: (
    schedule: RecurringSchedule,
    occurrenceDate: string,
    tx: Omit<Transaction, "id">,
  ) => Promise<void>;
  confirmLinkOccurrence: (
    schedule: RecurringSchedule,
    occurrenceDate: string,
    transactionId: string,
    existingConfirmationId?: string,
  ) => Promise<void>;
  confirmTransferHistory: (
    schedule: RecurringSchedule,
    transactionIds: readonly string[],
  ) => Promise<void>;
  modal: EditorModalState;
  setModal: (v: EditorModalState) => void;
  onOpenHelpArticle?: (articleId: string) => void;
}) {
  // Review screens and rules also offer the household categories you can send your own expenses to.
  const reviewLedger = useMemo(
    () => withAttributableCategories(ledger, ownedByHome ?? {}),
    [ledger, ownedByHome],
  );
  const [savedGroup, setSavedGroup] = useState<{ items: UnparsedSmsItem[]; link: SmsAccountLink } | null>(null);
  useEffect(() => { if (!smsAutoCaptureOpen) setSavedGroup(null); }, [smsAutoCaptureOpen]);
  const [transferScheduleOwner, setTransferScheduleOwner] = useState<string>();
  const checkingTransferSchedules = Boolean(recurringModal?.open);
  const sessionId = session?.user.id;
  useEffect(() => {
    if (demo || !sessionId || !checkingTransferSchedules || !backend?.supportsRecurringTransfers) return;
    let canceled = false;
    void backend.supportsRecurringTransfers().then(
      (supported) => { if (!canceled) setTransferScheduleOwner(supported ? sessionId : undefined); },
      () => { if (!canceled) setTransferScheduleOwner(undefined); },
    );
    return () => { canceled = true; };
  }, [demo, sessionId, checkingTransferSchedules]);
  return (
    <>
      {deleteOpen && backend && session && (
        <DeleteAccountDialog
          email={session.user.email}
          onClose={() => setDeleteOpen(false)}
          onDelete={async (progress) => {
            try {
              await backend!.deleteAccount(progress);
            } catch (e) {
              void load();
              throw e;
            }
            setDeleteOpen(false);
            setLedger(emptyLedger);
          }}
        />
      )}
      {accountToDelete && (
        <DeleteMoneyAccountDialog
          account={accountToDelete}
          plan={planAccountDeletion(ledger, accountToDelete.id)}
          onClose={() => setAccountToDelete(null)}
          onDelete={() => deleteMoneyAccount(accountToDelete)}
        />
      )}
      {categoriesToDelete && (
        <DeleteCategoriesDialog
          categories={ledger.categories.filter((c) =>
            categoriesToDelete.includes(c.id),
          )}
          plan={planCategoryDeletion(ledger, categoriesToDelete)}
          remaining={ledger.categories.filter(
            (c) => !categoriesToDelete.includes(c.id),
          )}
          onClose={() => setCategoriesToDelete(null)}
          onDelete={(target) => deleteCategories(categoriesToDelete, target)}
        />
      )}
      {transactionsToDelete && (
        <DeleteTransactionsDialog
          transactions={ledger.transactions
            .filter((t) => transactionsToDelete.includes(t.id))
            .sort((a, b) => b.date.localeCompare(a.date))}
          plan={planTransactionDeletion(ledger, transactionsToDelete)}
          accounts={ledger.accounts}
          categories={ledger.categories}
          hidden={hidden}
          onClose={() => setTransactionsToDelete(null)}
          onDelete={() => deleteTransactions(transactionsToDelete)}
        />
      )}
      {bulkItems && (
        <BulkEdit
          items={bulkItems}
          ledger={ledger}
          households={accountHomes}
          ownedByHome={ownedByHome}
          userId={demo ? undefined : session?.user.id}
          onClose={() => {
            if (!busy) setBulkItems(null);
          }}
          onApply={bulkUpdate}
          onMoveToHome={moveToHome}
        />
      )}
      {importOpen && (
        <Suspense fallback={null}>
          <CsvImport
            ledger={ledger}
            onClose={() => setImportOpen(false)}
            onImport={(rows, progress, paired, stats) =>
              importTransactions(
                rows,
                progress,
                "CSV import:",
                undefined,
                paired,
                false,
                { source: "csv", ...stats },
              )
            }
            onCreateCategories={createCategories}
            presetStore={presetStore}
            onCreateCategory={async (value) => {
              await save("categories", value);
            }}
            onOpenHelpArticle={onOpenHelpArticle}
          />
        </Suspense>
      )}
      {smsOpen && (
        <Suspense fallback={null}>
          <SmsImport
            ledger={reviewLedger}
            owner={demo ? "demo" : (session?.user.id ?? "anonymous")}
            learning={learningStore}
            onClose={() => setSmsOpen(false)}
            onImport={(rows, progress, onSaved, stats) =>
              importTransactions(rows, progress, "SMS import:", onSaved, [], false, {
                source: "sms",
                ...stats,
              })
            }
          />
        </Suspense>
      )}
      {pdfOpen && (
        <Suspense fallback={null}>
          <PdfImport
            ledger={ledger}
            onClose={() => setPdfOpen(false)}
            onImport={(rows, progress, paired, stats) =>
              importTransactions(
                rows,
                progress,
                "PDF import:",
                undefined,
                paired,
                false,
                { source: "pdf", ...stats },
              )
            }
          />
        </Suspense>
      )}
      {captureAlertsOpen && (
        <Suspense fallback={null}>
          <CaptureAlertsModal
            demo={demo}
            pbUrl={backend?.url ?? ""}
            backendKind={backend?.kind}
            ledger={reviewLedger}
            owner={demo ? "demo" : (session?.user.id ?? "anonymous")}
            learning={learningStore}
            onClose={() => setCaptureAlertsOpen(false)}
            onImportAlert={onImportCapturedAlert}
            onDismissAlert={onDismissCapturedAlert}
            onAddAlert={onAddCapturedAlert}
            onTeachFromCorrection={
              setTeachSmsTarget ? (target) => setTeachSmsTarget(target) : undefined
            }
            onLoadToken={
              !demo && backend ? () => backend!.loadCaptureToken() : undefined
            }
            onRotateToken={
              !demo && backend ? () => backend!.rotateCaptureToken() : undefined
            }
            onUpdateTokenSettings={
              !demo && backend
                ? (id, patch) => backend!.updateCaptureTokenSettings(id, patch)
                : undefined
            }
          />
        </Suspense>
      )}
      {smsAutoCaptureOpen && (
        <Suspense fallback={null}>
          <SmsAutoCaptureModal
            demo={demo}
            ledger={ledger}
            owner={demo ? "demo" : (session?.user.id ?? "anonymous")}
            learning={learningStore}
            links={smsLinks}
            learnedTemplates={learnedTemplates}
            backendKind={demo ? "supabase" : (backend?.kind ?? "supabase")}
            savedGroup={savedGroup}
            initialAccountId={smsAutoCaptureAccountId}
            entryAction={smsLinkAction}
            onLinksChange={onSmsLinksChange}
            onImportTransactions={(rows, progress, source, onSaved) =>
              importTransactions(rows, progress, source, onSaved, [], true, { source: "sms" })
            }
            onStageToInbox={onStageToInbox}
            onOpenTriageInbox={onOpenTriageInbox}
            smsOwnerKey={smsOwnerKey}
            onTeach={setTeachSmsTarget}
            onUnparsedAdded={onUnparsedAdded}
            onOpenCaptureAlerts={() => setCaptureAlertsOpen(true)}
            onOpenHelpArticle={onOpenHelpArticle}
            onClose={() => { setSavedGroup(null); setSmsAutoCaptureOpen(false); }}
          />
        </Suspense>
      )}
      {recurringModal && (
        <RecurringEditorModal
          item={recurringModal.item}
          initialDraft={recurringModal.initialDraft}
          allowTransfer={demo || Boolean(sessionId && sessionId === transferScheduleOwner)}
          ledger={ledger}
          concealed={concealed}
          busy={busy}
          onClose={() => {
            if (!busy) setRecurringModal(null);
          }}
          onSave={saveRecurring}
          onUnlinkOccurrence={(occurrenceId) =>
            void unlinkOccurrence(occurrenceId)
          }
        />
      )}
      {budgetModal && (
        <BudgetEditorModal
          ledger={ledger}
          item={budgetModal.item}
          draft={budgetModal.draft}
          allowRollover={demo || backend?.kind === "supabase"}
          busy={busy}
          onClose={() => {
            if (!busy) setBudgetModal(null);
          }}
          onSave={saveBudget}
        />
      )}
      {confirmOcc && (
        <ConfirmOccurrenceModal
          schedule={confirmOcc.schedule}
          occurrenceDate={confirmOcc.occurrenceDate}
          existingConfirmation={confirmOcc.existingConfirmation}
          demo={demo}
          ledger={ledger}
          busy={busy}
          onClose={() => {
            if (!busy) setConfirmOcc(null);
          }}
          onConfirmCreate={confirmCreateOccurrence}
          onConfirmLink={confirmLinkOccurrence}
          onConfirmTransferHistory={confirmTransferHistory}
        />
      )}
      {modal && (
        <Editor
          modal={modal}
          accountHomes={accountHomes}
          scope={scope}
          ownedByHome={ownedByHome}
          periodRange={periodRange}
          onDrillDownAccount={onDrillDownAccount}
          onSaveAttributedExpense={onSaveAttributedExpense}
          onSaveRule={demo || backend ? saveRule : undefined}
          allowLoanClassification={demo || backend?.kind === "supabase"}
          userId={demo ? undefined : session?.user.id}
          ledger={ledger}
          busy={busy}
          demo={demo}
          onLoadReceiptUrl={
            !demo && backend
              ? (txId, filename) => backend!.getReceiptBlobUrl(txId, filename)
              : undefined
          }
          onClose={() => {
            if (!busy) setModal(null);
          }}
          save={save}
          onUnlinkOccurrence={(occurrenceId) =>
            void unlinkOccurrence(occurrenceId)
          }
          transferSettleUp={transferSettleUp}
        />
      )}
      {rulesOpen && (
        <RulesManagerModal
          ledger={reviewLedger}
          busy={busy}
          onClose={() => {
            if (!busy) setRulesOpen(false);
          }}
          onSaveRule={saveRule}
          onDeleteRule={deleteRule}
        />
      )}
      {confirmAmountsOpen && onConfirmForeignAmount && setConfirmAmountsOpen && (
        <ConfirmAmountsModal
          ledger={ledger}
          busy={busy}
          initialTxId={confirmAmountsTxId}
          onConfirm={onConfirmForeignAmount}
          onClose={() => {
            if (!busy) setConfirmAmountsOpen(false);
          }}
        />
      )}
      {unparsedSmsOpen && setUnparsedSmsOpen && onDismissUnparsedSms && (
        <UnparsedSmsModal
          items={unparsedSmsItems}
          busy={busy}
          onDismiss={onDismissUnparsedSms}
          onDismissMany={onDismissUnparsedMany}
          reviewAction={items => smsLinks.filter(link => link.enabled &&
            link.senders.some(sender => normalizeSender(sender) === normalizeSender(items[0].sender)))
            .map(link => <Button
              variant="secondary"
              size="sm"
              type="button"
              key={link.id}
              disabled={busy}
              onClick={() => { setUnparsedSmsOpen(false); setSavedGroup({ items, link }); setSmsAutoCaptureOpen(true); }}
            >
              Review for {ledger.accounts.find(a => a.id === link.account_id)?.name ?? link.senders[0]}
            </Button>)}
          onTeach={onTeachUnparsedSms}
          onUploadEncryptedClusters={onUploadEncryptedClusters}
          onClose={() => {
            if (!busy) setUnparsedSmsOpen(false);
          }}
        />
      )}
      {teachSmsTarget && setTeachSmsTarget && onSaveLearnedTemplate && (
        <TeachSmsModal
          target={teachSmsTarget}
          links={smsLinks}
          fallbackCurrency={accountCurrency(ledger.accounts[0])}
          accounts={ledger.accounts.filter(account => account.id === teachSmsTarget.accountId || smsLinks.some(link =>
            link.enabled && link.account_id === account.id && link.senders.some(sender => normalizeSender(sender) === normalizeSender(teachSmsTarget.sender))))}
          busy={busy}
          onSave={onSaveLearnedTemplate}
          onClose={() => {
            if (!busy) setTeachSmsTarget(null);
          }}
        />
      )}
    </>
  );
}
