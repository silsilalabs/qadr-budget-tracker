import {
  today,
  type Ledger,
  type RecurringOccurrenceRecord,
  type RecurringSchedule,
  type Transaction,
} from "./domain.ts";
import {
  LOAN_EXPENSE_HISTORY_REASON,
  matchesLoanExpenseHistory,
  matchesRecurringTransfer,
  recurringPaymentHistoryDate,
  validateOccurrenceConfirmation,
} from "./recurring.ts";

export type RecurringTransferHistoryCandidate = {
  transaction: Transaction;
  occurrenceDate: string;
};

export function isLoanExpenseHistorySchedule(
  schedule: RecurringSchedule,
  ledger: Pick<Ledger, "accounts" | "loan_payoff_plans">,
): boolean {
  return (
    schedule.type === "expense" &&
    (ledger.loan_payoff_plans ?? []).some(
      (p) =>
        p.recurring_schedule_id === schedule.id &&
        ledger.accounts.some((a) => a.id === p.account_id && a.is_loan),
    )
  );
}

/** One preview per transaction. Occupied slots never slide to another date. */
export function recurringTransferHistoryCandidates(
  schedule: RecurringSchedule,
  ledger: Pick<
    Ledger,
    "accounts" | "loan_payoff_plans" | "transactions" | "recurring_occurrences"
  >,
  asOfDate = today(),
): RecurringTransferHistoryCandidate[] {
  const loanExpense = isLoanExpenseHistorySchedule(schedule, ledger);
  if (schedule.type !== "transfer" && !loanExpense) return [];
  // Supabase returns these row-owner fields alongside the portable domain fields.
  // A household member's visible transfer still cannot be linked to my own schedule.
  const owner = (schedule as RecurringSchedule & { user_id?: string }).user_id;
  const occurrences = ledger.recurring_occurrences ?? [];
  const linkedIds = new Set(
    occurrences.map((occurrence) => occurrence.transaction_id),
  );
  const usedDates = new Set(
    occurrences
      .filter((o) => o.recurring_id === schedule.id)
      .map((o) => o.occurrence_date),
  );
  const candidates: RecurringTransferHistoryCandidate[] = [];
  for (const transaction of ledger.transactions) {
    if (
      transaction.date > asOfDate ||
      linkedIds.has(transaction.id) ||
      (owner &&
        (transaction as Transaction & { user_id?: string }).user_id !==
          owner) ||
      !(loanExpense
        ? matchesLoanExpenseHistory(schedule, transaction)
        : matchesRecurringTransfer(schedule, transaction))
    )
      continue;
    const occurrenceDate = recurringPaymentHistoryDate(
      schedule,
      transaction.date,
    );
    if (
      !occurrenceDate ||
      occurrenceDate > asOfDate ||
      usedDates.has(occurrenceDate)
    )
      continue;
    candidates.push({ transaction, occurrenceDate });
  }
  return candidates.sort(
    (a, b) =>
      b.occurrenceDate.localeCompare(a.occurrenceDate) ||
      b.transaction.date.localeCompare(a.transaction.date) ||
      a.transaction.id.localeCompare(b.transaction.id),
  );
}

export function unambiguousTransferHistoryIds(
  candidates: readonly RecurringTransferHistoryCandidate[],
): string[] {
  const countByDate = new Map<string, number>();
  for (const candidate of candidates) {
    countByDate.set(
      candidate.occurrenceDate,
      (countByDate.get(candidate.occurrenceDate) ?? 0) + 1,
    );
  }
  return candidates
    .filter((c) => countByDate.get(c.occurrenceDate) === 1)
    .map((c) => c.transaction.id);
}

/** Recompute and validate the full choice before sending any writes. */
export function recurringTransferHistoryLinks(
  scheduleId: string,
  selectedIds: readonly string[],
  ledger: Ledger,
  asOfDate = today(),
): (Omit<RecurringOccurrenceRecord, "id"> & { loan_history_link?: true })[] {
  const schedule = ledger.recurring?.find((s) => s.id === scheduleId);
  if (
    !schedule ||
    (schedule.type !== "transfer" &&
      !isLoanExpenseHistorySchedule(schedule, ledger))
  )
    throw new Error("Loan payment or transfer schedule not found.");
  if (
    selectedIds.length === 0 ||
    new Set(selectedIds).size !== selectedIds.length
  )
    throw new Error("Select distinct payments to link.");
  const candidatesById = new Map(
    recurringTransferHistoryCandidates(schedule, ledger, asOfDate).map((c) => [
      c.transaction.id,
      c,
    ]),
  );
  const dates = new Set<string>();
  return selectedIds.map((id) => {
    const candidate = candidatesById.get(id);
    if (!candidate)
      throw new Error(
        "A selected payment no longer matches. Refresh the list to retry.",
      );
    if (dates.has(candidate.occurrenceDate))
      throw new Error("Choose only one payment for each scheduled date.");
    dates.add(candidate.occurrenceDate);
    const link = {
      recurring_id: schedule.id,
      occurrence_date: candidate.occurrenceDate,
      transaction_id: id,
      match_source: "manual" as const,
      ...(schedule.type === "expense"
        ? {
            match_reason: LOAN_EXPENSE_HISTORY_REASON,
            loan_history_link: true as const,
          }
        : { match_reason: "Linked from transfer payment history" }),
    };
    validateOccurrenceConfirmation(link, ledger);
    return link;
  });
}
