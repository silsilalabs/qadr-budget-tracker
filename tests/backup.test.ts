import test from "node:test";
import assert from "node:assert/strict";
import {
  BACKUP_FORMAT_VERSION,
  BACKUP_EXCLUSIONS,
  BackupValidationError,
  createBackup,
  executeRestore,
  isLedgerEmpty,
  MAX_BACKUP_BYTES,
  parseAndValidateBackup,
  serializeBackup,
  type RestoreBackend,
} from "../src/backup.ts";
import { IMPORT_BATCH_SIZE } from "../src/backend.ts";
import type { CsvPreset } from "../src/csvPresets.ts";
import { emptyLedger, type Ledger } from "../src/domain.ts";

function sampleLedger(): Ledger {
  return {
    accounts: [
      {
        id: "old_acc_1",
        name: "ADCB Current",
        type: "current",
        opening_balance: 500000,
        opening_date: "2026-01-01",
        color: "#2d6a4f",
        emoji: "🏦",
      },
      {
        id: "old_acc_2",
        name: "Liv Savings",
        type: "savings",
        opening_balance: 100000,
        opening_date: "2026-01-01",
        color: "#1b4332",
      },
    ],
    categories: [
      {
        id: "old_cat_1",
        name: "Groceries",
        description: "Supermarkets",
        color: "#40916c",
        emoji: "🛒",
      },
      {
        id: "old_cat_2",
        name: "Salary",
        description: "Monthly income",
        color: "#52b788",
      },
    ],
    transactions: [
      {
        id: "old_tx_1",
        type: "expense",
        amount: 12550,
        account_id: "old_acc_1",
        to_account_id: null,
        category_id: "old_cat_1",
        date: "2026-03-01",
        payee: "Carrefour",
        notes: "Weekly",
      },
      {
        id: "old_tx_2",
        type: "transfer",
        amount: 50000,
        account_id: "old_acc_1",
        to_account_id: "old_acc_2",
        category_id: null,
        date: "2026-03-02",
        payee: "Savings move",
        notes: "",
      },
    ],
    recurring: [
      {
        id: "old_rec_1",
        name: "Carrefour Weekly",
        type: "expense",
        amount: 12550,
        amount_type: "variable",
        account_id: "old_acc_1",
        category_id: "old_cat_1",
        frequency: "weekly",
        start_date: "2026-03-01",
        end_date: null,
        status: "active",
        notes: "",
      },
    ],
    recurring_occurrences: [
      {
        id: "old_occ_1",
        recurring_id: "old_rec_1",
        occurrence_date: "2026-03-01",
        transaction_id: "old_tx_1",
        match_source: "manual",
        match_reason: "Confirmed",
      },
    ],
    recurring_prefs: {
      id: "old_pref_1",
      auto_detect: "on",
      auto_match: "review",
      dismissed_keys: ["pattern:abc"],
    },
    budgets: [
      {
        id: "old_bud_1",
        category_id: "old_cat_1",
        amount: 200000,
        start_month: "2026-01",
        end_month: null,
      },
    ],
  };
}

const samplePreset: CsvPreset = {
  name: "ADCB CSV",
  delimiter: ",",
  header: true,
  skip: 0,
  split: false,
  flip: false,
  decimal: ".",
  dateFormat: "DMY",
  headers: ["Date", "Payee", "Amount"],
  columns: {
    date: { index: 0, name: "Date" },
    payee: { index: 1, name: "Payee" },
    notes: null,
    category: null,
    amount: { index: 2, name: "Amount" },
    debit: null,
    credit: null,
  },
};

