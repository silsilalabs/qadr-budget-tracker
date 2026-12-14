import {
  computeImpliedRate,
  DEFAULT_CURRENCY,
  normalizeCurrencyCode,
  parseCurrencyMinor,
} from "./currency.ts";
import {
  accountCurrency,
  isIsoCalendarDate,
  today,
  validateTransaction,
  type Account,
  type FxSource,
  type FxStatus,
  type Ledger,
  type Transaction,
} from "./domain.ts";
import { accountInScope, isHouseholdScope, type LedgerScope } from "./scope.ts";

export type QuickAddKind = "expense" | "income" | "transfer";

export interface QuickAddDraft {
  type: QuickAddKind;
  amount: string;
  currency?: string;
  accountId: string;
  /** Transfers only: the receiving account. */
  toAccountId?: string;
  /** Transfers only: what the receiving account got, in its own currency, when it differs. */
  toAmount?: string;
  categoryId: string;
  payee: string;
  date: string;
}

/** The first account that is not `fromId`, for a transfer's default destination. */
export function pickTransferDestination(
  accounts: readonly Account[],
  fromId: string,
  preferred?: string | null,
): string {
  if (
    preferred &&
    preferred !== fromId &&
    accounts.some((a) => a.id === preferred)
  )
    return preferred;
  return accounts.find((a) => a.id !== fromId)?.id ?? "";
}

export const LAST_ACCOUNT_KEY = "qadr_quick_add_account";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof globalThis !== "undefined" && "localStorage" in globalThis
      ? globalThis.localStorage
      : null;
  } catch {
    return null;
  }
}

export function readRememberedAccount(
  storage: StorageLike | null = defaultStorage(),
): string | null {
  try {
    return storage?.getItem(LAST_ACCOUNT_KEY) ?? null;
  } catch {
    return null;
  }
}

