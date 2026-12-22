// Pure helpers for the offline layer: what changed, how queued changes stack,
// and whether a queued edit clashes with an edit made elsewhere.

import type { SyncRow, SyncTombstone, Table } from "../backendTypes.ts";
import type { OutboxOp } from "./store.ts";

/** Tables kept on the device and synced by "what changed since". */
export const SYNC_TABLES = [
  "accounts",
  "categories",
  "transactions",
  "budgets",
  "rules",
  "user_settings",
] as const satisfies readonly Table[];
export type SyncTable = (typeof SYNC_TABLES)[number];

/** Tables whose changes can be made offline and queued. */
export const OFFLINE_WRITE_TABLES = new Set<Table>([
  "accounts",
  "categories",
  "transactions",
  "budgets",
  "rules",
]);

export function isSyncTable(table: string): table is SyncTable {
  return (SYNC_TABLES as readonly string[]).includes(table);
}

/** Fields the server owns; never part of a patch. */
const SERVER_FIELDS = new Set(["id", "user_id", "created", "updated"]);

/** Empty-ish values the server and the app write differently ("" vs null vs missing). */
function blank(v: unknown) {
  return v === undefined || v === null || v === "";
}

export function sameValue(a: unknown, b: unknown): boolean {
  if (blank(a) && blank(b)) return true;
  if (a === b) return true;
  if (typeof a === "object" || typeof b === "object") {
    return stableJson(a) === stableJson(b);
  }
  // 12 and "12" from a numeric column.
  if (typeof a === "number" || typeof b === "number") {
    return Number(a) === Number(b) && !blank(a) && !blank(b);
  }
  return false;
}

function stableJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(",")}]`;
  if (v && typeof v === "object") {
    const entries = Object.entries(v as Record<string, unknown>)
      .filter(([, x]) => x !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, x]) => `${JSON.stringify(k)}:${stableJson(x)}`).join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

/** The fields of `value` that differ from `base`. */
export function diffPatch(
  base: Record<string, unknown>,
  value: Record<string, unknown>,
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) {
    if (SERVER_FIELDS.has(key) || v === undefined) continue;
    if (!sameValue(base[key], v)) patch[key] = v;
  }
  return patch;
}

/**
 * Add a change to the queue, folding it into an earlier queued change to the
 * same row so the server sees one insert, one update or one delete per row.
 * Returns the ops to keep (in order) and the op to add, if any.
 */
export function coalesce(
  queued: OutboxOp[],
  next: OutboxOp,
): { replace: OutboxOp[]; remove: number[]; add: OutboxOp | null } {
  const earlier = queued.filter(
    (op) => op.table === next.table && op.id === next.id && op.status === "pending",
  );
  const last = earlier[earlier.length - 1];
  if (!last) return { replace: [], remove: [], add: next };
  if (last.kind === "insert") {
    if (next.kind === "update") {
      return {
        replace: [{ ...last, patch: { ...last.patch, ...next.patch } }],
        remove: [],
        add: null,
      };
    }
    if (next.kind === "delete") {
      // Made and removed offline: the server never needs to hear about it.
      return { replace: [], remove: [last.seq!], add: null };
    }
  }
  if (last.kind === "update") {
    if (next.kind === "update") {
      return {
        replace: [{ ...last, patch: { ...last.patch, ...next.patch } }],
        remove: [],
        add: null,
      };
    }
    if (next.kind === "delete") {
      return {
        replace: [],
        remove: [last.seq!],
        add: { ...next, base: last.base ?? next.base },
      };
    }
  }
  return { replace: [], remove: [], add: next };
}

/** The rows the person sees: the server copy with their queued changes on top. */
export function overlay(
  table: Table,
  rows: SyncRow[],
  ops: OutboxOp[],
  userId: string,
): SyncRow[] {
  const relevant = ops.filter((op) => op.table === table);
  if (!relevant.length) return rows;
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const op of relevant) {
    if (op.kind === "delete") byId.delete(op.id);
    else if (op.kind === "insert") {
      byId.set(op.id, { user_id: userId, ...op.patch, id: op.id } as SyncRow);
    } else {
      const current = byId.get(op.id) ?? op.base;
      if (current) byId.set(op.id, { ...current, ...op.patch, id: op.id });
    }
  }
  return [...byId.values()];
}

export type MergeDecision =
  | { kind: "apply"; patch: Record<string, unknown>; expected: string }
  | { kind: "noop" }
  | { kind: "conflict"; fields: string[]; theirs: SyncRow | null };

/**
 * Decide what to do with a queued edit now that we can see the server row.
 * Edits that touch different fields both survive; the same field changed to
 * different values on both sides is a clash for the person to settle.
 */
export function decideUpdate(op: OutboxOp, server: SyncRow | null): MergeDecision {
  const patch = op.patch ?? {};
  if (!server) return { kind: "conflict", fields: [], theirs: null };
  const base = op.base;
  if (!base || !server.updated || base.updated === server.updated) {
    if (!Object.keys(patch).length) return { kind: "noop" };
    return { kind: "apply", patch, expected: String(server.updated ?? "") };
  }
  const clashes: string[] = [];
  const remaining: Record<string, unknown> = {};
  for (const [key, mine] of Object.entries(patch)) {
    const theirsChanged = !sameValue(server[key], base[key]);
    if (!theirsChanged) remaining[key] = mine;
    else if (!sameValue(server[key], mine)) clashes.push(key);
    // Both sides made the same change: nothing left to send for this field.
  }
  if (clashes.length) return { kind: "conflict", fields: clashes, theirs: server };
  if (!Object.keys(remaining).length) return { kind: "noop" };
  return { kind: "apply", patch: remaining, expected: String(server.updated) };
}

/** Whether a queued delete may go ahead. */
export function decideDelete(op: OutboxOp, server: SyncRow | null):
  | { kind: "gone" }
  | { kind: "apply"; expected: string | null }
  | { kind: "conflict"; theirs: SyncRow } {
  if (!server) return { kind: "gone" };
  if (!op.base?.updated || !server.updated || op.base.updated === server.updated) {
    return { kind: "apply", expected: server.updated ?? null };
  }
  return { kind: "conflict", theirs: server };
}

/** Newest `updated` among rows, for the next "changed since" read. */
export function newestUpdated(rows: SyncRow[], current: string | null = null): string | null {
  let best = current;
  for (const r of rows) {
    if (typeof r.updated === "string" && (!best || Date.parse(r.updated) > Date.parse(best))) {
      best = r.updated;
    }
  }
  return best;
}

/** Re-read a little before the cursor, since a slow commit can land with an older time. */
export const CURSOR_OVERLAP_MS = 2 * 60_000;

export function sinceWithOverlap(cursor: string | null): string {
  if (!cursor) return new Date(0).toISOString();
  const t = Date.parse(cursor);
  return new Date((Number.isFinite(t) ? t : 0) - CURSOR_OVERLAP_MS).toISOString();
}

export function groupTombstones(list: SyncTombstone[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const t of list) {
    const table = t.table_name.replace(/^qadr_/, "");
    const ids = out.get(table) ?? [];
    ids.push(t.row_id);
    out.set(table, ids);
  }
  return out;
}

export function newestTombstone(list: SyncTombstone[], current: string | null): string | null {
  let best = current;
  for (const t of list) {
    if (!best || Date.parse(t.deleted_at) > Date.parse(best)) best = t.deleted_at;
  }
  return best;
}