test("createBackup produces versioned AED backup excluding ml_examples and ml_settings", () => {
  const backup = createBackup(
    sampleLedger(),
    [samplePreset],
    "2026-03-10T12:00:00.000Z",
  );
  assert.equal(backup.format_version, BACKUP_FORMAT_VERSION);
  assert.equal(backup.currency, "AED");
  assert.deepEqual(backup.excluded, [...BACKUP_EXCLUSIONS]);
  assert.equal(
    "ml_examples" in (backup.data as Record<string, unknown>),
    false,
  );
  assert.equal(
    "ml_settings" in (backup.data as Record<string, unknown>),
    false,
  );
  assert.equal(backup.data.accounts.length, 2);
  assert.equal(backup.data.csv_presets.length, 1);

  const { preview } = parseAndValidateBackup(serializeBackup(backup));
  assert.equal(preview.counts.accounts, 2);
  assert.equal(preview.counts.categories, 2);
  assert.equal(preview.counts.transactions, 2);
  assert.equal(preview.counts.recurring, 1);
  assert.equal(preview.counts.recurringOccurrences, 1);
  assert.equal(preview.counts.budgets, 1);
  assert.equal(preview.counts.csvPresets, 1);
});

test("parseAndValidateBackup rejects invalid schema, floats, size limits, and broken integrity", () => {
  assert.throws(() => parseAndValidateBackup(""), BackupValidationError);
  assert.throws(() => parseAndValidateBackup("{"), BackupValidationError);
  assert.throws(
    () => parseAndValidateBackup("x".repeat(MAX_BACKUP_BYTES + 1)),
    BackupValidationError,
  );

  const base = createBackup(sampleLedger(), [samplePreset]);

  // Unsupported version
  const badVer = structuredClone(base) as unknown as Record<string, unknown>;
  badVer.format_version = 99;
  assert.throws(
    () => parseAndValidateBackup(JSON.stringify(badVer)),
    /format_version/,
  );

  // Non-integer fils
  const floatTx = structuredClone(base);
  floatTx.data.transactions[0].amount = 12.34;
  assert.throws(
    () => parseAndValidateBackup(serializeBackup(floatTx)),
    /integer in fils/,
  );

  // Missing account reference
  const missingAcc = structuredClone(base);
  missingAcc.data.transactions[0].account_id = "nope";
  assert.throws(
    () => parseAndValidateBackup(serializeBackup(missingAcc)),
    /missing account/,
  );

  // Transfer with category
  const badTransfer = structuredClone(base);
  badTransfer.data.transactions[1].category_id = "old_cat_1";
  assert.throws(
    () => parseAndValidateBackup(serializeBackup(badTransfer)),
    /cannot have a category/,
  );

  // Occurrence type mismatch
  const badOcc = structuredClone(base);
  badOcc.data.recurring_occurrences[0].transaction_id = "old_tx_2";
  assert.throws(
    () => parseAndValidateBackup(serializeBackup(badOcc)),
    /links a transfer transaction/,
  );

  // Overlapping budgets
  const overlapBudget = structuredClone(base);
  overlapBudget.data.budgets.push({
    id: "old_bud_2",
    category_id: "old_cat_1",
    amount: 100000,
    start_month: "2026-02",
    end_month: "2026-04",
  });
  assert.throws(
    () => parseAndValidateBackup(serializeBackup(overlapBudget)),
    /overlapping budgets/,
  );
});

test("executeRestore restores into empty demo workspace with remapped IDs", async () => {
  const backup = createBackup(sampleLedger(), [samplePreset]);
  const savedPresets: CsvPreset[] = [];
  let seq = 0;

  assert.equal(isLedgerEmpty(emptyLedger), true);
  const { ledger, result } = await executeRestore({
    backup,
    mode: "empty",
    existingLedger: emptyLedger,
    existingPresets: [],
    presetStore: {
      save: async (p) => {
        savedPresets.push(p);
        return { presets: savedPresets, replaced: false };
      },
    },
    demo: true,
    demoId: () => `new_id_${++seq}`,
  });

  assert.equal(result.accountsCreated, 2);
  assert.equal(result.categoriesCreated, 2);
  assert.equal(result.transactionsCreated, 2);
  assert.equal(result.recurringCreated, 1);
  assert.equal(result.occurrencesCreated, 1);
  assert.equal(result.budgetsCreated, 1);
  assert.equal(result.presetsSaved, 1);

  // All IDs remapped cleanly
  assert.notEqual(ledger.accounts[0].id, "old_acc_1");
  assert.equal(ledger.transactions[0].account_id, ledger.accounts[0].id);
  assert.equal(ledger.transactions[0].category_id, ledger.categories[0].id);
  assert.equal(ledger.transactions[1].to_account_id, ledger.accounts[1].id);
  assert.equal(
    ledger.recurring_occurrences![0].recurring_id,
    ledger.recurring![0].id,
  );
  assert.equal(
    ledger.recurring_occurrences![0].transaction_id,
    ledger.transactions[0].id,
  );
  assert.equal(ledger.budgets![0].category_id, ledger.categories[0].id);
});

