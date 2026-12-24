/* Pure triage grouping, staging draft builder, and live re-scoring helpers
   for the resumable Phone -> Desktop SMS Import Inbox (Stage 1). */
import { mainCurrency } from "./currency.ts";
import { applyRules } from "./rules.ts";
import { ruleLimitConverterFrom } from "./multiCurrency.ts";
import {
  alertDisplayAmount,
  alertToImportTransaction,
  isLikelyTransferAlert,
  isLikelyTransferText,
  matchAccountHint,
  pendingCapturedAlerts,
} from "./captureAlerts.ts";
import type { ImportTransaction } from "./csv.ts";
import {
  accountCurrency,
  type CapturedAlert,
  type Kind,
  type Ledger,
  type Transaction,
} from "./domain.ts";
import { merchantKey, type UserSuggestion } from "./ledger/learning.ts";
import {
  buildCapturedAlertDraft,
  type SmsDecision,
} from "./mobile/smsPipeline.ts";

export interface CapturedAlertQueueSummary {
  pendingCount: number;
  /** Subset of pending alerts, never added to totalNeedsReview a second time. */
  lowConfidenceCount: number;
  /** Bank messages that could not be read, counted per message (not per format). */
  unparsedCount: number;
  /** Foreign-currency transactions still using an estimated amount. */
  foreignCount: number;
  /** The one "To review" number: pending imports + unread messages + foreign amounts. */
  totalNeedsReview: number;
  bySource: Record<CapturedAlert["source"], number>;
  /** Distinct non-empty batch IDs among pending alerts only. */
  batchCount: number;
  label: string;
}

export type QueueText = (english: string) => string;

/** The short label every review entry point shows, e.g. "10 to review". */
export function capturedAlertQueueLabel(count: number, text: QueueText = (s) => s): string {
  return text("{count} to review").replace("{count}", String(count));
}

const wholeCount = (value: number) =>
  Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;

/**
 * Everything waiting for the person in one summary, so the sidebar, Home,
 * the Android More tab and the review page all show the same number.
 * Unparsed messages are a separate local queue; unknown confidence needs review.
 */
export function summarizeCapturedAlertQueue(
  alerts: readonly CapturedAlert[] | undefined,
  unparsedCount = 0,
  foreignCount = 0,
): CapturedAlertQueueSummary {
  const pending = (alerts ?? []).filter((alert) => alert.status === "pending");
  const bySource = { email: 0, shortcut: 0, sms_native: 0 };
  const batches = new Set<string>();
  let lowConfidenceCount = 0;
  for (const alert of pending) {
    bySource[alert.source]++;
    if (alert.confidence == null || !Number.isFinite(alert.confidence) || alert.confidence < 0.85) lowConfidenceCount++;
    if (alert.batch_id?.trim()) batches.add(alert.batch_id.trim());
  }
  const unparsed = wholeCount(unparsedCount);
  const foreign = wholeCount(foreignCount);
  const totalNeedsReview = pending.length + unparsed + foreign;
  return {
    pendingCount: pending.length, lowConfidenceCount, unparsedCount: unparsed,
    foreignCount: foreign, totalNeedsReview, bySource, batchCount: batches.size,
    label: capturedAlertQueueLabel(totalNeedsReview),
  };
}

/** What makes up the number, in plain words, leaving out the parts that are zero. */
export function capturedAlertQueueDetail(queue: CapturedAlertQueueSummary, text: QueueText = (s) => s): string {
  const parts: string[] = [];
  const add = (count: number, one: string, many: string) => {
    if (count > 0) parts.push(text(count === 1 ? one : many).replace("{count}", String(count)));
  };
  add(queue.pendingCount, "1 new from bank messages", "{count} new from bank messages");
  add(queue.unparsedCount, "1 message we couldn't read", "{count} messages we couldn't read");
  add(queue.foreignCount, "1 foreign amount to confirm", "{count} foreign amounts to confirm");
  return parts.length ? parts.join(" · ") : text("Nothing waiting");
}

export function capturedAlertQueueSources(queue: CapturedAlertQueueSummary, text: QueueText = (s) => s): string {
  const labels = { email: "Email", shortcut: "Shortcut", sms_native: "SMS" };
  return (Object.keys(labels) as CapturedAlert["source"][])
    .filter((source) => queue.bySource[source] > 0)
    .map((source) => `${text(labels[source])}: ${queue.bySource[source]}`).join(" · ");
}

export type TriageSuggestFn = (
  merchant: string | null,
  amountAed: number,
) => UserSuggestion;

