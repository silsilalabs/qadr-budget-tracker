import {
  emptyLedger,
  type Ledger,
  type RecurringSchedule,
  type Transaction,
} from "../../src/domain.ts";

export const loanHistoryAsOf = "2026-03-31";

export function loanPaymentHistoryFixture(): Ledger {
  const schedule: RecurringSchedule = {
    id: "test-loan-schedule",
    name: "Regression loan payment",
    type: "transfer",
    amount: 12500,
    currency: "AED",
    amount_type: "fixed",
    account_id: "test-loan-source",
    to_account_id: "test-loan-target",
    category_id: null,
    frequency: "monthly",
    start_date: loanHistoryAsOf,
    end_date: null,
    status: "active",
    notes: "",
  };
  const transactions: Transaction[] = Array.from({ length: 42 }, (_, i) => {
    const date = new Date(Date.UTC(2026, 2 - i, 0)).toISOString().slice(0, 10);
    return {
      id: `test-loan-payment-${i + 1}`,
      type: "transfer",
      amount: schedule.amount,
      to_amount: schedule.amount,
      account_id: schedule.account_id,
      to_account_id: schedule.to_account_id,
      category_id: null,
      date,
      payee: `Fixture loan payment ${i + 1}`,
      notes: "",
    };
  });
  return {
    ...emptyLedger,
    accounts: [
      {
        id: schedule.account_id,
        name: "Fixture checking",
        type: "current",
        currency: "AED",
        opening_balance: 1000000,
        opening_date: "2022-01-01",
        color: "#1d5b48",
      },
      {
        id: schedule.to_account_id!,
        name: "Fixture loan",
        type: "current",
        currency: "AED",
        opening_balance: -1000000,
        opening_date: "2022-01-01",
        color: "#696198",
        is_loan: true,
      },
    ],
    transactions,
    recurring: [schedule],
  };
}

export function loanExpenseHistoryFixture(): Ledger {
  const ledger = loanPaymentHistoryFixture();
  const schedule = ledger.recurring![0];
  return {
    ...ledger,
    recurring: [
      {
        ...schedule,
        type: "expense",
        name: "Fixture Bank Loan",
        to_account_id: null,
      },
    ],
    transactions: ledger.transactions.map((tx, i) => ({
      ...tx,
      type: "expense",
      to_amount: undefined,
      to_account_id: null,
      payee: `Fixture Bank Loan payment ${i + 1}`,
    })),
  };
}
