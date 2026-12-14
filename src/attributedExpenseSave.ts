import type { Account, Transaction } from "./domain";
import type { QadrBackend } from "./backendTypes";
import type { AttributedPersonalExpenseSave } from "./EditorModal";

export type AttributedExpenseBackend = Pick<
  QadrBackend,
  | "saveTransactionWithReceipt"
  | "assignOwnedExpenseCategory"
  | "attributePersonalExpense"
  | "createPersonalAttributedExpense"
>;

/**
 * Saves an expense on a household-owned account, or a personal-card expense
 * attributed to a household, in the order the backend RPCs require.
 */
export async function saveAttributedExpense(
  backend: AttributedExpenseBackend,
  input: AttributedPersonalExpenseSave,
  targetAccount: Account,
  isOwnedCategory: (categoryId: string | null | undefined) => boolean,
): Promise<Transaction> {
  const baseFields: Record<string, unknown> = {
    type: "expense",
    amount: input.amount,
    account_id: input.accountId,
    to_account_id: null,
    date: input.date,
    payee: input.payee,
    notes: input.notes,
    tags: input.tags,
    splits: [],
    ...(input.originalAmount !== undefined
      ? { original_amount: input.originalAmount }
      : {}),
    ...(input.originalCurrency !== undefined
      ? { original_currency: input.originalCurrency }
      : {}),
    ...(input.fxRate !== undefined ? { fx_rate: input.fxRate } : {}),
    ...(input.fxRateDate !== undefined
      ? { fx_rate_date: input.fxRateDate }
      : {}),
    ...(input.fxSource !== undefined ? { fx_source: input.fxSource } : {}),
    ...(input.fxStatus !== undefined ? { fx_status: input.fxStatus } : {}),
  };
  let savedTx: Transaction;

  if (targetAccount.household_owned && targetAccount.household_id) {
    if (!backend.assignOwnedExpenseCategory) {
      throw new Error("Household category assignment is not supported on this backend.");
    }
    const homeId = targetAccount.household_id;
    if (!input.existing) {
      const created = await backend.saveTransactionWithReceipt(
        { ...baseFields, category_id: null },
        undefined,
        input.receiptFile ?? null,
        false,
      );
      savedTx = input.categoryId
        ? await backend.assignOwnedExpenseCategory(
            homeId,
            created.id,
            input.categoryId,
          )
        : created;
    } else {
      if (isOwnedCategory(input.existing.category_id) && !input.householdId) {
        await backend.assignOwnedExpenseCategory(
          homeId,
          input.existing.id,
          null,
        );
        savedTx = await backend.saveTransactionWithReceipt(
          { ...baseFields, category_id: input.categoryId },
          input.existing.id,
          input.receiptFile ?? null,
          Boolean(input.removeReceipt),
        );
      } else {
        savedTx = await backend.saveTransactionWithReceipt(
          { ...baseFields, category_id: input.existing.category_id },
          input.existing.id,
          input.receiptFile ?? null,
          Boolean(input.removeReceipt),
        );
        if (input.categoryId !== input.existing.category_id) {
          savedTx = await backend.assignOwnedExpenseCategory(
            homeId,
            savedTx.id,
            input.categoryId,
          );
        }
      }
    }
  } else {
    if (!input.existing) {
      if (
        !input.householdId ||
        !input.categoryId ||
        !backend.createPersonalAttributedExpense
      ) {
        throw new Error(
          "Personal-card household attribution requires the latest backend migration.",
        );
      }
      savedTx = await backend.createPersonalAttributedExpense({
        householdId: input.householdId,
        categoryId: input.categoryId,
        accountId: input.accountId,
        amount: input.amount,
        date: input.date,
        payee: input.payee,
        notes: input.notes,
        shareAmount: input.shareAmount ?? input.amount,
        originalAmount: input.originalAmount,
        originalCurrency: input.originalCurrency,
        fxRate: input.fxRate,
        fxRateDate: input.fxRateDate,
        fxSource: input.fxSource,
        fxStatus: input.fxStatus,
      });
      if (input.tags.length > 0 || input.receiptFile) {
        savedTx = await backend.saveTransactionWithReceipt(
          input.tags.length > 0 ? { tags: input.tags } : {},
          savedTx.id,
          input.receiptFile ?? null,
          false,
        );
      }
    } else {
      if (!backend.attributePersonalExpense) {
        throw new Error(
          "Personal-card household attribution requires the latest backend migration.",
        );
      }
      const existing = input.existing;
      const nonAttrChanged =
        existing.amount !== input.amount ||
        existing.date !== input.date ||
        (existing.payee ?? "") !== input.payee ||
        (existing.notes ?? "") !== input.notes ||
        JSON.stringify(existing.tags ?? []) !== JSON.stringify(input.tags) ||
        Boolean(input.receiptFile) ||
        Boolean(input.removeReceipt) ||
        existing.original_amount !== input.originalAmount ||
        existing.original_currency !== input.originalCurrency;

      if (!input.householdId) {
        // Removing household attribution back to personal workspace.
        savedTx = await backend.attributePersonalExpense(
          existing.id,
          null,
          input.categoryId,
          null,
        );
        if (nonAttrChanged) {
          savedTx = await backend.saveTransactionWithReceipt(
            { ...baseFields, category_id: input.categoryId },
            existing.id,
            input.receiptFile ?? null,
            Boolean(input.removeReceipt),
          );
        }
      } else {
        // Adding, updating, or reclassifying household attribution.
        const targetShare = input.shareAmount ?? input.amount;
        let working = existing;
        if (
          working.share_household_id &&
          working.share_amount != null &&
          input.amount < working.share_amount
        ) {
          working = await backend.attributePersonalExpense(
            working.id,
            working.share_household_id,
            working.category_id,
            input.amount,
          );
        }
        if (nonAttrChanged) {
          working = await backend.saveTransactionWithReceipt(
            {
              ...baseFields,
              category_id: working.category_id,
              share_household_id: working.share_household_id ?? null,
              share_amount: working.share_amount ?? null,
              share_opt_out: Boolean(working.share_opt_out),
            },
            working.id,
            input.receiptFile ?? null,
            Boolean(input.removeReceipt),
          );
        }
        if (
          working.share_household_id !== input.householdId ||
          working.category_id !== input.categoryId ||
          (working.share_amount ?? working.amount) !== targetShare
        ) {
          working = await backend.attributePersonalExpense(
            working.id,
            input.householdId,
            input.categoryId,
            targetShare,
          );
        }
        savedTx = working;
      }
    }
  }
  return savedTx;
}