export function saveRememberedAccount(
  accountId: string,
  storage: StorageLike | null = defaultStorage(),
): void {
  if (!accountId) return;
  try {
    storage?.setItem(LAST_ACCOUNT_KEY, accountId);
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

export function pickDefaultAccountId(
  accounts: readonly Account[],
  rememberedId: string | null | undefined,
): string {
  if (rememberedId && accounts.some((a) => a.id === rememberedId)) {
    return rememberedId;
  }
  return accounts[0]?.id ?? "";
}

function extractIsoDate(text: string): string | undefined {
  const isoMatch = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch && isIsoCalendarDate(isoMatch[1])) return isoMatch[1];

  const dmyMatch = text.match(/\b(\d{2})[/-](\d{2})[/-](\d{4})\b/);
  if (dmyMatch) {
    const candidate = `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
    if (isIsoCalendarDate(candidate)) return candidate;
  }
  return undefined;
}

function extractAmountAndCurrency(
  text: string,
): { amount: string; currency?: string } | undefined {
  const isoFirst = text.match(
    /\b(AED|USD|EUR|GBP|SAR|QAR|BHD|OMR|KWD|INR|PKR|JPY|CHF|CAD|AUD|SGD|TRY|EGP|JOD|PHP|THB|MYR|CNY|HKD|NZD|ZAR|SEK|NOK|DKK|PLN|BRL|MXN|KRW)\s*([0-9][0-9,]*(?:\.\d{1,3})?)/i,
  );
  if (isoFirst) {
    return {
      amount: isoFirst[2].replace(/,/g, ""),
      currency: normalizeCurrencyCode(isoFirst[1]),
    };
  }
  const dhsFirst = text.match(
    /(?:Dhs\.?|د\.إ)\s*([0-9][0-9,]*(?:\.\d{1,2})?)/i,
  );
  if (dhsFirst) {
    return {
      amount: dhsFirst[1].replace(/,/g, ""),
      currency: DEFAULT_CURRENCY,
    };
  }

  const currencyAfter = text.match(
    /\b([0-9][0-9,]*(?:\.\d{1,3})?)\s*(AED|USD|EUR|GBP|SAR|QAR|BHD|OMR|KWD|INR|PKR|JPY|Dhs\.?)\b/i,
  );
  if (currencyAfter) {
    const rawCode = currencyAfter[2].toUpperCase();
    return {
      amount: currencyAfter[1].replace(/,/g, ""),
      currency: rawCode.startsWith("DHS") ? DEFAULT_CURRENCY : rawCode,
    };
  }

  // Fallback: standalone decimal number (avoid matching dates or masked card digits).
  const stripped = text
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ")
    .replace(/\b\d{2}[/-]\d{2}[/-]\d{4}\b/g, " ")
    .replace(/[X*]{2,}\d{2,4}/gi, " ");
  const decimalMatch = stripped.match(/\b([0-9][0-9,]*\.\d{1,3})\b/);
  if (decimalMatch) return { amount: decimalMatch[1].replace(/,/g, "") };

  const intMatch = stripped.match(/\b([1-9][0-9,]{0,6})\b/);
  if (intMatch) return { amount: intMatch[1].replace(/,/g, "") };

  return undefined;
}

function extractPayee(text: string, title?: string): string {
  const atMatch = text.match(
    /\b(?:at|to|from|merchant)\s+([A-Za-z0-9&'.\- ]{2,60}?)(?=\s+(?:on|for|via|using|with|AED|USD|EUR|GBP|Dhs|\d{4}-\d{2}-\d{2})\b|[.,;\n\r]|$)/i,
  );
  if (atMatch) {
    return atMatch[1].trim().slice(0, 80);
  }

  const cleanTitle = (title ?? "").trim();
  if (
    cleanTitle &&
    !/^(share|shared|receipt|transaction|qadr)$/i.test(cleanTitle)
  ) {
    return cleanTitle.slice(0, 80);
  }

  // Strip currency/amount/date tokens to leave a readable merchant phrase.
  const cleaned = text
    .replace(
      /(?:AED|USD|EUR|GBP|SAR|Dhs\.?|د\.إ)\s*[0-9][0-9,]*(?:\.\d{1,3})?/gi,
      " ",
    )
    .replace(
      /\b[0-9][0-9,]*(?:\.\d{1,3})?\s*(?:AED|USD|EUR|GBP|SAR|Dhs\.?)\b/gi,
      " ",
    )
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ")
    .replace(/\b\d{2}[/-]\d{2}[/-]\d{4}\b/g, " ")
    .replace(/\b[0-9][0-9,]*(?:\.\d{1,3})?\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.slice(0, 80);
}

/**
 * Best-effort parser for Web Share Target text (e.g. bank SMS or receipt snippet)
 * to prefill the Quick-Add transaction modal.
 */
export function parseSharedTransactionText(
  text: string,
  title?: string,
  defaultDate: string = today(),
): Partial<QuickAddDraft> {
  const rawText = [title, text]
    .filter((s) => s && s.trim())
    .join(" ")
    .trim();
  if (!rawText) return {};

  const isIncome =
    /\b(credited|salary|refund|received|deposit(?:ed)?|cashback)\b/i.test(
      rawText,
    ) && !/\bcredit\s+card\b/i.test(rawText);

  const extracted = extractAmountAndCurrency(rawText);
  const date = extractIsoDate(rawText) ?? defaultDate;
  const payee = extractPayee(text.trim() || rawText, title);

  const result: Partial<QuickAddDraft> = {
    type: isIncome ? "income" : "expense",
    date,
  };
  if (extracted?.amount) result.amount = extracted.amount;
  if (extracted?.currency) result.currency = extracted.currency;
  if (payee) result.payee = payee;
  return result;
}

/**
 * Parses `window.location.search` for `?quickadd=1` deep links and
 * Web Share Target parameters (`?title=...&text=...&url=...`).
 */
export function parseQuickAddUrl(
  search: string,
  defaultDate: string = today(),
): { open: boolean; draft: Partial<QuickAddDraft> } {
  const params = new URLSearchParams(search);
  const quickadd = params.get("quickadd");
  const title = params.get("title") ?? "";
  const text = params.get("text") ?? "";
  const url = params.get("url") ?? "";
  const hasShare = Boolean(title.trim() || text.trim() || url.trim());

  const open = quickadd === "1" || quickadd === "true" || hasShare;
  if (!open) return { open: false, draft: {} };

  const shared = hasShare
    ? parseSharedTransactionText(
        [text, url].filter(Boolean).join(" "),
        title,
        defaultDate,
      )
    : {};

  const draft: Partial<QuickAddDraft> = { ...shared };
  const typeParam = params.get("type");
  if (
    typeParam === "expense" ||
    typeParam === "income" ||
    typeParam === "transfer"
  ) {
    draft.type = typeParam;
  }
  const amountParam = params.get("amount")?.trim();
  if (amountParam && /^\d+(?:\.\d{1,3})?$/.test(amountParam)) {
    draft.amount = amountParam;
  }
  const currencyParam = params.get("currency")?.trim().toUpperCase();
  if (currencyParam && /^[A-Z]{3}$/.test(currencyParam)) {
    draft.currency = currencyParam;
  }
  const payeeParam = params.get("payee")?.trim();
  if (payeeParam) {
    draft.payee = payeeParam.slice(0, 80);
  }
  const dateParam = params.get("date")?.trim();
  if (dateParam && isIsoCalendarDate(dateParam)) {
    draft.date = dateParam;
  }

  return { open: true, draft };
}

/**
 * Validates and builds an integer minor-unit transaction payload from Quick-Add fields.
 */
export function buildQuickAddTransaction(
  draft: QuickAddDraft,
  ledger: Ledger,
): Omit<Transaction, "id"> {
  const amountText = draft.amount.trim();
  if (!amountText) throw new Error("Enter an amount.");
  const acc = ledger.accounts.find((a) => a.id === draft.accountId);
  const accCurr = accountCurrency(acc);
  const amount = parseCurrencyMinor(amountText, accCurr);
  if (amount <= 0) throw new Error("Enter an amount greater than zero.");

  if (draft.type === "transfer") {
    const to = ledger.accounts.find((a) => a.id === draft.toAccountId);
    if (!to || to.id === draft.accountId)
      throw new Error("Choose two different accounts.");
    const toCurr = accountCurrency(to);
    let toAmount: number | undefined;
    let fxRate = 1;
    if (toCurr !== accCurr) {
      const toText = (draft.toAmount ?? "").trim();
      if (!toText) throw new Error(`Enter the amount received in ${toCurr}.`);
      toAmount = parseCurrencyMinor(toText, toCurr);
      if (toAmount <= 0)
        throw new Error("Receiving amount must be greater than zero.");
      fxRate = computeImpliedRate(amount, accCurr, toAmount, toCurr) || 1;
    }
    const transfer: Omit<Transaction, "id"> = {
      type: "transfer",
      amount,
      ...(toAmount !== undefined ? { to_amount: toAmount } : {}),
      original_amount: amount,
      original_currency: accCurr,
      fx_rate: fxRate,
      fx_rate_date: draft.date,
      fx_source: toAmount !== undefined ? "user_confirmed" : "same_currency",
      fx_status: "exact",
      account_id: draft.accountId,
      to_account_id: to.id,
      category_id: null,
      date: draft.date,
      payee: draft.payee.trim().slice(0, 120),
      notes: "",
    };
    validateTransaction(transfer, ledger);
    return transfer;
  }

  const record: Omit<Transaction, "id"> = {
    type: draft.type,
    amount,
    original_amount: amount,
    original_currency: accCurr,
    fx_rate: 1,
    fx_rate_date: draft.date,
    fx_source: "same_currency",
    fx_status: "exact",
    account_id: draft.accountId,
    to_account_id: null,
    category_id: draft.categoryId || null,
    date: draft.date,
    payee: draft.payee.trim().slice(0, 120),
    notes: "",
  };
  validateTransaction(record, ledger);
  return record;
}

/**
 * The account a new entry starts on: the remembered one while it belongs to the
 * current Me / household switch, otherwise that workspace's first account
 * (its joint account first, for a household).
 */
export function workspaceDefaultAccount(
  accounts: readonly Account[],
  scope: LedgerScope,
  userId: string | null | undefined,
  rememberedId: string | null | undefined,
): string | undefined {
  const remembered = rememberedId
    ? accounts.find((a) => a.id === rememberedId)
    : undefined;
  if (remembered && accountInScope(remembered, scope, userId)) return remembered.id;
  if (isHouseholdScope(scope)) {
    const joint = accounts.find(
      (a) => a.household_owned === true && a.household_id === scope,
    );
    if (joint) return joint.id;
  }
  return (
    accounts.find((a) => accountInScope(a, scope, userId))?.id ?? remembered?.id
  );
}

/**
 * Hands what is typed in Quick add to the full transaction editor, for notes,
 * splits and sharing details. Nothing is checked or saved here: an amount
 * that doesn't parse yet is left at zero for the editor to ask about.
 */
export interface QuickAddForeignDraft {
  /** What the account was charged, in its own currency, as Quick add shows it. */
  accountAmount: string;
  rate: number;
  rateDate: string;
  source: FxSource;
  status: FxStatus;
  /** The account amount was typed by hand, so it is the confirmed figure. */
  accountAmountEdited: boolean;
}

function parsePositiveMinor(text: string | undefined, currency: string): number {
  if (!text || !text.trim()) return 0;
  try {
    const parsed = parseCurrencyMinor(text.trim(), currency);
    return parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

/**
 * What Quick add hands to the full editor under "More details": an unsaved
 * transaction (no id) carrying everything typed so far, including a foreign
 * amount with its conversion and a transfer's receiving amount.
 */
export function quickAddDraftForEditor(
  draft: QuickAddDraft & {
    tags?: readonly string[];
    foreign?: QuickAddForeignDraft;
  },
  ledger: Pick<Ledger, "accounts">,
): Transaction {
  const acc = ledger.accounts.find((a) => a.id === draft.accountId);
  const accCurr = accountCurrency(acc);
  const transfer = draft.type === "transfer";
  const base: Transaction = {
    id: "",
    type: draft.type,
    amount: 0,
    account_id: draft.accountId,
    to_account_id: transfer ? draft.toAccountId || null : null,
    category_id: transfer ? null : draft.categoryId || null,
    date: draft.date,
    payee: draft.payee.trim().slice(0, 120),
    notes: "",
    ...(draft.tags && draft.tags.length > 0 ? { tags: [...draft.tags] } : {}),
  };
  const txCurr = normalizeCurrencyCode(draft.currency ?? accCurr);
  if (!transfer && txCurr !== accCurr) {
    const original = parsePositiveMinor(draft.amount, txCurr);
    const accountMinor = parsePositiveMinor(draft.foreign?.accountAmount, accCurr);
    const fx = draft.foreign;
    if (!original) return base;
    if (!fx || !accountMinor) {
      // No conversion yet: the editor looks the rate up itself.
      return {
        ...base,
        original_amount: original,
        original_currency: txCurr,
        fx_status: "estimated",
      };
    }
    const rate = fx.accountAmountEdited
      ? computeImpliedRate(original, txCurr, accountMinor, accCurr)
      : fx.rate;
    return {
      ...base,
      amount: accountMinor,
      original_amount: original,
      original_currency: txCurr,
      fx_rate: rate > 0 ? rate : 1,
      fx_rate_date: fx.rateDate || draft.date,
      fx_source: fx.accountAmountEdited ? "user_confirmed" : fx.source,
      fx_status: fx.accountAmountEdited ? "exact" : fx.status,
    };
  }
  const amount = parsePositiveMinor(draft.amount, accCurr);
  if (transfer && draft.toAccountId) {
    const toAcc = ledger.accounts.find((a) => a.id === draft.toAccountId);
    const toCurr = accountCurrency(toAcc);
    const toAmount = toCurr !== accCurr ? parsePositiveMinor(draft.toAmount, toCurr) : 0;
    if (toAmount) return { ...base, amount, to_amount: toAmount };
  }
  return { ...base, amount };
}