test("executeRestore rejects empty mode on non-empty workspace and supports merge + resumability", async () => {
  const existing = sampleLedger();
  const backup = createBackup(sampleLedger(), [samplePreset]);
  // Add an extra identical coffee transaction twice in backup to test multiset dedup
  backup.data.transactions.push(
    {
      id: "old_tx_3",
      type: "expense",
      amount: 1500,
      account_id: "old_acc_1",
      to_account_id: null,
      category_id: "old_cat_1",
      date: "2026-03-05",
      payee: "Coffee",
      notes: "",
    },
    {
      id: "old_tx_4",
      type: "expense",
      amount: 1500,
      account_id: "old_acc_1",
      to_account_id: null,
      category_id: "old_cat_1",
      date: "2026-03-05",
      payee: "Coffee",
      notes: "",
    },
  );

  await assert.rejects(
    () =>
      executeRestore({
        backup,
        mode: "empty",
        existingLedger: existing,
        existingPresets: [samplePreset],
        presetStore: {
          save: async () => ({ presets: [samplePreset], replaced: false }),
        },
        demo: true,
        demoId: () => "x",
      }),
    /not empty/,
  );

  let seq = 0;
  const { ledger: merged, result } = await executeRestore({
    backup,
    mode: "merge",
    existingLedger: existing,
    existingPresets: [samplePreset],
    presetStore: {
      save: async () => ({ presets: [samplePreset], replaced: false }),
    },
    demo: true,
    demoId: () => `merged_${++seq}`,
  });

  // Existing accounts, categories, recurring, budgets, presets, and first 2 txs are skipped/reused
  assert.equal(result.accountsCreated, 0);
  assert.equal(result.categoriesCreated, 0);
  assert.equal(result.transactionsCreated, 2); // both new Coffee transactions
  assert.equal(result.skipped.transactions, 2);
  assert.equal(result.skipped.budgets, 1);
  assert.equal(result.skipped.presets, 1);
  assert.equal(merged.transactions.length, 4);

  // Re-running merge again is idempotent (resumable!)
  const { result: secondRun } = await executeRestore({
    backup,
    mode: "merge",
    existingLedger: merged,
    existingPresets: [samplePreset],
    presetStore: {
      save: async () => ({ presets: [samplePreset], replaced: false }),
    },
    demo: true,
    demoId: () => `merged2_${++seq}`,
  });
  assert.equal(secondRun.transactionsCreated, 0);
  assert.equal(secondRun.skipped.transactions, 4);
});

