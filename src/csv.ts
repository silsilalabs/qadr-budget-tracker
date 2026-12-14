import {
  convertMinor,
  DEFAULT_CURRENCY,
  getCurrencyDecimals,
  isSupportedCurrency,
  isThreeLetterCurrencyCode,
  normalizeCurrencyCode,
  parseCurrencyMinor,
  type FxSource,
  type FxStatus,
} from "./currency.ts";
import {
  accountCurrency,
  validateTransaction,
  type Ledger,
  type Transaction,
} from "./domain.ts";
import { fxRateService } from "./fxRates.ts";
export type ImportTransaction = Omit<Transaction, "id">;
export interface CsvOptions {
  transfers?: Record<number, string>;
  date: number;
  payee: number;
  notes: number;
  category: number;
  amount: number;
  debit: number;
  credit: number;
  currency?: number;
  split: boolean;
  flip: boolean;
  decimal: "." | ",";
  dateFormat: "DMY" | "MDY" | "YMD";
  account: string;
}
export type CsvRateLookup = (
  from: string,
  to: string,
  date: string,
) => { rate: number | null; source?: FxSource; rateDate?: string; estimated: boolean };
export function parseCsv(
  text: string,
  delimiter = ",",
  options?: { limit?: number },
): string[][] {
  const limit = options?.limit;
  const rows: string[][] = [];
  let row: string[] = [],
    field = "",
    quoted = false,
    closed = false;
  text = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else field += c;
    } else if (c === delimiter || c === "\n" || c === "\r") {
      row.push(field);
      field = "";
      closed = false;
      if (c !== delimiter) {
        if (row.some((v) => v.trim())) {
          rows.push(row);
          if (limit === undefined && rows.length > 10001)
            throw new Error("Import at most 10,000 rows at a time.");
          if (limit !== undefined && rows.length >= limit) return rows;
        }
        row = [];
        if (c === "\r" && text[i + 1] === "\n") i++;
      }
    } else if (c === '"' && !field && !closed) quoted = true;
    else {
      if (closed || c === '"')
        throw new Error("Invalid CSV quoting. Check the delimiter.");
      field += c;
    }
  }
  if (quoted) throw new Error("CSV contains an unclosed quoted field.");
  row.push(field);
  if (row.some((v) => v.trim())) {
    rows.push(row);
    if (limit === undefined && rows.length > 10001)
      throw new Error("Import at most 10,000 rows at a time.");
  }
  return rows;
}
export function csvDate(
  value: string,
  format: CsvOptions["dateFormat"],
): string {
  const parts = value.trim().split(/[\/\-.]/);
  if (parts.length !== 3 || parts.some((p) => !/^\d+$/.test(p)))
    throw new Error("Date must contain day, month and four-digit year.");
  const [y, m, d] =
    format === "YMD"
      ? parts
      : format === "DMY"
        ? [parts[2], parts[1], parts[0]]
        : [parts[2], parts[0], parts[1]];
  const result = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  if (
    y.length !== 4 ||
    Number(y) < 1000 ||
    !Number.isFinite(Date.parse(result)) ||
    new Date(result).toISOString().slice(0, 10) !== result
  )
    throw new Error("Invalid calendar date.");
  return result;
}
export function csvAmount(
  value: string,
  decimal: "." | ",",
  currency: string = DEFAULT_CURRENCY,
): number {
  let s = value.trim().replace(/\s/g, "");
  const parentheses = /^\(.*\)$/.test(s);
  if (parentheses) s = "-" + s.slice(1, -1);
  const decimals = getCurrencyDecimals(currency);
  const pattern =
    decimals === 0
      ? decimal === "."
        ? /^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.0+)?$/
        : /^-?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,0+)?$/
      : decimal === "."
        ? new RegExp(`^-?(?:\\d+|\\d{1,3}(?:,\\d{3})+)(?:\\.\\d{1,${decimals}})?$`)
        : new RegExp(`^-?(?:\\d+|\\d{1,3}(?:\\.\\d{3})+)(?:,\\d{1,${decimals}})?$`);
  if (!pattern.test(s)) throw new Error("Invalid amount or decimal separator.");
  let normalized =
    decimal === "."
      ? s.replace(/,/g, "")
      : s.replace(/\./g, "").replace(",", ".");
  if (decimals === 0) {
    normalized = normalized.replace(/\.0+$/, "");
  }
  return parseCurrencyMinor(normalized, currency, { allowUnknownCode: true });
}
export function transactionKey(t: ImportTransaction): string {
  return JSON.stringify([
    t.account_id,
    t.date,
    t.type,
    t.to_account_id,
    t.amount,
    t.payee.trim().toLowerCase().replace(/\s+/g, " "),
  ]);
}
/**
 * Why an imported row may already be in the ledger:
 * - "file": the same row appears earlier in this file (often two real,
 *   identical purchases on one day).
 * - "account": a matching transaction is already in this account.
 * - "transfer": the money movement is already recorded as a transfer, usually
 *   from the other account's statement.
 */