export interface StagedMerchantGroup {
  key: string;
  label: string;
  count: number;
  type: "expense" | "income" | "mixed";
  likelyTransfer: boolean;
  totalMinor: number;
  primaryCurrency: string;
  currencies: string[];
  oldestDate: string;
  newestDate: string;
  accountIds: string[];
  suggestedCategoryId: string | null;
  confidence: number;
  decidedBy: string;
  alerts: CapturedAlert[];
}

export interface UncategorisedMerchantGroup {
  key: string;
  label: string;
  count: number;
  type: "expense" | "income" | "mixed";
  likelyTransfer: boolean;
  totalMinor: number;
  primaryCurrency: string;
  oldestDate: string;
  newestDate: string;
  accountIds: string[];
  suggestedCategoryId: string | null;
  confidence: number;
  decidedBy: string;
  transactions: Transaction[];
}

/** Deterministic merchant grouping key for triage cards. */
export function triageMerchantKey(
  payee: string | null | undefined,
  fallback = "unnamed",
): string {
  const k = merchantKey(payee ?? "");
  if (k) return k;
  const cleaned = String(payee ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  return cleaned || fallback;
}

/**
 * Convert parsed backfill SMS decisions (`auto_add` + `needs_review`) into
 * privacy-safe `CapturedAlert` drafts (`raw_text: ""`) ready for bulk staging
 * in Supabase (`qadr_captured_alerts`).
 */
export function buildAlertDraftsFromDecisions(
  decisions: ReadonlyArray<SmsDecision>,
  batchId: string,
): Omit<CapturedAlert, "id">[] {
  const seenHashes = new Set<string>();
  const drafts: Omit<CapturedAlert, "id">[] = [];
  for (const d of decisions) {
    if (d.action !== "auto_add" && d.action !== "needs_review") continue;
    if (!d.transaction) continue;
    if (d.smsHash && seenHashes.has(d.smsHash)) continue;
    if (d.smsHash) seenHashes.add(d.smsHash);

    const base = buildCapturedAlertDraft(d);
    const mKey = triageMerchantKey(
      d.merchantClean || d.transaction.payee,
      d.sender ? `sender:${d.sender.toLowerCase()}` : "unnamed",
    );
    drafts.push({
      ...base,
      raw_text: "", // Strict privacy guarantee: SMS body never leaves the device
      sms_hash: d.smsHash || undefined,
      batch_id: batchId,
      merchant_key: mKey,
      txn_type: d.parsedV1?.txn_type ?? undefined,
    });
  }
  return drafts;
}

/**
 * Group pending staged `CapturedAlert` rows by canonical merchant key and live
 * re-score category suggestions against the latest personal learning model.
 * Sorted by transaction count descending so the top ~30 merchants sit at the top.
 */
export function groupStagedAlertsByMerchant(
  allAlerts: ReadonlyArray<CapturedAlert> | undefined,
  ledger: Ledger,
  suggest?: TriageSuggestFn,
): StagedMerchantGroup[] {
  const pending = pendingCapturedAlerts(allAlerts);
  if (!pending.length) return [];

  const categoryIds = new Set(ledger.categories.map((c) => c.id));
  const accountById = new Map(ledger.accounts.map((a) => [a.id, a]));
  const buckets = new Map<string, CapturedAlert[]>();

  for (const alert of pending) {
    const key =
      alert.merchant_key?.trim() ||
      triageMerchantKey(
        alert.parsed_payee || alert.subject,
        alert.sms_sender ? `sender:${alert.sms_sender.toLowerCase()}` : "unnamed",
      );
    const list = buckets.get(key);
    if (list) list.push(alert);
    else buckets.set(key, [alert]);
  }

  const groups: StagedMerchantGroup[] = [];
  for (const [key, alerts] of buckets.entries()) {
    alerts.sort((a, b) =>
      String(b.parsed_date || "").localeCompare(String(a.parsed_date || "")),
    );
    const label =
      alerts.find((a) => a.parsed_payee?.trim())?.parsed_payee.trim() ||
      alerts[0]?.subject?.trim() ||
      key;

    let hasExp = false;
    let hasInc = false;
    let totalMinor = 0;
    const currencies = new Set<string>();
    const accountIds = new Set<string>();
    let oldestDate = "";
    let newestDate = "";

    for (const a of alerts) {
      if (a.parsed_type === "income") hasInc = true;
      else hasExp = true;

      const resolvedAccId =
        (a.account_id && accountById.has(a.account_id) ? a.account_id : null) ??
        matchAccountHint(a.account_hint, ledger.accounts);
      if (resolvedAccId) accountIds.add(resolvedAccId);

      const acc = resolvedAccId ? accountById.get(resolvedAccId) : undefined;
      // Read the amount in the account's own currency, with its real decimals.
      const shown = alertDisplayAmount(
        a,
        acc ? accountCurrency(acc) : (a.parsed_currency ?? "AED"),
      );
      totalMinor += Math.abs(shown.amount);
      currencies.add(shown.currency);

      const d = a.parsed_date || "";
      if (d) {
        if (!oldestDate || d < oldestDate) oldestDate = d;
        if (!newestDate || d > newestDate) newestDate = d;
      }
    }

    const type: StagedMerchantGroup["type"] =
      hasExp && hasInc ? "mixed" : hasInc ? "income" : "expense";

    // Prefer live personal-model re-scoring (improves as user approves groups),
    // falling back to stored suggestion on the alert.
    let suggestedCategoryId: string | null = null;
    let confidence = 0;
    let decidedBy = "none";

    if (type !== "income") {
      const avgMinor = Math.round(totalMinor / alerts.length);
      // Your own rules come first, also when they send the payee to a household category. Each alert is
      // checked with its own amount (rules can have limits); the group takes the rule's category only when
      // every alert in it gets the same one.
      const rules = ledger.rules ?? [];
      const ruledIds = rules.length
        ? alerts.map((a) => {
            const accId =
              (a.account_id && accountById.has(a.account_id) ? a.account_id : null) ??
              matchAccountHint(a.account_hint, ledger.accounts);
            const acc = accId ? accountById.get(accId) : undefined;
            const shown = alertDisplayAmount(
              a,
              acc ? accountCurrency(acc) : (a.parsed_currency ?? "AED"),
            );
            return applyRules(
              rules,
              {
                type: "expense",
                payee: a.parsed_payee || label,
                notes: a.parsed_notes || "",
                amount: Math.abs(shown.amount),
                category_id: null,
              },
              {
                overwriteCategory: true,
                toLimitCurrency: ruleLimitConverterFrom(
                  ledger,
                  shown.currency,
                  a.parsed_date || undefined,
                ),
              },
            ).category_id;
          })
        : [];
      const ruledId =
        ruledIds.length && ruledIds.every((id) => id && id === ruledIds[0])
          ? ruledIds[0]
          : null;
      if (ruledId && categoryIds.has(ruledId)) {
        suggestedCategoryId = ruledId;
        confidence = 1;
        decidedBy = "user rule";
      } else if (suggest) {
        const live = suggest(label, avgMinor / 100);
        if (live.category_id && categoryIds.has(live.category_id)) {
          suggestedCategoryId = live.category_id;
          confidence = live.confidence;
          decidedBy = live.decidedBy;
        }
      }
      // Fall back to highest-confidence stored suggestion on the alerts if stronger
      const storedBest = alerts
        .filter(
          (a) =>
            a.suggested_category_id && categoryIds.has(a.suggested_category_id),
        )
        .sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0))[0];
      if (
        storedBest &&
        decidedBy !== "user rule" &&
        (!suggestedCategoryId || (storedBest.confidence ?? 0) > confidence)
      ) {
        suggestedCategoryId = storedBest.suggested_category_id ?? null;
        confidence = storedBest.confidence ?? 0;
        decidedBy = "staged";
      }
    } else {
      confidence = 0.95;
      decidedBy = "income";
    }

    const likelyTransfer = alerts.some((a) => isLikelyTransferAlert(a));
    const currList = [...currencies];
    groups.push({
      key,
      label,
      count: alerts.length,
      type,
      likelyTransfer,
      totalMinor,
      primaryCurrency: currList[0] ?? mainCurrency(),
      currencies: currList,
      oldestDate,
      newestDate,
      accountIds: [...accountIds],
      suggestedCategoryId,
      confidence: likelyTransfer ? Math.min(confidence, 0.7) : confidence,
      decidedBy,
      alerts,
    });
  }

  groups.sort((a, b) => b.count - a.count || b.totalMinor - a.totalMinor);
  return groups;
}