test("executeRestore batches via PocketBase backend across >100 transactions with ID remapping", async () => {
  const base = sampleLedger();
  base.transactions = Array.from(
    { length: IMPORT_BATCH_SIZE + 25 },
    (_, i) => ({
      id: `old_tx_${i}`,
      type: "expense" as const,
      amount: 1000 + i,
      account_id: "old_acc_1",
      to_account_id: null,
      category_id: "old_cat_1",
      date: "2026-03-01",
      payee: `Merchant ${i}`,
      notes: "",
    }),
  );
  base.recurring_occurrences = [
    {
      id: "old_occ_1",
      recurring_id: "old_rec_1",
      occurrence_date: "2026-03-01",
      transaction_id: "old_tx_120",
    },
  ];
  const backup = createBackup(base, []);

  let seq = 0;
  const batchSizes: number[] = [];
  const mockBackend: RestoreBackend = {
    async save(_table, value) {
      return { ...value, id: `pb_${++seq}` };
    },
    async createMany(_table, values, progress) {
      for (let i = 0; i < values.length; i += IMPORT_BATCH_SIZE) {
        const chunk = values.slice(i, i + IMPORT_BATCH_SIZE);
        batchSizes.push(chunk.length);
        const created = chunk.map((v) => ({ ...v, id: `pb_${++seq}` }));
        progress(i + chunk.length, created);
      }
    },
  };

  const progressUpdates: number[] = [];
  const { ledger, result } = await executeRestore({
    backup,
    mode: "empty",
    existingLedger: emptyLedger,
    existingPresets: [],
    presetStore: {
      save: async () => ({ presets: [], replaced: false }),
    },
    backend: mockBackend,
    demo: false,
    demoId: () => "unused",
    onProgress: (done) => progressUpdates.push(done),
  });

  assert.equal(result.transactionsCreated, IMPORT_BATCH_SIZE + 25);
  assert.ok(batchSizes.includes(100));
  assert.ok(batchSizes.includes(25));
  assert.ok(progressUpdates.length > 0);
  // Occurrence at index 120 must point to the newly minted ID of old_tx_120
  assert.equal(
    ledger.recurring_occurrences![0].transaction_id,
    ledger.transactions[120].id,
  );
});

test("backup round-trips loan classification without changing history or tracking flags", () => {
  const ledger = sampleLedger();
  ledger.accounts[0] = { ...ledger.accounts[0], is_loan: true, off_budget: true };
  const backup = createBackup(ledger);
  const { backup: parsed } = parseAndValidateBackup(serializeBackup(backup));
  assert.equal(parsed.data.accounts[0].is_loan, true);
  assert.equal(parsed.data.accounts[0].off_budget, true);
  assert.deepEqual(parsed.data.transactions.map(({ id, account_id, to_account_id }) => [id, account_id, to_account_id]),
    ledger.transactions.map(({ id, account_id, to_account_id }) => [id, account_id, to_account_id]));
});

test("personal restore never chooses a same-named joint or peer account", async () => {
  const source = sampleLedger();
  const [first, second] = source.accounts;
  first.name = "Café";
  const existingLedger: Ledger = {
    ...emptyLedger,
    accounts: [
      { ...first, id: "joint", household_owned: true, household_id: "home" },
      { ...first, id: "peer", user_id: "elsewhere", household_id: "home" },
      { ...second, id: "mine", user_id: "viewer" },
    ],
  };
  let seq = 0;
  const { ledger, result } = await executeRestore({
    backup: createBackup(source),
    mode: "merge",
    existingLedger,
    existingPresets: [],
    presetStore: { save: async () => ({ presets: [], replaced: false }) },
    demo: true,
    demoId: () => `scoped_${++seq}`,
    viewerId: "viewer",
  });
  assert.equal(result.accountsCreated, 1);
  assert.equal(result.skipped.accounts, 1);
  const imported = ledger.accounts.find((a) => a.id.startsWith("scoped_"))!;
  assert.equal(imported.name, "Café");
  const transfer = ledger.transactions.find((t) => t.type === "transfer")!;
  assert.equal(transfer.account_id, imported.id);
  assert.equal(transfer.to_account_id, "mine");
});

