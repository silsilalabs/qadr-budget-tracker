import assert from "node:assert/strict";
import test from "node:test";
import { guessCsvColumns } from "../src/csv.ts";

test("matches an Actual Budget export", () => {
  assert.deepEqual(
    guessCsvColumns([
      "Account",
      "Date",
      "Payee",
      "Notes",
      "Category",
      "Amount",
      "Split_Amount",
      "Cleared",
    ]),
    { date: 1, payee: 2, notes: 3, category: 4, amount: 5 },
  );
});

test("separate debit and credit columns turn on split", () => {
  assert.deepEqual(
    guessCsvColumns([
      "Transaction Date",
      "Description",
      "Debit",
      "Credit",
      "Balance",
    ]),
    { date: 0, payee: 1, debit: 2, credit: 3, split: true },
  );
});

test("an amount column wins over debit and credit", () => {
  const g = guessCsvColumns(["Date", "Details", "Amount", "Debit", "Credit"]);
  assert.equal(g.amount, 2);
  assert.equal(g.debit, undefined);
  assert.equal(g.split, undefined);
});

test("case and punctuation do not matter; the first listed name wins", () => {
  assert.deepEqual(
    guessCsvColumns([
      "POSTING_DATE",
      "Amount (AED)",
      "merchant",
      "Value Date",
      "Currency",
    ]),
    { date: 0, amount: 1, payee: 2, currency: 4 },
  );
});

test("no matching names gives nothing", () => {
  assert.deepEqual(guessCsvColumns(["Col A", "Col B", ""]), {});
});

test("a name that only starts with a field still matches", () => {
  assert.deepEqual(guessCsvColumns(["Date of purchase", "Amount in USD"]), {
    date: 0,
    amount: 1,
  });
});

test("a value date column is not taken as the amount", () => {
  assert.deepEqual(
    guessCsvColumns(["Date", "Value Date", "Description", "Debit", "Credit"]),
    {
      date: 0,
      payee: 2,
      debit: 3,
      credit: 4,
      split: true,
    },
  );
});

test("debit and credit win over an amount found only by prefix", () => {
  assert.deepEqual(
    guessCsvColumns(["Date", "Amount note", "Debit", "Credit"]),
    {
      date: 0,
      debit: 2,
      credit: 3,
      split: true,
    },
  );
});
