import { convertMinor, normalizeCurrencyCode, type FxSource } from "./currency.ts";
import { accountCurrency, type Ledger, type Transaction } from "./domain.ts";
import {
  buildConfirmedForeignPatch,
  convertAmountToReporting,
  defaultRateLookup,
  type RateLookupFn,
} from "./multiCurrency.ts";

/**
 * - `unavailable`: no account amount yet (pending rate) or no rate to the reporting currency.
 * - `awaiting`: account amount came from an estimated rate and waits for confirmation.
 * - `estimated`: the transaction is exact, but its reporting-currency value uses an estimated rate.
 * - `ok`: exact all the way to the reporting currency.
 */
export type FxQuality = "unavailable" | "awaiting" | "estimated" | "ok";

/** User-confirmed values are labelled apart from provider or parsed estimates. */
export type FxProvenance = "user_confirmed" | "provider_estimate" | "bank" | "manual";

export interface FxWorkbenchRow {
  tx: Transaction;
  accountCurrency: string;
  originalCurrency: string;
  originalAmount: number;
  quality: FxQuality;
  provenance: FxProvenance;
  /** Value in the reporting currency, or null when no rate is available. */
  reportingAmount: number | null;
  /** True when the account amount itself can be corrected (original currency differs). */
  correctable: boolean;
}

export interface FxWorkbenchFilters {
  status: "review" | "all";
  currency: string;
  source: FxSource | "";
  from: string;
  to: string;
}

export const DEFAULT_FX_FILTERS: FxWorkbenchFilters = {
  status: "review",
  currency: "",
  source: "",
  from: "",
  to: "",
};

export function fxProvenance(source: FxSource | undefined): FxProvenance {
  if (source === "user_confirmed" || source === "statement_match") return "user_confirmed";
  if (source === "bank_sms") return "bank";
  if (source === "manual_rate" || source === "same_currency") return "manual";
  return "provider_estimate";
}

/** Foreign or non-reporting-currency transactions with their FX quality, newest first. */
export function fxWorkbenchRows(
  ledger: Pick<Ledger, "accounts" | "transactions">,
  reportingCurrency: string,
  rateLookup: RateLookupFn = defaultRateLookup,
): FxWorkbenchRow[] {
  const accCurr = new Map(ledger.accounts.map((a) => [a.id, accountCurrency(a)]));
  const target = normalizeCurrencyCode(reportingCurrency);
  const rows: FxWorkbenchRow[] = [];
  for (const tx of ledger.transactions) {
    const acc = accCurr.get(tx.account_id) ?? target;
    const orig = normalizeCurrencyCode(tx.original_currency ?? acc);
    const foreign = orig !== acc;
    if (!foreign && acc === target && tx.fx_status !== "estimated") continue;
    const conv = convertAmountToReporting(tx.amount, acc, target, tx.date, rateLookup);
    let quality: FxQuality;
    if (tx.fx_status === "estimated") quality = tx.amount > 0 ? "awaiting" : "unavailable";
    else if (conv.unavailable) quality = "unavailable";
    else if (conv.estimated) quality = "estimated";
    else quality = "ok";
    rows.push({
      tx,
      accountCurrency: acc,
      originalCurrency: orig,
      originalAmount: tx.original_amount ?? tx.amount,
      quality,
      provenance: fxProvenance(tx.fx_source),
      reportingAmount: conv.unavailable || tx.amount <= 0 ? null : conv.amount,
      correctable: foreign,
    });
  }
  return rows.sort(
    (a, b) => b.tx.date.localeCompare(a.tx.date) || b.tx.id.localeCompare(a.tx.id),
  );
}

export function filterFxRows(
  rows: readonly FxWorkbenchRow[],
  f: FxWorkbenchFilters,
): FxWorkbenchRow[] {
  return rows.filter(
    (r) =>
      // "To confirm" lists the amounts the person can confirm, the same ones the review count includes.
      (f.status === "all" || r.tx.fx_status === "estimated") &&
      (!f.currency || r.originalCurrency === f.currency || r.accountCurrency === f.currency) &&
      (!f.source || (r.tx.fx_source ?? "api_estimate") === f.source) &&
      (!f.from || r.tx.date >= f.from) &&
      (!f.to || r.tx.date <= f.to),
  );
}

export type FxCorrection = { kind: "amount"; minor: number } | { kind: "rate"; rate: number };

/**
 * Patch for a user correction. The original amount and currency stay as recorded;
 * the result is always `user_confirmed` / `exact` so it reads apart from provider estimates.
 */
export function buildFxCorrectionPatch(
  row: Pick<FxWorkbenchRow, "tx" | "accountCurrency" | "originalCurrency" | "originalAmount" | "correctable">,
  correction: FxCorrection,
): Pick<Transaction, "amount" | "fx_rate" | "fx_source" | "fx_status"> {
  if (!row.correctable) throw new Error("This transaction is already in its account currency.");
  const value = correction.kind === "amount" ? correction.minor : correction.rate;
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(correction.kind === "amount" ? "Enter an amount greater than zero." : "Enter a rate greater than zero.");
  }
  if (correction.kind === "amount") {
    return buildConfirmedForeignPatch(row.tx, Math.round(correction.minor), row.accountCurrency);
  }
  const minor = convertMinor(row.originalAmount, row.originalCurrency, row.accountCurrency, correction.rate);
  if (minor <= 0) throw new Error("Enter a rate greater than zero.");
  return { amount: minor, fx_rate: correction.rate, fx_source: "user_confirmed", fx_status: "exact" };
}