test("restore preflight rejects joint, multi-owner, new and ambiguous duplicate accounts before writing", async () => {
  const source = sampleLedger();
  const [first, second] = source.accounts;
  first.name = "Café";
  const cases: [Ledger, Ledger, RegExp][] = [
    [
      { ...source, accounts: [{ ...first, household_id: "home" }, second] },
      emptyLedger,
      /shared with a household/,
    ],
    [
      { ...source, accounts: [{ ...first, household_owned: true, household_id: "home" }, second] },
      emptyLedger,
      /household-owned accounts/,
    ],
    [
      { ...source, accounts: [{ ...first, user_id: "owner-a" }, { ...second, user_id: "owner-b" }] },
      emptyLedger,
      /different owners/,
    ],
    [
      { ...source, accounts: [first, { ...second, name: " CAFE\u0301 " }] },
      emptyLedger,
      /nothing was imported/,
    ],
    [
      source,
      { ...emptyLedger, accounts: [{ ...first, id: "legacy-a" }, { ...first, id: "legacy-b" }] },
      /nothing was imported/,
    ],
    [
      source,
      { ...emptyLedger, accounts: [{ ...first, id: "wrong-kind", type: "credit_card" }] },
      /nothing was imported/,
    ],
  ];
  let writes = 0;
  const backend: RestoreBackend = {
    async save() { writes++; throw new Error("Unexpected write"); },
    async createMany() { writes++; throw new Error("Unexpected write"); },
  };
  for (const [input, existingLedger, expected] of cases) {
    const { backup } = parseAndValidateBackup(serializeBackup(createBackup(input)));
    await assert.rejects(
      () => executeRestore({
        backup,
        mode: "merge",
        existingLedger,
        existingPresets: [],
        presetStore: { async save() { writes++; return { presets: [], replaced: false }; } },
        demo: false,
        backend,
        demoId: () => "unused",
        viewerId: "viewer",
      }),
      expected,
    );
  }
  assert.equal(writes, 0);
});

test("restore fails before any writes for loans on old servers or mismatched accounts", async () => {
  const source = sampleLedger();
  const original = source.accounts[0];
  source.accounts.push(...Array.from({ length: IMPORT_BATCH_SIZE + 1 }, (_, i) => ({
    ...original, id: `ordinary-${i}`, name: `Ordinary ${i}`,
  })));
  source.accounts.push({ ...original, id: "loan-backup", name: "Car loan", is_loan: true });
  const backup = createBackup(source);
  let writes = 0;
  const backend: RestoreBackend = {
    async save() { writes++; throw new Error("Unexpected save"); },
    async createMany() { writes++; throw new Error("Unexpected create"); },
  };
  const params = {
    backup,
    mode: "merge" as const,
    existingPresets: [],
    presetStore: { async save() { writes++; return { presets: [], replaced: false }; } },
    demo: false,
    demoId: () => "unused",
    viewerId: "viewer",
  };
  await assert.rejects(executeRestore({ ...params, backend, existingLedger: emptyLedger }), /does not support loan classification/);
  await assert.rejects(executeRestore({
    ...params,
    backend: { ...backend, async supportsAccountLoanClassification() { return true; } },
    existingLedger: { ...emptyLedger, accounts: [{ ...original, id: "present", name: "Car loan" }] },
  }), /matches an account that is not classified as a loan/);
  assert.equal(writes, 0);
});

test("unsupported owned category backup never reaches portable restore writes", async () => {
  const ledger = sampleLedger();
  const original = createBackup(ledger);
  const category = { ...ledger.categories[0], household_owned: true, household_id: "home" };
  const expected = /cannot safely copy this household workspace/;
  assert.throws(() => createBackup({ ...ledger, categories: [category] }), expected);
  const hostile = { ...original, data: { ...original.data, categories: [category] } };
  assert.throws(() => parseAndValidateBackup(serializeBackup(hostile)), expected);
  const write = () => { throw new Error("unexpected write"); };
  const params = {
    mode: "merge" as const, existingPresets: [], existingLedger: emptyLedger,
    presetStore: { save: write }, demoId: write,
  };
  await assert.rejects(executeRestore({ ...params, backup: hostile, demo: true }), expected);
  await assert.rejects(executeRestore({
    ...params, backup: original, demo: true,
    existingLedger: { ...emptyLedger, categories: [category] },
  }), expected);
  await assert.rejects(executeRestore({
    ...params, backup: original, demo: false,
    backend: { save: write, createMany: write, canRoundTripPortableBackup: async () => false },
  }), expected);
});

