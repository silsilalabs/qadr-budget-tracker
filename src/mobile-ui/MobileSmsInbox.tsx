import { formatShortDate } from "../dates";
import { historyFromLedger } from "../ledger/history";
import { capturedAlertQueueLabel, capturedAlertQueueDetail, type CapturedAlertQueueSummary } from "../triageInbox";
import { AccountOptions } from "../AccountOptions";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Check,
  ClipboardPaste,
  History,
  Pencil,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import {
  alertAmountInCurrency,
  alertToImportTransaction,
  isLikelyTransferAlert,
  matchAccountHint,
  parseClipboardOrShareAlert,
  pendingCapturedAlerts,
  suggestCategoryForAlert,
  suggestTransferAccountsForAlert,
  type AlertDraftOverrides,
} from "../captureAlerts";
import type { ImportTransaction } from "../csv";
import {
  errorMessage,
  money,
  reportingCurrency,
  uaeToday,
  type CapturedAlert,
  type Kind,
  type Ledger,
} from "../domain";
import { translateText as uiText } from "../i18n";
import {
  buildPersonalModel,
  suggestCategory,
  withHistory,
  type LearningExample,
  type LearningSettings,
} from "../ledger/learning";
import type { LearningStore } from "../ledger/learningStore";
import { loadLedgerModel, type ModelState } from "../ledger/loader";
import { loadMap } from "../ledger/mapping";
import {
  platformBridge,
  type NotificationBankApp,
  type SmsPermissionStatus,
} from "../mobile/platformBridge";
import type { SmsAccountLink, SmsLinkAction } from "../mobile/smsLinks";
import { senderDisplayName, smsPermissionDeniedMessage } from "../mobile/captureConsent";
import { CaptureDisclosure } from "../CaptureDisclosure";
import { NotificationCaptureCard } from "../NotificationCaptureCard";
import { buildCategoryChoiceGroups, CATEGORY_EMPTY_LABELS, flattenPickerGroups, sortPickerGroups } from "../categoryOptions";
import { currencyForAccount } from "../amountCurrency";
import { formatCurrencyInput, parseCurrencyMinor } from "../currency";
import { Button, Chip, TextArea, TextField } from "@silsilalabs/ui";
import { SelectField } from "../ui/SelectField";

interface AlertEditState {
  account_id?: string;
  to_account_id?: string;
  category_id?: string | null;
  type?: Kind;
  amountText?: string;
  date?: string;
  payee?: string;
}