/**
 * Group existing ledger transactions that have no category (`!tx.category_id`,
 * excluding transfers) by merchant so users who chose "Import all as Uncategorised"
 * can batch-categorise them on desktop anytime.
 */
export function groupUncategorisedTransactionsByMerchant(
  transactions: ReadonlyArray<Transaction>,
  ledger: Ledger,
  suggest?: TriageSuggestFn,
): UncategorisedMerchantGroup[] {
  const uncat = transactions.filter(
    (t) => t.type !== "transfer" && (!t.category_id || !t.category_id.trim()),
  );
  if (!uncat.length) return [];

  const categoryIds = new Set(ledger.categories.map((c) => c.id));
  const accountById = new Map(ledger.accounts.map((a) => [a.id, a]));
  const buckets = new Map<string, Transaction[]>();

  for (const tx of uncat) {
    const key = triageMerchantKey(tx.payee || tx.notes, "unnamed");
    const list = buckets.get(key);
    if (list) list.push(tx);
    else buckets.set(key, [tx]);
  }

  const groups: UncategorisedMerchantGroup[] = [];
  for (const [key, txs] of buckets.entries()) {
    txs.sort((a, b) => b.date.localeCompare(a.date));
    const label =
      txs.find((t) => t.payee?.trim())?.payee.trim() ||
      txs[0]?.notes?.trim() ||
      "Unnamed transaction";

    let hasExp = false;
    let hasInc = false;
    let totalMinor = 0;
    const accountIds = new Set<string>();
    const currencies = new Set<string>();
    let oldestDate = "";
    let newestDate = "";

    for (const t of txs) {
      if (t.type === "income") hasInc = true;
      else hasExp = true;
      totalMinor += Math.abs(t.amount);
      if (t.account_id) accountIds.add(t.account_id);
      const acc = accountById.get(t.account_id);
      currencies.add(acc ? accountCurrency(acc) : "AED");
      if (t.date) {
        if (!oldestDate || t.date < oldestDate) oldestDate = t.date;
        if (!newestDate || t.date > newestDate) newestDate = t.date;
      }
    }

    const type: UncategorisedMerchantGroup["type"] =
      hasExp && hasInc ? "mixed" : hasInc ? "income" : "expense";

    let suggestedCategoryId: string | null = null;
    let confidence = 0;
    let decidedBy = "none";
    if (type !== "income" && suggest) {
      const avgMinor = Math.round(totalMinor / txs.length);
      const live = suggest(label, avgMinor / 100);
      if (live.category_id && categoryIds.has(live.category_id)) {
        suggestedCategoryId = live.category_id;
        confidence = live.confidence;
        decidedBy = live.decidedBy;
      }
    }

    const likelyTransfer = txs.some((t) =>
      isLikelyTransferText(`${t.payee || ""} ${t.notes || ""}`),
    );

    groups.push({
      key,
      label,
      count: txs.length,
      type,
      likelyTransfer,
      totalMinor,
      primaryCurrency: [...currencies][0] ?? mainCurrency(),
      oldestDate,
      newestDate,
      accountIds: [...accountIds],
      suggestedCategoryId,
      confidence,
      decidedBy,
      transactions: txs,
    });
  }

  groups.sort((a, b) => b.count - a.count || b.totalMinor - a.totalMinor);
  return groups;
}

