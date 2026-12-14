import type {
  ImportBatch,
  ImportBatchSource,
  Ledger,
  Transaction,
} from "./domain";

/** cyrb53: a short, stable, non-cryptographic hash (only detects edits). */
function hash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** Everything a user can change on a transaction, except its manual position in the day. */
export function importFingerprint(t: Transaction): string {
  const v = (x: unknown) => (x == null ? "" : String(x));
  return hash(
    [
      t.type,
      t.amount,
      t.to_amount,
      t.account_id,
      t.to_account_id,
      t.category_id,
      t.date,
      t.payee,
      t.notes,
      (t.tags ?? []).join("\u0001"),
      JSON.stringify(t.splits ?? []),
      t.receipt,
      t.original_amount,
      t.original_currency,
      t.fx_rate,
      t.fx_status,
      t.share_household_id,
      t.share_amount,
    ]
      .map(v)
      .join("\u0000"),
  );
}

export function buildImportBatch(
  source: ImportBatchSource,
  created: Transaction[],
  stats: { excluded?: number; duplicates?: number } = {},
  now = new Date(),
): Omit<ImportBatch, "id"> {
  return {
    source,
    imported_at: now.toISOString(),
    included: created.length,
    excluded: Math.max(0, stats.excluded ?? 0),
    duplicates: Math.max(0, stats.duplicates ?? 0),
    fingerprints: Object.fromEntries(
      created.map((t) => [t.id, importFingerprint(t)]),
    ),
  };
}

export type ImportUndoReason =
  | "edited"
  | "transfer"
  | "split"
  | "shared"
  | "receipt"
  | "recurring"
  | "goal";

export interface ImportUndoPlan {
  /** Rows this batch created that are untouched and unlinked. */
  remove: Transaction[];
  /** Rows this batch created that stay, with the first reason found. */
  keep: { transaction: Transaction; reason: ImportUndoReason }[];
  /** Rows this batch created that no longer exist. */
  gone: number;
}

/**
 * Only rows the batch created are considered, and a row is removable only if
 * it still matches its import-time fingerprint and nothing else points at it.
 */
export function planImportUndo(ledger: Ledger, batch: ImportBatch): ImportUndoPlan {
  const byId = new Map(ledger.transactions.map((t) => [t.id, t] as const));
  const recurring = new Set(
    (ledger.recurring_occurrences ?? []).map((o) => o.transaction_id),
  );
  const goals = new Set(
    (ledger.goal_contributions ?? []).map((c) => c.transaction_id),
  );
  const plan: ImportUndoPlan = { remove: [], keep: [], gone: 0 };
  for (const [id, fingerprint] of Object.entries(batch.fingerprints ?? {})) {
    const t = byId.get(id);
    if (!t) {
      plan.gone++;
      continue;
    }
    const reason: ImportUndoReason | null =
      t.type === "transfer" || t.to_account_id
        ? "transfer"
        : t.splits?.length
          ? "split"
          : t.share_household_id
            ? "shared"
            : t.receipt
              ? "receipt"
              : recurring.has(id)
                ? "recurring"
                : goals.has(id)
                  ? "goal"
                  : importFingerprint(t) !== fingerprint
                    ? "edited"
                    : null;
    if (reason) plan.keep.push({ transaction: t, reason });
    else plan.remove.push(t);
  }
  return plan;
}