test("portable format refuses a flagged household budget even if its category has no ownership flag", async () => {
  const source = sampleLedger();
  const backup = createBackup(source);
  const owned = { ...source.budgets?.[0]!, household_owned: true };
  const incompatible = { ...backup, data: { ...backup.data, budgets: [owned] } };
  const error = /cannot safely copy this household workspace/;
  assert.throws(() => createBackup({ ...source, budgets: [owned] }), error);
  assert.throws(() => parseAndValidateBackup(serializeBackup(incompatible)), error);
  const write = () => { throw new Error("unexpected write"); };
  await assert.rejects(executeRestore({
    backup: incompatible, mode: "merge", existingLedger: emptyLedger, existingPresets: [],
    presetStore: { save: write }, demo: true, demoId: write,
  }), error);
});

test("restore remaps captured alert references and nulls unknown ones", async () => {
  const base = sampleLedger();
  const alert = {
    source: "sms_native" as const,
    subject: "",
    raw_text: "Card purchase AED 12.50",
    parsed_type: "expense" as const,
    parsed_amount: 1250,
    parsed_date: "2026-03-01",
    parsed_payee: "Demo Store",
    parsed_notes: "",
    account_hint: "",
    status: "pending" as const,
    created_at_iso: "2026-03-01T10:00:00.000Z",
  };
  base.captured_alerts = [
    {
      ...alert,
      id: "old_alert_1",
      account_id: "old_acc_2",
      suggested_category_id: "old_cat_1",
      top_suggestions: [
        { category_id: "old_cat_1", name: "Groceries", confidence: 0.9 },
        { category_id: "gone_cat", name: "Gone", confidence: 0.1 },
      ],
    },
    {
      ...alert,
      id: "old_alert_2",
      account_id: "gone_acc",
      suggested_category_id: "gone_cat",
    },
  ];
  const { backup } = parseAndValidateBackup(
    serializeBackup(createBackup(base, [])),
  );
  let seq = 0;
  const created = new Map<string, Record<string, unknown>[]>();
  const saved: string[] = [];
  const mockBackend: RestoreBackend = {
    async save(table, value) {
      saved.push(table);
      return { ...value, id: `pb_${++seq}` };
    },
    async createMany(table, values, progress) {
      const records = values.map((v) => ({ ...v, id: `pb_${++seq}` }));
      created.set(table, [...(created.get(table) ?? []), ...records]);
      progress(records.length, records as never);
    },
  };
  const { ledger } = await executeRestore({
    backup,
    mode: "empty",
    existingLedger: emptyLedger,
    existingPresets: [],
    presetStore: { save: async () => ({ presets: [], replaced: false }) },
    backend: mockBackend,
    demo: false,
    demoId: () => "unused",
  });
  const accId = (name: string) => ledger.accounts.find((a) => a.name === name)!.id;
  const catId = ledger.categories.find((c) => c.name === "Groceries")!.id;
  const rows = created.get("captured_alerts")!;
  assert.equal(rows.length, 2, "alerts are created in one batch");
  assert.ok(!saved.includes("captured_alerts"));
  assert.equal(rows[0].account_id, accId("Liv Savings"));
  assert.equal(rows[0].suggested_category_id, catId);
  assert.deepEqual(rows[0].top_suggestions, [
    { category_id: catId, name: "Groceries", confidence: 0.9 },
  ]);
  assert.equal(rows[1].account_id, null);
  assert.equal(rows[1].suggested_category_id, null);
  assert.deepEqual(
    ledger.captured_alerts!.map((a) => a.id),
    rows.map((r) => r.id),
  );
});

