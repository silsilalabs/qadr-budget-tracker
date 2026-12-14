import assert from "node:assert/strict";
import test from "node:test";
import {
  currencyForAccount,
  sharedAccountCurrency,
} from "../src/amountCurrency.ts";

const accounts = [
  { id: "aed", currency: "AED" },
  { id: "usd", currency: "USD" },
  { id: "usd2", currency: "usd" },
  { id: "blank", currency: null },
];

test("an amount field names the chosen account's own currency", () => {
  assert.equal(currencyForAccount(accounts, "usd", "AED"), "USD");
  assert.equal(currencyForAccount(accounts, "aed", "EUR"), "AED");
});

test("with no account chosen, the fallback currency is named", () => {
  assert.equal(currencyForAccount(accounts, "", "EUR"), "EUR");
  assert.equal(currencyForAccount(accounts, null, "EUR"), "EUR");
  assert.equal(currencyForAccount(accounts, "missing", "EUR"), "EUR");
});

test("rows that all use one currency share it, whatever its casing", () => {
  assert.equal(sharedAccountCurrency(accounts, ["usd", "usd2"]), "USD");
  assert.equal(sharedAccountCurrency(accounts, ["aed"]), "AED");
});

test("rows in different currencies, or unknown accounts, share none", () => {
  assert.equal(sharedAccountCurrency(accounts, ["aed", "usd"]), null);
  assert.equal(sharedAccountCurrency(accounts, ["aed", "missing"]), null);
  assert.equal(sharedAccountCurrency(accounts, []), null);
});
