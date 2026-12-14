import {
  isLoanPaymentFrequency,
  type LoanPayoffPlan,
  type LoanPayoffPlanDraft,
} from "./loanPayoff.ts";
import type { NetWorthAccountInclusion } from "./netWorth.ts";

export interface NetWorthPlanningData {
  inclusions: NetWorthAccountInclusion[];
  loanPlans: LoanPayoffPlan[];
  supported: boolean;
}

export function normalizeNetWorthAccountInclusion(
  raw: Record<string, unknown>,
): NetWorthAccountInclusion {
  return {
    ...(typeof raw.id === "string" && raw.id ? { id: raw.id } : {}),
    account_id: String(raw.account_id ?? ""),
    include_in_net_worth: raw.include_in_net_worth !== false,
  };
}

export function normalizeLoanPayoffPlan(
  raw: Record<string, unknown>,
): LoanPayoffPlan {
  const rateType =
    raw.rate_type === "fixed_apr" ? "fixed_apr" : "interest_free";
  const rawApr = raw.annual_rate_bps;
  const aprNum =
    rawApr === null || rawApr === undefined || rawApr === ""
      ? null
      : Number(rawApr);
  const annual_rate_bps =
    rateType === "interest_free"
      ? 0
      : aprNum !== null && Number.isFinite(aprNum) && aprNum >= 0
        ? Math.trunc(aprNum)
        : null;

  const rawPayment = raw.planned_payment_amount;
  const payNum =
    rawPayment === null || rawPayment === undefined || rawPayment === ""
      ? null
      : Number(rawPayment);
  const planned_payment_amount =
    payNum !== null && Number.isFinite(payNum) && payNum > 0
      ? Math.trunc(payNum)
      : null;

  const freq = isLoanPaymentFrequency(raw.payment_frequency)
    ? raw.payment_frequency
    : null;

  return {
    id: String(raw.id ?? ""),
    account_id: String(raw.account_id ?? ""),
    rate_type: rateType,
    annual_rate_bps,
    recurring_schedule_id:
      typeof raw.recurring_schedule_id === "string" &&
      raw.recurring_schedule_id.trim()
        ? raw.recurring_schedule_id.trim()
        : null,
    payment_source_account_id:
      typeof raw.payment_source_account_id === "string" &&
      raw.payment_source_account_id.trim()
        ? raw.payment_source_account_id.trim()
        : null,
    planned_payment_amount,
    payment_frequency: freq,
    notes: typeof raw.notes === "string" ? raw.notes : "",
  };
}

export function loanPayoffPlanPayload(
  draft: LoanPayoffPlanDraft,
  userId: string,
): Record<string, unknown> {
  return {
    user_id: userId,
    account_id: draft.account_id,
    rate_type: draft.rate_type,
    annual_rate_bps:
      draft.rate_type === "interest_free" ? 0 : draft.annual_rate_bps,
    recurring_schedule_id: draft.recurring_schedule_id || null,
    payment_source_account_id: draft.payment_source_account_id || null,
    planned_payment_amount: draft.planned_payment_amount ?? null,
    payment_frequency: draft.payment_frequency ?? null,
    notes: (draft.notes ?? "").trim(),
  };
}