test("backup validation rejects non-string alert references and drops malformed suggestions", () => {
  const base = sampleLedger();
  base.captured_alerts = [
    {
      id: "old_alert_1",
      source: "email",
      subject: "",
      raw_text: "",
      parsed_type: "expense",
      parsed_amount: 100,
      parsed_date: "2026-03-01",
      parsed_payee: "",
      parsed_notes: "",
      account_hint: "",
      status: "pending",
      created_at_iso: "2026-03-01T10:00:00.000Z",
      top_suggestions: [
        { category_id: "old_cat_1", name: "Groceries", confidence: 1 },
        { name: "No id" } as never,
      ],
    },
  ];
  const ok = parseAndValidateBackup(serializeBackup(createBackup(base, [])));
  assert.equal(ok.backup.data.captured_alerts![0].top_suggestions!.length, 1);
  const bad = createBackup(base, []);
  (bad.data.captured_alerts![0] as unknown as Record<string, unknown>).account_id = 7;
  assert.throws(
    () => parseAndValidateBackup(serializeBackup(bad)),
    /captured alert account_id/,
  );
});

test("executeRestore renames a duplicate category name instead of failing", async () => {
  const ledger = sampleLedger();
  ledger.categories[1] = { ...ledger.categories[1], name: ` ${ledger.categories[0].name.toUpperCase()} ` };
  const backup = createBackup(ledger, []);
  let seq = 0;
  const { ledger: restored } = await executeRestore({
    backup,
    mode: "empty",
    existingLedger: emptyLedger,
    existingPresets: [],
    presetStore: { save: async () => ({ presets: [], replaced: false }) },
    demo: true,
    demoId: () => `new_id_${++seq}`,
  });
  const names = restored.categories.map((c) => c.name);
  assert.deepEqual(names, [ledger.categories[0].name, `${ledger.categories[0].name.toUpperCase()} (2)`]);
});

test("merging the same backup again keeps a renamed duplicate category's id", async () => {
  const ledger = sampleLedger();
  ledger.categories[1] = { ...ledger.categories[1], name: ledger.categories[0].name };
  ledger.transactions = ledger.transactions.map((t, i) =>
    i === 1 ? { ...t, category_id: ledger.categories[1].id } : t,
  );
  const backup = createBackup(ledger, []);
  let seq = 0;
  const restore = (mode: "empty" | "merge", existingLedger: typeof emptyLedger) =>
    executeRestore({
      backup,
      mode,
      existingLedger,
      existingPresets: [],
      presetStore: { save: async () => ({ presets: [], replaced: false }) },
      demo: true,
      demoId: () => `new_id_${++seq}`,
    });
  const first = await restore("empty", emptyLedger);
  const again = await restore("merge", first.ledger);
  assert.equal(again.result.categoriesCreated, 0);
  assert.equal(again.result.skipped.categories, 2);
  assert.equal(again.result.transactionsCreated, 0);
  assert.equal(again.ledger.transactions.length, first.ledger.transactions.length);
});

test("a Zewar item keeps its link to Zewar through a backup", () => {
  const ledger: Ledger = {
    ...sampleLedger(),
    net_worth_items: [
      {
        id: "nw-zewar-etf",
        name: "Example World ETF",
        kind: "asset",
        category: "investment",
        current_value: 1_250_000,
        as_of_date: "2026-03-01",
        notes: "",
        color: "#1d5b48",
        emoji: "📈",
        zewar_id: "aaaaaaaa-0000-4000-8000-000000000001",
      },
    ],
    net_worth_snapshots: [
      { id: "nws-zewar", item_id: "nw-zewar-etf", value: 1_250_000, date: "2026-03-01", notes: "Initial valuation" },
    ],
  };
  const { backup } = parseAndValidateBackup(serializeBackup(createBackup(ledger, [], "2026-03-10T12:00:00.000Z")));
  assert.equal(backup.data.net_worth_items?.[0].zewar_id, "aaaaaaaa-0000-4000-8000-000000000001");
  const broken = createBackup(ledger, [], "2026-03-10T12:00:00.000Z");
  broken.data.net_worth_items![0].zewar_id = "not-a-zewar-id";
  assert.throws(() => parseAndValidateBackup(serializeBackup(broken)));
});
