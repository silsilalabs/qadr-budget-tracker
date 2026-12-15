import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  buildQuickAddTransaction,
  LAST_ACCOUNT_KEY,
  parseQuickAddUrl,
  parseSharedTransactionText,
  pickDefaultAccountId,
  quickAddDraftForEditor,
  readRememberedAccount,
  saveRememberedAccount,
  type StorageLike,
} from "../src/quickAddLogic.ts";
import { emptyLedger, type Ledger } from "../src/domain.ts";
import { BRAND } from "../src/brand.ts";

function makeMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

const sampleLedger: Ledger = {
  ...emptyLedger,
  accounts: [
    {
      id: "acc-1",
      name: "Liv Current",
      type: "current",
      opening_balance: 100_000,
      opening_date: "2026-01-01",
      color: "#1d5b48",
    },
    {
      id: "acc-2",
      name: "Cash",
      type: "cash",
      opening_balance: 20_000,
      opening_date: "2026-01-01",
      color: "#b08448",
    },
  ],
  categories: [
    {
      id: "cat-food",
      name: "Groceries",
      description: "",
      color: "#619a92",
    },
  ],
};

test("parseQuickAddUrl handles ?quickadd=1 and direct query params", () => {
  assert.deepEqual(parseQuickAddUrl("", "2026-11-13"), {
    open: false,
    draft: {},
  });
  assert.deepEqual(parseQuickAddUrl("?tab=overview", "2026-11-13"), {
    open: false,
    draft: {},
  });

  const shortcut = parseQuickAddUrl("?quickadd=1", "2026-11-13");
  assert.equal(shortcut.open, true);

  const prefilled = parseQuickAddUrl(
    "?quickadd=true&type=income&amount=120.50&payee=Refund&date=2026-11-10",
    "2026-11-13",
  );
  assert.equal(prefilled.open, true);
  assert.deepEqual(prefilled.draft, {
    type: "income",
    amount: "120.50",
    payee: "Refund",
    date: "2026-11-10",
  });
});

test("parseSharedTransactionText extracts AED amount, merchant, date, and kind", () => {
  const coffee = parseSharedTransactionText(
    "Spent AED 24.50 at Starbucks Dubai on 2026-11-12 using card XXXX1234",
    "Receipt",
    "2026-11-13",
  );
  assert.equal(coffee.type, "expense");
  assert.equal(coffee.amount, "24.50");
  assert.equal(coffee.payee, "Starbucks Dubai");
  assert.equal(coffee.date, "2026-11-12");

  const salary = parseSharedTransactionText(
    "Your account was credited with Dhs 15,000.00 Salary on 01/11/2026",
    "",
    "2026-11-13",
  );
  assert.equal(salary.type, "income");
  assert.equal(salary.amount, "15000.00");
  assert.equal(salary.date, "2026-11-01");

  const creditCardPurchase = parseSharedTransactionText(
    "Credit card purchase of 89 AED at Carrefour",
    "",
    "2026-11-13",
  );
  assert.equal(creditCardPurchase.type, "expense");
  assert.equal(creditCardPurchase.amount, "89");
  assert.equal(creditCardPurchase.payee, "Carrefour");
});

test("account memory picks remembered account when valid and falls back safely", () => {
  const storage = makeMemoryStorage();
  assert.equal(readRememberedAccount(storage), null);

  saveRememberedAccount("acc-2", storage);
  assert.equal(storage.getItem(LAST_ACCOUNT_KEY), "acc-2");
  assert.equal(readRememberedAccount(storage), "acc-2");

  assert.equal(
    pickDefaultAccountId(sampleLedger.accounts, readRememberedAccount(storage)),
    "acc-2",
  );
  assert.equal(
    pickDefaultAccountId(sampleLedger.accounts, "deleted-acc"),
    "acc-1",
  );
  assert.equal(pickDefaultAccountId([], "acc-1"), "");
});

test("buildQuickAddTransaction converts AED to integer fils and validates", () => {
  const tx = buildQuickAddTransaction(
    {
      type: "expense",
      amount: "24.50",
      accountId: "acc-1",
      categoryId: "cat-food",
      payee: "  Spinneys  ",
      date: "2026-11-13",
    },
    sampleLedger,
  );
  assert.deepEqual(tx, {
    type: "expense",
    amount: 2450,
    original_amount: 2450,
    original_currency: "AED",
    fx_rate: 1,
    fx_rate_date: "2026-11-13",
    fx_source: "same_currency",
    fx_status: "exact",
    account_id: "acc-1",
    to_account_id: null,
    category_id: "cat-food",
    date: "2026-11-13",
    payee: "Spinneys",
    notes: "",
  });

  assert.throws(
    () =>
      buildQuickAddTransaction(
        {
          type: "expense",
          amount: "0",
          accountId: "acc-1",
          categoryId: "",
          payee: "",
          date: "2026-11-13",
        },
        sampleLedger,
      ),
    /greater than zero/,
  );

  assert.throws(
    () =>
      buildQuickAddTransaction(
        {
          type: "expense",
          amount: "10",
          accountId: "missing",
          categoryId: "",
          payee: "",
          date: "2026-11-13",
        },
        sampleLedger,
      ),
    /Select an account/,
  );
});

