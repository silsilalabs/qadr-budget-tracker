import test from "node:test";
import assert from "node:assert/strict";
import {
  AED,
  DEFAULT_CURRENCY,
  formatCurrencyInput,
  mainCurrency,
  normalizeCurrencyCode,
  setMainCurrency,
} from "../src/currency.ts";
import { money, normalizeTransactionFx } from "../src/domain.ts";
import { reportingTotals } from "../src/multiCurrency.ts";
import { parseSharedTransactionText } from "../src/quickAddLogic.ts";
import type { Account, Transaction } from "../src/domain.ts";

test.afterEach(() => setMainCurrency(DEFAULT_CURRENCY));

test("the main currency starts as AED, so existing users see no change", () => {
  assert.equal(mainCurrency(), "AED");
  assert.equal(normalizeCurrencyCode(undefined), "AED");
  assert.equal(normalizeCurrencyCode(""), "AED");
});

test("an amount with no currency of its own is read in the main currency", () => {
  setMainCurrency("usd");
  assert.equal(mainCurrency(), "USD");
  assert.equal(normalizeCurrencyCode(null), "USD");
  assert.equal(normalizeCurrencyCode("eur"), "EUR");
});

test("a bad code falls back to AED instead of breaking formatting", () => {
  setMainCurrency("not a code");
  assert.equal(mainCurrency(), "AED");
  setMainCurrency(null);
  assert.equal(mainCurrency(), "AED");
});

test("money and inputs format in the main currency, with its own decimals", () => {
  setMainCurrency("KWD");
  assert.equal(formatCurrencyInput(1234500), "1234.500");
  assert.match(money(1234500), /KWD/);
  setMainCurrency("JPY");
  assert.equal(formatCurrencyInput(1500), "1500");
  assert.match(money(1500), /JPY/);
  // A currency given explicitly still wins.
  assert.match(money(1500, "AED"), /AED/);
});

test("totals default to the main currency", () => {
  setMainCurrency("USD");
  const accounts = [
    { id: "a", name: "Checking", type: "checking", currency: "USD", opening_balance: 0 },
  ] as unknown as Account[];
  const txs = [
    { id: "t1", type: "expense", amount: 2500, account_id: "a", date: "2026-12-01" },
  ] as unknown as Transaction[];
  const totals = reportingTotals(txs, accounts);
  assert.equal(totals.currency, "USD");
  assert.equal(totals.expense, 2500);
});

test("a transaction on an account with no currency is treated as the main currency", () => {
  setMainCurrency("GBP");
  const tx = normalizeTransactionFx({
    type: "expense",
    amount: 1000,
    account_id: "a",
    date: "2026-12-01",
  } as unknown as Omit<Transaction, "id">);
  assert.equal(tx.original_currency, "GBP");
  assert.equal(tx.fx_source, "same_currency");
});

test("Dhs in quick add is still read as dirhams, whatever the main currency", () => {
  setMainCurrency("USD");
  const parsed = parseSharedTransactionText("Coffee Dhs 18 at Boon");
  assert.equal(parsed.currency, AED);
});