export type DuplicateKind = "file" | "account" | "transfer";
export const DUPLICATE_KINDS: readonly DuplicateKind[] = [
  "file",
  "account",
  "transfer",
];

/**
 * Flags rows that repeat what is already in the ledger or earlier in the file.
 * Ledger copies are matched one for one, so two identical purchases imported
 * again are both flagged, while a second identical row in a fresh file is only
 * a "file" repeat.
 */
export function duplicateTracker(existing: readonly ImportTransaction[]) {
  const remaining = new Map<string, number>();
  for (const t of existing) {
    const key = transactionKey(t);
    remaining.set(key, (remaining.get(key) ?? 0) + 1);
  }
  const inFile = new Set<string>();
  return (t: ImportTransaction): DuplicateKind | null => {
    const key = transactionKey(t);
    const left = remaining.get(key) ?? 0;
    const seenInFile = inFile.has(key);
    inFile.add(key);
    if (left > 0) {
      remaining.set(key, left - 1);
      return t.type === "transfer" ? "transfer" : "account";
    }
    return seenInFile ? "file" : null;
  };
}
function defaultCsvRateLookup(
  from: string,
  to: string,
  date: string,
): { rate: number | null; source?: FxSource; rateDate?: string; estimated: boolean } {
  const res = fxRateService.getCachedRateSync(from, to, date);
  return {
    rate: res.rate,
    source: res.source ?? undefined,
    rateDate: res.rateDate,
    estimated: res.status === "estimated",
  };
}
export function previewCsv(
  rows: string[][],
  options: CsvOptions,
  ledger: Ledger,
  rateLookup: CsvRateLookup = defaultCsvRateLookup,
) {
  const duplicateOf = duplicateTracker(ledger.transactions);
  const targetAccount = ledger.accounts.find((a) => a.id === options.account);
  const targetCurrency = accountCurrency(targetAccount);
  const currencyCol = options.currency ?? -1;

  return rows.map((row, index) => {
    try {
      const get = (i: number) => (i < 0 ? "" : (row[i] ?? "").trim());
      if (
        options.date < 0 ||
        (options.split
          ? options.debit < 0 ||
            options.credit < 0 ||
            options.debit === options.credit
          : options.amount < 0)
      )
        throw new Error("Map the date and amount columns.");

      const rawCurrency = get(currencyCol);
      let rowCurrency = targetCurrency;
      if (rawCurrency) {
        const norm = normalizeCurrencyCode(rawCurrency);
        if (!isThreeLetterCurrencyCode(norm)) {
          throw new Error(`Invalid currency code "${rawCurrency}".`);
        }
        rowCurrency = norm;
      }

      let signed: number;
      if (options.split) {
        const debit = get(options.debit)
          ? csvAmount(get(options.debit), options.decimal, rowCurrency)
          : 0;
        const credit = get(options.credit)
          ? csvAmount(get(options.credit), options.decimal, rowCurrency)
          : 0;
        if (debit < 0 || credit < 0 || (debit && credit))
          throw new Error("Use a positive debit or credit, not both.");
        signed = credit - debit;
      } else signed = csvAmount(get(options.amount), options.decimal, rowCurrency);
      if (options.flip) signed *= -1;
      const categoryName = get(options.category);
      const category = ledger.categories.find(
        (c) => c.name.toLowerCase() === categoryName.toLowerCase(),
      );
      const otherAccount = options.transfers?.[index];
      if (!otherAccount && categoryName && !category)
        throw new Error(
          `Unknown category: ${categoryName}. Create it first or leave Category unmapped.`,
        );

      const date = csvDate(get(options.date), options.dateFormat);
      const originalMinor = Math.abs(signed);
      const txAccountId = otherAccount && signed > 0 ? otherAccount : options.account;
      const txAccountCurrency = accountCurrency(
        ledger.accounts.find((a) => a.id === txAccountId),
      );

      let accountMinor = originalMinor;
      let fxRate = 1;
      let fxRateDate = date;
      let fxSource: FxSource = "same_currency";
      let fxStatus: FxStatus = "exact";

      if (rowCurrency !== txAccountCurrency) {
        const lookup = rateLookup(rowCurrency, txAccountCurrency, date);
        if (lookup.rate !== null && lookup.rate > 0) {
          accountMinor = convertMinor(
            originalMinor,
            rowCurrency,
            txAccountCurrency,
            lookup.rate,
          );
          fxRate = lookup.rate;
          fxRateDate = lookup.rateDate ?? date;
          fxSource = lookup.source ?? "api_estimate";
          fxStatus = lookup.estimated ? "estimated" : "exact";
        } else {
          accountMinor = 0;
          fxRate = 1;
          fxRateDate = date;
          fxSource = "manual_rate";
          fxStatus = "estimated";
        }
        if (!isSupportedCurrency(rowCurrency)) {
          fxStatus = "estimated";
        }
      }

      const transaction: ImportTransaction = {
        date,
        account_id: txAccountId,
        to_account_id: otherAccount
          ? signed > 0
            ? options.account
            : otherAccount
          : null,
        category_id: otherAccount ? null : (category?.id ?? null),
        type: otherAccount ? "transfer" : signed < 0 ? "expense" : "income",
        amount: accountMinor,
        original_amount: originalMinor,
        original_currency: rowCurrency,
        fx_rate: fxRate,
        fx_rate_date: fxRateDate,
        fx_source: fxSource,
        fx_status: fxStatus,
        payee: get(options.payee),
        notes: get(options.notes),
      };
      validateTransaction(transaction, ledger);
      const duplicateKind = duplicateOf(transaction);
      return {
        index,
        transaction,
        duplicate: duplicateKind !== null,
        duplicateKind,
        error: "",
      };
    } catch (e) {
      return {
        index,
        transaction: null,
        duplicate: false,
        duplicateKind: null as DuplicateKind | null,
        error: e instanceof Error ? e.message : "Invalid row",
      };
    }
  });
}