test("manifest.webmanifest and sw.js uphold PWA and security invariants", async () => {
  const manifestRaw = await readFile(
    new URL("../public/manifest.webmanifest", import.meta.url),
    "utf8",
  );
  const manifest = JSON.parse(manifestRaw) as {
    name: string;
    short_name: string;
    display: string;
    icons: Array<{ sizes: string; purpose?: string; src: string }>;
    shortcuts: Array<{ url: string }>;
    share_target?: { action: string; method: string };
  };

  assert.equal(manifest.short_name, BRAND.name);
  assert.equal(manifest.display, "standalone");
  assert.ok(manifest.icons.some((i) => i.sizes === "192x192"));
  assert.ok(manifest.icons.some((i) => i.sizes === "512x512"));
  assert.ok(manifest.icons.some((i) => i.purpose === "maskable"));
  assert.ok(manifest.shortcuts.some((s) => s.url === "/?quickadd=1"));
  assert.equal(manifest.share_target?.method, "GET");

  const sw = await readFile(
    new URL("../public/sw.js", import.meta.url),
    "utf8",
  );
  assert.match(sw, /SKIP_WAITING/);
  assert.match(sw, /\/api\//);
  assert.match(sw, /authorization/);
  assert.match(sw, /url\.origin !== self\.location\.origin/);
});

test("the service worker keeps only the app as its offline copy, not the privacy pages", async () => {
  const { runInNewContext } = await import("node:vm");
  const source = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");
  const context: Record<string, unknown> = {
    self: { addEventListener() {}, location: { origin: "https://example.com" } },
  };
  runInNewContext(source, context);
  const isShell = context.isAppShellNavigation as (pathname: string) => boolean;
  assert.equal(isShell("/"), true);
  assert.equal(isShell("/index.html"), true);
  assert.equal(isShell("/privacy"), false);
  assert.equal(isShell("/privacy/"), false);
  assert.equal(isShell("/delete-account"), false);
});

test("buildQuickAddTransaction records a transfer between two accounts", () => {
  const tx = buildQuickAddTransaction(
    {
      type: "transfer",
      amount: "300",
      accountId: "acc-1",
      toAccountId: "acc-2",
      categoryId: "cat-food",
      payee: "Cash top up",
      date: "2026-11-14",
    },
    sampleLedger,
  );
  assert.equal(tx.type, "transfer");
  assert.equal(tx.amount, 30_000);
  assert.equal(tx.account_id, "acc-1");
  assert.equal(tx.to_account_id, "acc-2");
  assert.equal(tx.category_id, null);
  assert.equal(tx.to_amount, undefined);

  assert.throws(
    () =>
      buildQuickAddTransaction(
        { type: "transfer", amount: "5", accountId: "acc-1", toAccountId: "acc-1", categoryId: "", payee: "", date: "2026-11-14" },
        sampleLedger,
      ),
    /two different accounts/,
  );
});

test("a transfer between currencies needs and keeps the received amount", () => {
  const ledger: Ledger = {
    ...sampleLedger,
    accounts: [
      ...sampleLedger.accounts,
      { id: "acc-usd", name: "Travel", type: "savings", opening_balance: 0, opening_date: "2026-01-01", color: "#000", currency: "USD" },
    ],
  };
  const draft = { type: "transfer" as const, amount: "367.30", accountId: "acc-1", toAccountId: "acc-usd", categoryId: "", payee: "", date: "2026-11-14" };
  assert.throws(() => buildQuickAddTransaction(draft, ledger), /amount received in USD/);
  const tx = buildQuickAddTransaction({ ...draft, toAmount: "100" }, ledger);
  assert.equal(tx.amount, 36_730);
  assert.equal(tx.to_amount, 10_000);
  assert.equal(tx.fx_source, "user_confirmed");
  assert.ok(Math.abs(tx.fx_rate! - 100 / 367.3) < 1e-6);
});

test("Quick add hands what is typed to the full editor as a new transaction", () => {
  const draft = quickAddDraftForEditor(
    {
      type: "expense",
      amount: "12.50",
      accountId: "acc-1",
      categoryId: "cat-food",
      payee: "  Sample Store  ",
      date: "2026-11-13",
      tags: ["weekly"],
    },
    sampleLedger,
  );
  assert.deepEqual(draft, {
    id: "",
    type: "expense",
    amount: 1250,
    account_id: "acc-1",
    to_account_id: null,
    category_id: "cat-food",
    date: "2026-11-13",
    payee: "Sample Store",
    notes: "",
    tags: ["weekly"],
  });
});

test("Quick add hand-off keeps a transfer's destination and leaves an unparsed amount at zero", () => {
  const draft = quickAddDraftForEditor(
    {
      type: "transfer",
      amount: "abc",
      accountId: "acc-1",
      toAccountId: "acc-2",
      categoryId: "cat-food",
      payee: "",
      date: "2026-11-13",
    },
    sampleLedger,
  );
  assert.equal(draft.amount, 0);
  assert.equal(draft.to_account_id, "acc-2");
  assert.equal(draft.category_id, null);
  assert.equal("tags" in draft, false);
});

const multiCurrencyLedger: Ledger = {
  ...sampleLedger,
  accounts: [
    ...sampleLedger.accounts,
    {
      id: "acc-usd",
      name: "Travel Card",
      type: "credit_card",
      currency: "USD",
      opening_balance: 0,
      opening_date: "2026-01-01",
      color: "#3b5b8c",
    },
  ],
};

test("Quick add hand-off keeps a foreign amount and its looked-up conversion", () => {
  const draft = quickAddDraftForEditor(
    {
      type: "expense",
      amount: "20.00",
      currency: "EUR",
      accountId: "acc-1",
      categoryId: "cat-food",
      payee: "Cafe",
      date: "2026-11-13",
      foreign: {
        accountAmount: "80.00",
        rate: 4,
        rateDate: "2026-11-12",
        source: "api_estimate",
        status: "exact",
        accountAmountEdited: false,
      },
    },
    multiCurrencyLedger,
  );
  assert.equal(draft.id, "");
  assert.equal(draft.amount, 8000);
  assert.equal(draft.original_amount, 2000);
  assert.equal(draft.original_currency, "EUR");
  assert.equal(draft.fx_rate, 4);
  assert.equal(draft.fx_rate_date, "2026-11-12");
  assert.equal(draft.fx_source, "api_estimate");
  assert.equal(draft.fx_status, "exact");
});

test("Quick add hand-off treats a hand-typed account amount as the confirmed conversion", () => {
  const draft = quickAddDraftForEditor(
    {
      type: "expense",
      amount: "10.00",
      currency: "EUR",
      accountId: "acc-1",
      categoryId: "",
      payee: "",
      date: "2026-11-13",
      foreign: {
        accountAmount: "41.00",
        rate: 4,
        rateDate: "2026-11-13",
        source: "api_estimate",
        status: "estimated",
        accountAmountEdited: true,
      },
    },
    multiCurrencyLedger,
  );
  assert.equal(draft.amount, 4100);
  assert.equal(draft.fx_rate, 4.1);
  assert.equal(draft.fx_source, "user_confirmed");
  assert.equal(draft.fx_status, "exact");
});

test("Quick add hand-off leaves the conversion to the editor when no rate has arrived", () => {
  const draft = quickAddDraftForEditor(
    {
      type: "expense",
      amount: "15",
      currency: "EUR",
      accountId: "acc-1",
      categoryId: "",
      payee: "",
      date: "2026-11-13",
      foreign: {
        accountAmount: "",
        rate: 1,
        rateDate: "2026-11-13",
        source: "same_currency",
        status: "exact",
        accountAmountEdited: false,
      },
    },
    multiCurrencyLedger,
  );
  assert.equal(draft.amount, 0);
  assert.equal(draft.original_amount, 1500);
  assert.equal(draft.original_currency, "EUR");
  assert.equal(draft.fx_status, "estimated");
  assert.equal("fx_rate" in draft, false);
});

test("Quick add hand-off keeps what a cross-currency transfer's receiving account got", () => {
  const draft = quickAddDraftForEditor(
    {
      type: "transfer",
      amount: "367.25",
      accountId: "acc-1",
      toAccountId: "acc-usd",
      toAmount: "100.00",
      categoryId: "",
      payee: "",
      date: "2026-11-13",
    },
    multiCurrencyLedger,
  );
  assert.equal(draft.amount, 36725);
  assert.equal(draft.to_amount, 10000);
  assert.equal(draft.to_account_id, "acc-usd");
});

test("Quick add hand-off ignores a receiving amount when both accounts share a currency", () => {
  const draft = quickAddDraftForEditor(
    {
      type: "transfer",
      amount: "50",
      accountId: "acc-1",
      toAccountId: "acc-2",
      toAmount: "50",
      categoryId: "",
      payee: "",
      date: "2026-11-13",
    },
    multiCurrencyLedger,
  );
  assert.equal(draft.amount, 5000);
  assert.equal("to_amount" in draft, false);
});