export function MobileSmsInbox({
  ledger,
  queueSummary,
  onOpenUnparsedSms,
  onOpenConfirmAmounts,
  owner,
  learning,
  smsLinks,
  onBack,
  onImportAlert,
  onDismissAlert,
  onAddAlert,
  demo,
  onLinkAction,
  onLinksChange,
}: {
  ledger: Ledger;
  queueSummary: CapturedAlertQueueSummary;
  onOpenUnparsedSms?: () => void;
  onOpenConfirmAmounts?: () => void;
  owner: string;
  learning: LearningStore;
  smsLinks: SmsAccountLink[];
  onBack: () => void;
  onImportAlert: (alert: CapturedAlert, tx: ImportTransaction) => Promise<void>;
  onDismissAlert: (alertId: string) => Promise<void>;
  onAddAlert: (draft: Omit<CapturedAlert, "id">) => Promise<void>;
  demo: boolean;
  onLinkAction: (action: SmsLinkAction) => void;
  onLinksChange: (links: SmsAccountLink[]) => Promise<void>;
}) {
  const [catchUpStatus, setCatchUpStatus] = useState("");
  const [removeLinkId, setRemoveLinkId] = useState<string | null>(null);
  const [tab, setTab] = useState<"queue" | "links">("queue");
  const [modelState, setModelState] = useState<ModelState>({ status: "loading" });
  const [settings, setSettings] = useState<LearningSettings | null>(null);
  const [examples, setExamples] = useState<LearningExample[]>([]);
  const [map, setMap] = useState(() => loadMap(owner, ledger.categories).map);
  const [perms, setPerms] = useState<SmsPermissionStatus | null>(null);
  // Google Play wants the disclosure on screen before Android's SMS prompt.
  const [showSmsDisclosure, setShowSmsDisclosure] = useState(false);
  const [bankApps, setBankApps] = useState<NotificationBankApp[]>([]);

  const [edits, setEdits] = useState<Record<string, AlertEditState>>({});
  const [showRaw, setShowRaw] = useState(false);
  const [showEditFields, setShowEditFields] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [busy, setBusy] = useState(false);
  const [reviewedInSession, setReviewedInSession] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Same order as every other category picker (see categoryOptions.ts).
  const pickerCategories = useMemo(
    () =>
      flattenPickerGroups(
        sortPickerGroups(buildCategoryChoiceGroups({ categories: ledger.categories })),
      ),
    [ledger.categories],
  );
  const categoryIds = useMemo(
    () => new Set(ledger.categories.map((c) => c.id)),
    [ledger.categories],
  );
  const accountsById = useMemo(
    () => new Map(ledger.accounts.map((a) => [a.id, a])),
    [ledger.accounts],
  );
  const categoriesById = useMemo(
    () => new Map(ledger.categories.map((c) => [c.id, c])),
    [ledger.categories],
  );

  useEffect(() => {
    let live = true;
    void loadLedgerModel().then((s) => live && setModelState(s));
    void learning
      .load(categoryIds)
      .then((data) => {
        if (!live) return;
        setSettings(data.settings);
        setExamples(data.examples);
        if (data.storedMap) setMap((m) => ({ ...m, ...data.storedMap }));
      })
      .catch(() => {});
    void platformBridge.getPermissionStatus().then((p) => live && setPerms(p));
    return () => {
      live = false;
    };
  }, [categoryIds, learning]);

  const model = modelState.status === "ready" ? modelState.model : null;
  const history = useMemo(
    () => historyFromLedger(ledger),
    [ledger.transactions, ledger.categories],
  );
  const personal = useMemo(
    () =>
      withHistory(
        settings?.learn_consent && examples.length
          ? buildPersonalModel(examples, model, map, categoryIds)
          : null,
        history,
      ),
    [settings?.learn_consent, examples, model, map, categoryIds, history],
  );
  const suggest = useMemo(
    () => (merchant: string | null, amountAed: number) =>
      suggestCategory(personal, model, map, merchant, amountAed),
    [personal, model, map],
  );

  const pending = useMemo(
    () => pendingCapturedAlerts(ledger.captured_alerts),
    [ledger.captured_alerts],
  );
  const current = pending[0] ?? null;

  useEffect(() => {
    setShowRaw(false);
    setShowEditFields(false);
  }, [current?.id]);

  function patchEdit(id: string, patch: AlertEditState) {
    setEdits((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  }

  const currentResolved = useMemo(() => {
    if (!current) return null;
    const d = edits[current.id] ?? {};
    const suggested = suggestCategoryForAlert(current, ledger, suggest);
    const type: Kind =
      d.type ??
      (isLikelyTransferAlert(current) && ledger.accounts.length >= 2
        ? "transfer"
        : current.parsed_type === "income"
          ? "income"
          : "expense");
    const transferDefaults =
      type === "transfer"
        ? suggestTransferAccountsForAlert(current, ledger, null)
        : null;
    const linkedAccountId =
      current.account_id && accountsById.has(current.account_id)
        ? current.account_id
        : undefined;
    const accountId =
      type === "transfer"
        ? (d.account_id ?? transferDefaults?.fromAccountId ?? "")
        : (d.account_id ??
          linkedAccountId ??
          matchAccountHint(current.account_hint, ledger.accounts, null));
    const toAccountId =
      type === "transfer"
        ? (d.to_account_id ?? transferDefaults?.toAccountId ?? "")
        : "";
    const preSuggested =
      !suggested.ruled &&
      current.suggested_category_id &&
      categoryIds.has(current.suggested_category_id)
        ? current.suggested_category_id
        : null;
    // Income only takes a category the user picked: suggestions are
    // learned from spending.
    const categoryId =
      d.category_id !== undefined
        ? (d.category_id ?? "")
        : type === "income"
          ? ""
          : (preSuggested ?? suggested.category_id ?? "");
    const payee = d.payee ?? suggested.payee;
    const date = d.date ?? (current.parsed_date || uaeToday());
    // Show the amount in the chosen account's own currency and decimals.
    const accountCurrency = currencyForAccount(
      ledger.accounts,
      accountId,
      reportingCurrency(ledger),
    );
    const accountAmount = alertAmountInCurrency(current, accountCurrency);
    const amountText =
      d.amountText ??
      (accountAmount > 0
        ? formatCurrencyInput(accountAmount, accountCurrency)
        : "");

    const topPicks = (current.top_suggestions ?? []).filter((s) =>
      categoryIds.has(s.category_id),
    );
    if (topPicks.length === 0 && categoryId && categoriesById.has(categoryId)) {
      topPicks.push({
        category_id: categoryId,
        name: categoriesById.get(categoryId)!.name,
        confidence: current.confidence ?? 0.75,
      });
    }

    return {
      type,
      accountId,
      toAccountId,
      categoryId,
      payee,
      date,
      amountText,
      topPicks,
    };
  }, [current, edits, ledger, suggest, accountsById, categoryIds, categoriesById]);
  const currentAmountCurrency = currencyForAccount(
    ledger.accounts,
    currentResolved?.accountId,
    reportingCurrency(ledger),
  );

  async function handleApprove() {
    if (!current || !currentResolved || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const amount = parseCurrencyMinor(
        currentResolved.amountText,
        currentAmountCurrency,
      );
      const overrides: AlertDraftOverrides = {
        account_id: currentResolved.accountId,
        to_account_id:
          currentResolved.type === "transfer"
            ? currentResolved.toAccountId || null
            : null,
        category_id:
          currentResolved.type !== "transfer"
            ? currentResolved.categoryId || null
            : null,
        type: currentResolved.type,
        amount,
        date: currentResolved.date,
        payee: currentResolved.payee,
      };
      const tx = alertToImportTransaction(current, ledger, overrides, suggest);
      await onImportAlert(current, tx);
      setReviewedInSession((n) => n + 1);
      setNotice(`${uiText("Added")} ${money(tx.amount, currentAmountCurrency)} · ${tx.payee || uiText("Transaction")}`);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleDismiss() {
    if (!current || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await onDismissAlert(current.id);
      setReviewedInSession((n) => n + 1);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function handlePasteSubmit() {
    if (!pasteText.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const draft = parseClipboardOrShareAlert(pasteText, {
        source: "shortcut",
        fallbackDate: uaeToday(),
      });
      await onAddAlert(draft);
      setPasteText("");
      setPasteOpen(false);
      setTab("queue");
      setNotice(uiText("SMS parsed and added to review queue."));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleGrantPerms() {
    setShowSmsDisclosure(false);
    setBusy(true);
    setError("");
    try {
      const next = await platformBridge.requestSmsPermissions();
      setPerms(next);
      if (!next.readSms) {
        setError(uiText(smsPermissionDeniedMessage(next.buildFlavor)));
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const totalInRun = pending.length + reviewedInSession;
  const progressPct =
    totalInRun > 0
      ? Math.max(10, Math.round(((reviewedInSession + 1) / totalInRun) * 100))
      : 100;

  async function scanMissedSms() {
    setBusy(true);
    setError("");
    setCatchUpStatus("");
    try {
      const queued = await platformBridge.triggerCatchUpSync();
      setCatchUpStatus(uiText(queued ? "SMS catch-up scan started." : "SMS catch-up is unavailable on this device."));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function updateLink(link: SmsAccountLink, remove = false) {
    setBusy(true);
    setError("");
    try {
      await onLinksChange(remove ? smsLinks.filter(item => item.id !== link.id) :
        smsLinks.map(item => item.id === link.id ? { ...item, enabled: !item.enabled } : item));
      setRemoveLinkId(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="m-sms-screen">
      {/* Native Top Bar */}
      <div className="m-sms-topbar">
        <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
          <Button
            variant="ghost"
            size="sm"
            iconOnly
            type="button"
            aria-label={uiText("Back")}
            onClick={onBack}
          >
            <ArrowLeft size={16} className="rtl-flip" />
          </Button>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, lineHeight: 1.15 }}>
              {uiText("To review")}
            </div>
            <div style={{ fontSize: 11, color: "var(--m-muted)" }}>
              {capturedAlertQueueLabel(queueSummary.totalNeedsReview, uiText)}
            </div>
          </div>
        </div>

        <div className="m-seg-pill" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "queue"}
            className={tab === "queue" ? "is-active" : ""}
            onClick={() => setTab("queue")}
          >
            {uiText("New")} ({pending.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "links"}
            className={tab === "links" ? "is-active" : ""}
            onClick={() => setTab("links")}
          >
            {uiText("Bank Links")}
          </button>
        </div>
      </div>

      <div className="m-card" style={{ padding: "var(--sl-space-4)", marginInline: "var(--sl-space-4)", marginBlockEnd: "var(--sl-space-3)" }}>
        <p>{capturedAlertQueueDetail(queueSummary, uiText)}</p>
        {((queueSummary.unparsedCount > 0 && onOpenUnparsedSms) || (queueSummary.foreignCount > 0 && onOpenConfirmAmounts)) && (
          <div className="m-review-shortcuts">
            {queueSummary.unparsedCount > 0 && onOpenUnparsedSms && <Button variant="secondary" size="sm" type="button" onClick={onOpenUnparsedSms}>
              {uiText("Couldn't read")} ({queueSummary.unparsedCount})
            </Button>}
            {queueSummary.foreignCount > 0 && onOpenConfirmAmounts && <Button variant="secondary" size="sm" type="button" onClick={onOpenConfirmAmounts}>
              {uiText("Foreign amounts")} ({queueSummary.foreignCount})
            </Button>}
          </div>
        )}
      </div>
      {tab === "queue" ? (
        current && currentResolved ? (
          <>
            <div className="m-sms-body">
              {/* Progress Bar */}
              <div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    fontSize: 11.5,
                    fontWeight: 700,
                    color: "var(--m-muted)",
                    marginBottom: 6,
                  }}
                >
                  <span>
                    {uiText("Item")} {reviewedInSession + 1} {uiText("of")}{" "}
                    {totalInRun}
                  </span>
                  <span>
                    {current.sms_sender || current.source}
                    {current.card_last4 ? ` · ••${current.card_last4}` : ""}
                  </span>
                </div>
                <div className="m-bar-track" style={{ height: 5 }}>
                  <div
                    className="m-bar-fill"
                    style={{
                      width: `${Math.min(100, progressPct)}%`,
                      background: "var(--m-accent)",
                    }}
                  />
                </div>
              </div>

              {error && (
                <div className="m-alert-box is-error" role="alert">
                  {error}
                </div>
              )}
              {notice && (
                <div className="m-alert-box is-notice" role="status">
                  {notice}
                </div>
              )}

              {/* Clean Scannable Bank SMS Card */}
              <div key={current.id} className="m-card m-sms-card-anim" style={{ padding: 15, display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 800,
                        textTransform: "uppercase",
                        letterSpacing: "0.05em",
                        color:
                          currentResolved.type === "transfer"
                            ? "#2563eb"
                            : "var(--m-accent)",
                      }}
                    >
                      {currentResolved.type === "transfer"
                        ? `${accountsById.get(currentResolved.accountId)?.name || uiText("From")} → ${accountsById.get(currentResolved.toAccountId)?.name || uiText("To")}`
                        : accountsById.get(currentResolved.accountId)?.name ||
                          uiText("Select account")}
                    </div>
                    <div
                      style={{
                        fontSize: 18,
                        fontWeight: 800,
                        marginTop: 2,
                        lineHeight: 1.2,
                        wordBreak: "break-word",
                      }}
                    >
                      {currentResolved.payee || uiText("Unknown Merchant")}
                    </div>
                    <div style={{ fontSize: 11.5, color: "var(--m-muted)", marginTop: 3 }}>
                      {currentResolved.date ? formatShortDate(currentResolved.date) : ""} ·{" "}
                      {currentResolved.type === "transfer"
                        ? uiText("Transfer")
                        : currentResolved.type === "income"
                          ? uiText("Income")
                          : uiText("Expense")}
                    </div>
                  </div>

                  <div style={{ textAlign: "end", flexShrink: 0 }}>
                    <div
                      className="m-num"
                      style={{
                        fontSize: 20,
                        fontWeight: 800,
                        color:
                          currentResolved.type === "transfer"
                            ? "#2563eb"
                            : currentResolved.type === "income"
                              ? "var(--m-accent)"
                              : "var(--m-exp)",
                      }}
                    >
                      {currentResolved.type === "transfer"
                        ? ""
                        : currentResolved.type === "income"
                          ? "+"
                          : "−"}
                      {currentAmountCurrency} {currentResolved.amountText}
                    </div>
                    <Button
                      variant="text"
                      size="sm"
                      type="button"
                      style={{ marginTop: 4, display: "inline-flex", alignItems: "center", gap: 4 }}
                      onClick={() => setShowEditFields((v) => !v)}
                    >
                      <Pencil size={11} />
                      {showEditFields ? uiText("Hide edit") : uiText("Edit details")}
                    </Button>
                  </div>
                </div>

                {/* Quick 1-tap Type Switcher (Expense | Income | Transfer) */}
                <div
                  className="m-seg-pill"
                  role="group"
                  aria-label={uiText("Transaction type")}
                  style={{ width: "100%", display: "grid", gridTemplateColumns: "1fr 1fr 1fr" }}
                >
                  {(["expense", "income", "transfer"] as const).map((k) => (
                    <button
                      key={k}
                      type="button"
                      disabled={k === "transfer" && ledger.accounts.length < 2}
                      className={currentResolved.type === k ? "is-active" : ""}
                      onClick={() => {
                        if (k === "transfer") {
                          const pair = suggestTransferAccountsForAlert(
                            current,
                            ledger,
                            null,
                          );
                          patchEdit(current.id, {
                            type: "transfer",
                            account_id: pair.fromAccountId,
                            to_account_id: pair.toAccountId,
                            category_id: null,
                          });
                        } else {
                          patchEdit(current.id, {
                            type: k,
                            to_account_id: undefined,
                          });
                        }
                      }}
                    >
                      {k === "expense"
                        ? uiText("Expense")
                        : k === "income"
                          ? uiText("Income")
                          : uiText("Transfer")}
                    </button>
                  ))}
                </div>

                {/* Transfer account pair pickers (shown right away when Transfer is selected) */}
                {currentResolved.type === "transfer" && (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: 8,
                      paddingTop: 4,
                    }}
                  >
                    <SelectField
                      label={uiText("From account")}
                      className="m-field"
                      value={currentResolved.accountId}
                      onChange={(e) =>
                        patchEdit(current.id, { account_id: e.target.value })
                      }
                    >
                      <AccountOptions accounts={ledger.accounts} />
                    </SelectField>
                    <SelectField
                      label={uiText("To account")}
                      className="m-field"
                      value={currentResolved.toAccountId}
                      onChange={(e) =>
                        patchEdit(current.id, { to_account_id: e.target.value })
                      }
                    >
                      <AccountOptions accounts={ledger.accounts} />
                    </SelectField>
                  </div>
                )}

                {/* Inline expandable edit fields (hidden by default so screen stays super clean!) */}
                {showEditFields && (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 9,
                      paddingTop: 10,
                      borderTop: "1px solid var(--m-border)",
                    }}
                  >
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                      <TextField
                        label={<>{uiText("Amount")} ({currentAmountCurrency})</>}
                        containerClassName="m-field"
                        tabular
                        style={{ height: 40, fontSize: 13 }}
                        inputMode="decimal"
                        value={currentResolved.amountText}
                        onChange={(e) =>
                          patchEdit(current.id, { amountText: e.target.value })
                        }
                      />
                      <TextField
                        label={uiText("Date")}
                        containerClassName="m-field"
                        type="date"
                        tabular
                        style={{ height: 40, fontSize: 12.5 }}
                        value={currentResolved.date}
                        onChange={(e) =>
                          patchEdit(current.id, { date: e.target.value })
                        }
                      />
                    </div>

                    <TextField
                      label={uiText("Merchant / Payee")}
                      containerClassName="m-field"
                      style={{ height: 40, fontSize: 13 }}
                      value={currentResolved.payee}
                      onChange={(e) =>
                        patchEdit(current.id, { payee: e.target.value })
                      }
                    />

                    {currentResolved.type !== "transfer" && (
                      <SelectField
                        label={uiText("Account")}
                        className="m-field"
                        value={currentResolved.accountId}
                        onChange={(e) =>
                          patchEdit(current.id, { account_id: e.target.value })
                        }
                      >
                        <AccountOptions accounts={ledger.accounts} />
                      </SelectField>
                    )}
                  </div>
                )}

                {/* Expandable masked SMS preview */}
                {current.raw_text && (
                  <button
                    type="button"
                    className="m-sms-raw-box"
                    onClick={() => setShowRaw((v) => !v)}
                  >
                    <span
                      style={
                        showRaw
                          ? { wordBreak: "break-word" }
                          : {
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }
                      }
                    >
                      {showRaw
                        ? current.raw_text
                        : uiText("Tap to inspect masked bank SMS")}
                    </span>
                    <span style={{ fontWeight: 800, color: "var(--m-muted)", flexShrink: 0 }}>
                      {showRaw ? uiText("Hide") : uiText("View")}
                    </span>
                  </button>
                )}
              </div>

              {/* Category: 1-tap suggestions for spending, the full list for income too */}
              {currentResolved.type !== "transfer" && (
                <>
                  {currentResolved.type === "expense" && currentResolved.topPicks.length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                      <div className="m-section-head">
                        <span className="m-section-title">
                          {uiText("Suggested Category (1 Tap)")}
                        </span>
                      </div>
                      {currentResolved.topPicks.slice(0, 3).map((pick) => {
                        const cat = categoriesById.get(pick.category_id);
                        const active = currentResolved.categoryId === pick.category_id;
                        return (
                          <button
                            key={pick.category_id}
                            type="button"
                            className={`m-sms-suggest-btn ${active ? "is-active" : ""}`}
                            onClick={() =>
                              patchEdit(current.id, { category_id: pick.category_id })
                            }
                          >
                            <span style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
                              <span style={{ fontSize: 16 }}>
                                {cat?.emoji || "•"}
                              </span>
                              <span style={{ fontSize: 13.5, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {cat?.name || pick.name}
                              </span>
                            </span>
                            <span style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                              <span
                                className="m-num"
                                style={{
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  color: active ? "var(--m-accent)" : "var(--m-muted)",
                                }}
                              >
                                {Math.round(pick.confidence * 100)}%
                              </span>
                              {active && (
                                <span
                                  style={{
                                    width: 20,
                                    height: 20,
                                    borderRadius: 999,
                                    background: "var(--m-accent)",
                                    color: "var(--m-accent-on)",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                  }}
                                >
                                  <Check size={12} strokeWidth={3} />
                                </span>
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* All Categories Tap Pills */}
                  <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                    <div className="m-section-head">
                      <span className="m-section-title">{uiText("All Categories")}</span>
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
                      <Chip
                        selected={!currentResolved.categoryId}
                        onPress={() => patchEdit(current.id, { category_id: null })}
                      >
                        {uiText(CATEGORY_EMPTY_LABELS.none)}
                      </Chip>
                      {pickerCategories.map((c) => {
                        const active = currentResolved.categoryId === c.id;
                        return (
                          <Chip
                            selected={active}
                            key={c.id}
                            onPress={() =>
                              patchEdit(current.id, { category_id: c.id })
                            }
                          >
                            {c.emoji ? <span>{c.emoji}</span> : null}
                            <span>{c.name}</span>
                          </Chip>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Sticky Bottom Approve / Dismiss Bar */}
            <div className="m-sms-footer">
              <button
                type="button"
                className="m-google-btn"
                style={{
                  borderColor: "transparent",
                  background: "var(--m-exp-soft)",
                  color: "var(--m-exp)",
                }}
                disabled={busy}
                onClick={() => void handleDismiss()}
              >
                {uiText("Dismiss")}
              </button>
              <Button
                variant="primary"
                size="lg"
                fullWidth
                type="button"
                disabled={busy || ledger.accounts.length === 0}
                onClick={() => void handleApprove()}
              >
                <Check size={16} strokeWidth={2.6} />
                <span>{busy ? uiText("Saving…") : uiText("Approve & Add")}</span>
              </Button>
            </div>
          </>
        ) : (
          <div
            className="m-sms-body"
            style={{ justifyContent: "center", alignItems: "center", textAlign: "center" }}
          >
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: 18,
                background: "var(--m-accent-soft)",
                color: "var(--m-accent)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Check size={28} strokeWidth={2.5} />
            </div>
            <div style={{ fontSize: 17, fontWeight: 800 }}>
              {uiText("All caught up!")}
            </div>
            <p style={{ fontSize: 13, color: "var(--m-muted)", maxWidth: 280 }}>
              {uiText(
                "No pending SMS alerts left. New bank SMS alerts will appear here automatically.",
              )}
            </p>
            {notice && <div className="m-alert-box is-notice">{notice}</div>}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center", marginTop: 6 }}>
              <Button
                variant="secondary"
                size="sm"
                type="button"
                onClick={() => setPasteOpen((v) => !v)}
              >
                <ClipboardPaste size={14} /> {uiText("Paste SMS manually")}
              </Button>
              <Button variant="ghost" size="sm" type="button" onClick={() => setTab("links")}>
                <SlidersHorizontal size={14} /> {uiText("Bank Links")}
              </Button>
            </div>

            {pasteOpen && (
              <div className="m-card" style={{ width: "100%", padding: 14, display: "flex", flexDirection: "column", gap: 10, marginTop: 8, textAlign: "start" }}>
                <TextArea
                  rows={3}
                  aria-label={uiText("Paste a UAE bank SMS alert here…")}
                  placeholder={uiText("Paste a UAE bank SMS alert here…")}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                />
                {error && <div className="m-alert-box is-error">{error}</div>}
                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  type="button"
                  disabled={busy || !pasteText.trim()}
                  onClick={() => void handlePasteSubmit()}
                >
                  {uiText("Parse & Add to Queue")}
                </Button>
              </div>
            )}
          </div>
        )
      ) : (
        /* Bank Links & Native Android Permissions Tab */
        <div className="m-sms-body">
          {error && <div className="m-alert-box is-error">{error}</div>}
          {catchUpStatus && <p role="status" className="m-alert-box">{catchUpStatus}</p>}

          <div className="m-card" style={{ padding: 14, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 12,
                  background: perms?.readSms ? "var(--m-accent-soft)" : "var(--m-warn-soft)",
                  color: perms?.readSms ? "var(--m-accent)" : "var(--m-warn)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <ShieldCheck size={18} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 800 }}>
                  {uiText("On-Device SMS Reader")}
                </div>
                <div style={{ fontSize: 11.5, color: perms?.readSms ? "var(--m-accent)" : "var(--m-muted)" }}>
                  {perms?.readSms
                    ? uiText("Active · Permissions granted")
                    : perms?.supportsDirectSms
                      ? uiText("Grant SMS permission to auto-capture")
                      : uiText("Manual / Shortcut capture mode")}
                </div>
              </div>
            </div>
            {perms?.supportsDirectSms && !perms.readSms ? (
              <Button
                variant="primary"
                size="sm"
                type="button"
                disabled={busy}
                onClick={() => setShowSmsDisclosure(true)}
              >
                {uiText("Enable")}
              </Button>
            ) : (
              <span className="m-mini-tag">
                {perms?.readSms ? uiText("Active") : uiText("Ready")}
              </span>
            )}
          </div>

          {showSmsDisclosure && (
            <CaptureDisclosure
              route="sms"
              variant="mobile"
              busy={busy}
              onAccept={() => void handleGrantPerms()}
              onDecline={() => setShowSmsDisclosure(false)}
            />
          )}

          {platformBridge.getPlatform() === "android" && (
            <NotificationCaptureCard
              variant="mobile"
              flavor={perms?.buildFlavor}
              onBankAppsChange={setBankApps}
            />
          )}

          <div className="m-section-head">
            <span className="m-section-title">
              {uiText("Linked Bank Accounts")} ({smsLinks.length})
            </span>
          </div>

          {smsLinks.length === 0 ? (
            <div className="m-empty">
              <div style={{ fontSize: 14, fontWeight: 800, color: "var(--m-text)" }}>
                {uiText("No bank SMS senders linked yet")}
              </div>
              <div style={{ fontSize: 12 }}>
                {uiText("Link ADCB, Liv, ENBD, FAB, or Mashreq to auto-log card payments.")}
              </div>
            </div>
          ) : (
            <div className="m-list-card">
              {smsLinks.map((link) => {
                const acc = accountsById.get(link.account_id);
                return (
                  <section key={link.id} className="m-sms-link-card" aria-label={acc?.name || link.senders.join(", ")}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 800 }}>
                        {link.senders.map((x) => senderDisplayName(x, bankApps)).join(", ")}{" "}
                        {link.card_last4 ? (
                          <span style={{ color: "var(--m-muted)", fontWeight: 600 }}>
                            ••{link.card_last4}
                          </span>
                        ) : null}
                      </div>
                      <div style={{ fontSize: 11.5, color: "var(--m-text-2)", marginTop: 2 }}>
                        {acc?.name || uiText("Account")} ·{" "}
                        {link.auto_add_mode === "always_review"
                          ? uiText("Always review")
                          : `${uiText("Auto")} ≥ ${Math.round((link.confidence_threshold ?? 0.6) * 100)}%`}
                      </div>
                    </div>
                    <span className="m-mini-tag">{uiText(link.enabled ? "Active" : "Paused")}</span>
                    <div className="m-sms-link-actions">
                      <Button
                        variant="secondary"
                        size="sm"
                        type="button"
                        disabled={busy || !(demo || perms?.readSms)}
                        onClick={() => onLinkAction({ kind: "backfill", link })}
                      >
                        <History size={13} /> {uiText("Backfill")}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        type="button"
                        disabled={busy}
                        onClick={() => void updateLink(link)}
                      >
                        {uiText(link.enabled ? "Pause" : "Resume")}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        type="button"
                        disabled={busy}
                        onClick={() => onLinkAction({ kind: "edit", link })}
                      >
                        {uiText("Edit")}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        type="button"
                        disabled={busy}
                        onClick={() => setRemoveLinkId(link.id)}
                      >
                        {uiText("Remove")}
                      </Button>
                    </div>
                    {removeLinkId === link.id && <div className="m-sms-link-confirm" role="group" aria-label={uiText("Confirm removing SMS link")}
                      onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); setRemoveLinkId(null); } }}>
                      <p>{uiText("Stop monitoring this sender for this account? Existing transactions and inbox drafts are kept.")}</p>
                      <Button
                        variant="ghost"
                        size="sm"
                        type="button"
                        autoFocus
                        onClick={() => setRemoveLinkId(null)}
                      >{uiText("Cancel")}</Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        type="button"
                        disabled={busy}
                        onClick={() => void updateLink(link, true)}
                      >{uiText("Remove link")}</Button>
                    </div>}
                  </section>
                );
              })}
            </div>
          )}

          <Button
            variant="primary"
            size="lg"
            fullWidth
            type="button"
            disabled={!ledger.accounts.length}
            onClick={() => onLinkAction({ kind: "add" })}
          >
            <Plus size={16} /> {uiText("Link bank sender")}
          </Button>

          {perms?.readSms && smsLinks.some(link => link.enabled) && <button
            type="button" className="m-google-btn" disabled={busy} onClick={() => void scanMissedSms()}
          >
            <History size={15} /> {uiText("Scan missed SMS")}
          </button>}

          <button
            type="button"
            className="m-google-btn"
            onClick={() => {
              setTab("queue");
              setPasteOpen(true);
            }}
          >
            <ClipboardPaste size={15} /> {uiText("Paste an SMS Alert Manually")}
          </button>
        </div>
      )}
    </div>
  );
}