type MappedColumn =
  | "date"
  | "payee"
  | "notes"
  | "category"
  | "amount"
  | "debit"
  | "credit"
  | "currency";

/** Header names each field answers to, most specific first (already normalised). */
const COLUMN_NAMES: Record<MappedColumn, string[]> = {
  date: [
    "date",
    "transaction date",
    "posting date",
    "posted date",
    "post date",
    "booking date",
    "value date",
    "trans date",
    "txn date",
    "تاريخ",
    "التاريخ",
  ],
  payee: [
    "payee",
    "merchant",
    "description",
    "transaction description",
    "details",
    "transaction details",
    "narrative",
    "narration",
    "name",
    "beneficiary",
    "counterparty",
    "الوصف",
    "التفاصيل",
  ],
  notes: ["notes", "note", "memo", "remarks", "comment", "comments", "reference", "ملاحظات"],
  category: ["category", "category name", "الفئة"],
  amount: [
    "amount",
    "transaction amount",
    "amount aed",
    "value",
    "net amount",
    "المبلغ",
  ],
  debit: [
    "debit",
    "debits",
    "debit amount",
    "withdrawal",
    "withdrawals",
    "money out",
    "paid out",
    "outflow",
    "dr",
    "مدين",
  ],
  credit: [
    "credit",
    "credits",
    "credit amount",
    "deposit",
    "deposits",
    "money in",
    "paid in",
    "inflow",
    "cr",
    "دائن",
  ],
  currency: ["currency", "ccy", "currency code", "العملة"],
};

const normaliseHeader = (h: string) =>
  h
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * Picks the columns whose header names match a field (for example "Date",
 * "Payee", "Amount", or "Debit" and "Credit"). Exact names win over names that
 * only start with one ("Amount (AED)"). Each column is used once. Returns only
 * the fields it found, plus `split` when there are separate debit and credit
 * columns and no amount column.
 */
export function guessCsvColumns(
  headers: readonly string[],
): Partial<Pick<CsvOptions, MappedColumn | "split">> {
  const names = headers.map(normaliseHeader);
  const used = new Set<number>();
  const found: Partial<Record<MappedColumn, number>> = {};
  const fields = Object.keys(COLUMN_NAMES) as MappedColumn[];
  // A header that is exactly some field's name ("Value Date") is never a
  // prefix match for another field ("Value" for amount).
  const known = new Set(
    names.flatMap((n, idx) =>
      fields.some((f) => COLUMN_NAMES[f].includes(n)) ? [idx] : [],
    ),
  );
  let amountExact = false;
  for (const exact of [true, false]) {
    for (const field of fields) {
      if (found[field] !== undefined) continue;
      for (const candidate of COLUMN_NAMES[field]) {
        const i = names.findIndex(
          (n, idx) =>
            !used.has(idx) &&
            !!n &&
            (exact
              ? n === candidate
              : !known.has(idx) && candidate.length > 2 && n.startsWith(candidate + " ")),
        );
        if (i >= 0) {
          found[field] = i;
          if (field === "amount") amountExact = exact;
          used.add(i);
          break;
        }
      }
    }
  }
  // A debit and credit pair wins over an amount column found only by prefix.
  if (found.debit !== undefined && found.credit !== undefined && !amountExact) {
    delete found.amount;
  }
  const out: Partial<Pick<CsvOptions, MappedColumn | "split">> = { ...found };
  if (found.amount === undefined && found.debit !== undefined && found.credit !== undefined) {
    out.split = true;
  } else {
    delete out.debit;
    delete out.credit;
  }
  return out;
}