/** Return staged merchant groups that qualify for one-click bulk approval. */
export function findHighConfidenceStagedGroups(
  groups: ReadonlyArray<StagedMerchantGroup>,
  threshold = 0.85,
): StagedMerchantGroup[] {
  return groups.filter(
    (g) =>
      !g.likelyTransfer &&
      (g.type === "income" ||
        (Boolean(g.suggestedCategoryId) && g.confidence >= threshold)),
  );
}

/** Convert all alerts in a staged group into ready-to-import transactions. */
export function buildImportTransactionsForStagedGroup(
  group: StagedMerchantGroup,
  ledger: Ledger,
  options: {
    categoryId: string | null;
    accountId?: string;
    typeOverride?: Kind;
    fromAccountId?: string;
    toAccountId?: string | null;
    payeeOverride?: string;
  },
  suggest?: TriageSuggestFn,
): ImportTransaction[] {
  return group.alerts.map((alert) => {
    const effectiveType: Kind =
      options.typeOverride ??
      (alert.parsed_type === "income" ? "income" : "expense");
    if (effectiveType === "transfer") {
      return alertToImportTransaction(
        alert,
        ledger,
        {
          type: "transfer",
          account_id: options.fromAccountId || options.accountId,
          to_account_id: options.toAccountId,
          category_id: null,
          payee: options.payeeOverride ?? (alert.parsed_payee || group.label),
        },
        suggest,
      );
    }
    const resolvedAccountId =
      options.accountId ||
      alert.account_id ||
      matchAccountHint(alert.account_hint, ledger.accounts) ||
      ledger.accounts[0]?.id ||
      "";
    return alertToImportTransaction(
      alert,
      ledger,
      {
        type: effectiveType,
        account_id: resolvedAccountId,
        category_id: options.categoryId,
        payee: options.payeeOverride ?? (alert.parsed_payee || group.label),
      },
      suggest,
    );
  });
}
