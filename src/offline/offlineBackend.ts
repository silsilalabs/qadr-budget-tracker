// Wraps the Supabase client so the app keeps working without a connection.
//
// - The core workspace (accounts, categories, transactions, budgets, rules,
//   settings) is stored on the device. After the first download, opening the
//   app reads the device copy straight away and then fetches only rows that
//   changed (and ids the server says were deleted).
// - Adding, editing and deleting those records works offline: changes wait in
//   an outbox and are sent in order when the connection is back. A queued edit
//   is merged with edits made elsewhere unless both changed the same field to
//   different values; those clashes wait for the person to pick a side.
// - Other reads (households, alerts, sections) keep their last answer, so
//   pages still open offline. Other writes still need a connection.

import {
  NetworkError,
  isNetworkError,
  normalizeRecord,
  type QadrBackend,
  type RecordTypes,
  type Session,
  type StorageLike,
  type SyncRow,
  type SyncSource,
  type Table,
  type WorkspaceCoreProgress,
} from "../backendTypes.ts";
import { defaultUserSettings, type Ledger, type Transaction } from "../domain.ts";
import {
  IndexedDbOfflineStore,
  MemoryOfflineStore,
  offlineDbName,
  type OfflineStore,
  type OutboxOp,
} from "./store.ts";
import {
  OFFLINE_WRITE_TABLES,
  SYNC_TABLES,
  coalesce,
  decideDelete,
  decideUpdate,
  diffPatch,
  groupTombstones,
  isSyncTable,
  newestTombstone,
  newestUpdated,
  overlay,
  sinceWithOverlap,
  type SyncTable,
} from "./sync.ts";

/** Bump to make every device download its copy again (e.g. after a shape change). */
const CORE_VERSION = 1;
/** A "changed since" read this long means it's quicker to read the table again. */
const DELTA_LIMIT = 5000;
/** Rows per "changed since" page, at or under Supabase's default response cap. */
const DELTA_PAGE = 1000;
/** How often to compare ids with the server, which also finds rows newly shared with you. */
const RECONCILE_EVERY_MS = 24 * 60 * 60_000;
/** Don't re-read the same unchanged answer more often than this. */
const REVALIDATE_MS = 20_000;
const SESSION_KEY = "sifr.offline.session.v1";

export type SyncStatus = {
  /** False while the device has no connection. */
  online: boolean;
  /** True while changes are being sent or fetched. */
  syncing: boolean;
  /** Changes waiting to be sent. */
  pending: number;
  conflicts: OutboxOp[];
  failed: OutboxOp[];
  /** True once this device holds a copy of the workspace. */
  hasLocalCopy: boolean;
  /** When the device last finished a sync with the server (ms). */
  lastSyncedAt: number | null;
  /** True when the app opened from the saved sign-in without reaching the server. */
  offlineSession: boolean;
};

const EMPTY_STATUS: SyncStatus = {
  online: true,
  syncing: false,
  pending: 0,
  conflicts: [],
  failed: [],
  hasLocalCopy: false,
  lastSyncedAt: null,
  offlineSession: false,
};

type Meta = {
  cursors: Partial<Record<SyncTable, string | null>>;
  tombstoneCursor: string | null;
  /** null when the server has no tombstone table yet. */
  tombstones: boolean;
  lastReconcile: number;
  lastSync: number | null;
};

/** Reads served from the last answer while offline (and instantly on first open). */
const CACHED_READS = new Set<string>([
  "loadWorkspaceSection",
  "loadHouseholds",
  "loadSharedExpenses",
  "loadCapturedAlerts",
  "loadOwnedCategories",
  "loadNetWorthPlanning",
  "loadUserProfile",
  "loadNotificationPrefs",
  "loadPushSubscriptions",
  "loadCaptureToken",
  "loadLearnedTemplates",
  "loadEncryptedSmsClusters",
  "listCsvPresets",
  "list",
]);

/** Calls that neither read data nor change it. */
const PASS_THROUGH = new Set<string>([
  "subscribe",
  "googleEnabled",
  "signInWithGoogle",
  "signIn",
  "signUp",
  "requestOtp",
  "verifyMfaOtp",
  "verifyMfaTotp",
  "requestPasswordReset",
  "confirmPasswordReset",
  "requestVerification",
  "confirmVerification",
  "getReceiptBlob",
  "getReceiptBlobUrl",
  "probeCollection",
  "load",
  "hasCapturedAlertHash",
  "completeAuthRedirect",
  "syncSessionFromStorage",
  "supportsRecurringTransfers",
  "supportsLoanExpenseHistory",
  "supportsAccountLoanClassification",
]);

function sameStatusValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
  }
  return false;
}

function browserOnline() {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

export type OfflineEngineOptions = {
  storage?: StorageLike;
  /** Store factory; tests pass a memory store. */
  openStore?: (userId: string) => OfflineStore;
  isOnline?: () => boolean;
  newId?: () => string;
};

export class OfflineEngine {
  private store: OfflineStore | null = null;
  private userId: string | null = null;
  private mem = new Map<SyncTable, Map<string, SyncRow>>();
  private meta: Meta | null = null;
  private ops: OutboxOp[] = [];
  private status: SyncStatus = { ...EMPTY_STATUS, online: browserOnline() };
  private statusListeners = new Set<() => void>();
  private changeListeners = new Set<() => void>();
  private syncRun: Promise<void> | null = null;
  /** The outbox change being sent right now. */
  private inFlight: number | null = null;
  private syncAgain = false;
  private dirty = false;
  private served = new Set<string>();
  private revalidatedAt = new Map<string, number>();
  private emitTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly openStore: (userId: string) => OfflineStore;
  readonly isOnline: () => boolean;
  private readonly newId: () => string;

  private readonly inner: QadrBackend & SyncSource;
  private readonly options: OfflineEngineOptions;

  constructor(inner: QadrBackend & SyncSource, options: OfflineEngineOptions = {}) {
    this.inner = inner;
    this.options = options;
    this.openStore =
      options.openStore ??
      ((userId) =>
        IndexedDbOfflineStore.available()
          ? new IndexedDbOfflineStore(offlineDbName(userId))
          : new MemoryOfflineStore());
    this.isOnline = options.isOnline ?? browserOnline;
    this.newId = options.newId ?? (() => crypto.randomUUID());
  }

  // ---- Status for the UI ----------------------------------------------------

  getStatus = () => this.status;
  subscribeStatus = (listener: () => void) => {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  };
  /** Fires after the device copy changed because of the server (or a resolved clash). */
  onChange(listener: () => void) {
    this.changeListeners.add(listener);
    return () => {
      this.changeListeners.delete(listener);
    };
  }
  private setStatus(patch: Partial<SyncStatus>) {
    // Skip a patch that changes nothing, so the app doesn't re-render (and
    // pages don't flicker) for every unchanged status report during a sync.
    const current = this.status as Record<string, unknown>;
    const same = Object.entries(patch).every(([k, v]) => sameStatusValue(current[k], v));
    if (same) return;
    this.status = { ...this.status, ...patch };
    for (const l of this.statusListeners) l();
  }
  private refreshOpStatus() {
    this.setStatus({
      pending: this.ops.filter((o) => o.status === "pending").length,
      conflicts: this.ops.filter((o) => o.status === "conflict"),
      failed: this.ops.filter((o) => o.status === "failed"),
    });
  }
  private emitChange() {
    if (this.emitTimer) clearTimeout(this.emitTimer);
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null;
      for (const l of this.changeListeners) l();
    }, 250);
  }
  setOnline(online: boolean) {
    if (online === this.status.online) return;
    this.setStatus({ online });
    if (online) void this.sync();
  }

  // ---- Session ----------------------------------------------------------------

  rememberSession(session: Session | null) {
    try {
      if (session) {
        this.options.storage?.setItem(
          SESSION_KEY,
          JSON.stringify({ token: session.token, user: session.user }),
        );
      }
    } catch {
      /* Storage full or blocked: the app just can't open offline. */
    }
  }
  savedSession(): Session | null {
    try {
      const raw = this.options.storage?.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Session;
      return parsed?.user?.id ? parsed : null;
    } catch {
      return null;
    }
  }
  forgetSavedSession() {
    try {
      this.options.storage?.removeItem(SESSION_KEY);
    } catch {
      /* ignore */
    }
  }
  markOfflineSession(value: boolean) {
    this.setStatus({ offlineSession: value });
  }

  // ---- Opening the device copy -------------------------------------------------

  private async bind(userId: string) {
    if (this.userId === userId && this.store) return this.store;
    this.userId = userId;
    this.store = this.openStore(userId);
    this.mem.clear();
    this.meta = null;
    this.served.clear();
    this.revalidatedAt.clear();
    try {
      this.ops = await this.store.listOps();
    } catch {
      // IndexedDB refused (private mode, quota): fall back to memory only.
      this.store = new MemoryOfflineStore();
      this.ops = [];
    }
    this.refreshOpStatus();
    void (typeof navigator !== "undefined" ? navigator.storage?.persist?.() : undefined)?.catch?.(
      () => {},
    );
    return this.store;
  }

  /** Forget the device copy when signing out, unless changes still wait to be sent. */
  async signOut() {
    const store = this.store;
    const keep = this.ops.some((o) => o.status !== "failed");
    this.store = null;
    this.userId = null;
    this.mem.clear();
    this.meta = null;
    this.ops = [];
    this.served.clear();
    this.setStatus({ ...EMPTY_STATUS, online: this.isOnline() });
    this.forgetSavedSession();
    if (store && !keep) await store.destroy().catch(() => {});
  }

  private sessionUser() {
    if (!this.userId) throw new Error("Please sign in.");
    return this.userId;
  }

  private async loadMem(store: OfflineStore) {
    if (this.mem.size) return;
    const tables = await Promise.all(SYNC_TABLES.map((t) => store.getRows(t)));
    SYNC_TABLES.forEach((t, i) => this.mem.set(t, new Map(tables[i].map((r) => [r.id, r]))));
  }

  private table(t: SyncTable) {
    let m = this.mem.get(t);
    if (!m) this.mem.set(t, (m = new Map()));
    return m;
  }

  private async saveMeta() {
    if (this.store && this.meta) await this.store.setMeta("core", this.meta);
  }

  /** The workspace as the person should see it: device copy plus their queued changes. */
  private ledgerFromMem(): Ledger {
    const userId = this.sessionUser();
    const rows = (t: SyncTable) =>
      overlay(t, [...this.table(t).values()], this.ops, userId).map((r) =>
        normalizeRecord(t, r as unknown as RecordTypes[typeof t]),
      );
    const settings = rows("user_settings")[0];
    return {
      accounts: rows("accounts") as unknown as Ledger["accounts"],
      categories: rows("categories") as unknown as Ledger["categories"],
      transactions: rows("transactions") as unknown as Ledger["transactions"],
      budgets: rows("budgets") as unknown as Ledger["budgets"],
      rules: rows("rules") as unknown as Ledger["rules"],
      user_settings: settings
        ? (settings as unknown as Ledger["user_settings"])
        : { ...defaultUserSettings },
    };
  }

  async loadCore(
    userId: string,
    onProgress?: (progress: WorkspaceCoreProgress) => void,
  ): Promise<Ledger> {
    const store = await this.bind(userId);
    const meta = await store.getMeta<Meta & { version?: number }>("core").catch(() => undefined);
    if (meta && meta.version === CORE_VERSION) {
      this.meta = meta;
      await this.loadMem(store);
      this.setStatus({ hasLocalCopy: true, lastSyncedAt: meta.lastSync });
      if (this.isOnline()) {
        // Other writes (imports, bulk edits, RPCs) changed rows this copy hasn't seen:
        // fetch those first so a reload doesn't flash old values.
        if (this.dirty) await this.sync().catch(() => {});
        else void this.sync();
      }
      return this.ledgerFromMem();
    }
    if (!this.isOnline()) {
      throw new NetworkError(
        "You're offline and this device doesn't have a copy of your data yet. Connect once to download it.",
      );
    }
    await this.fullDownload(store, onProgress);
    return this.ledgerFromMem();
  }

  private async fullDownload(
    store: OfflineStore,
    onProgress?: (progress: WorkspaceCoreProgress) => void,
  ) {
    this.setStatus({ syncing: true });
    try {
      // Read the tombstone mark first so deletions during the download aren't missed.
      const tombstoneCursor = await this.inner.syncLatestTombstone().catch(() => null);
      const tombstones = await this.inner
        .syncTombstones(new Date().toISOString())
        .then((r) => r !== null)
        .catch(() => false);
      const ledger = this.inner.loadWorkspaceCore
        ? await this.inner.loadWorkspaceCore(onProgress)
        : await this.inner.load();
      const cursors: Meta["cursors"] = {};
      for (const t of SYNC_TABLES) {
        const rows = rowsOf(ledger, t);
        this.mem.set(t, new Map(rows.map((r) => [r.id, r])));
        await store.replaceTable(t, rows);
        cursors[t] = newestUpdated(rows);
      }
      const now = Date.now();
      this.meta = {
        cursors,
        tombstoneCursor,
        tombstones,
        lastReconcile: now,
        lastSync: now,
      };
      await store.setMeta("core", { ...this.meta, version: CORE_VERSION });
      this.dirty = false;
      this.setStatus({ hasLocalCopy: true, lastSyncedAt: now });
    } finally {
      this.setStatus({ syncing: false });
    }
  }

  /** Throw the device copy away and download everything again. */
  async redownload() {
    if (!this.store || !this.userId) return;
    if (!this.isOnline()) throw new NetworkError("Connect to download your data again.");
    await this.sync().catch(() => {});
    this.mem.clear();
    await this.fullDownload(this.store);
    this.emitChange();
  }

  // ---- Sync ------------------------------------------------------------------

  /** Send queued changes, then fetch what changed. One run at a time. */
  sync(): Promise<void> {
    if (!this.store || !this.meta) return Promise.resolve();
    if (this.syncRun) {
      this.syncAgain = true;
      return this.syncRun;
    }
    const run = async () => {
      this.setStatus({ syncing: true });
      try {
        do {
          this.syncAgain = false;
          await this.withLock(() => this.flush());
          await this.pull();
        } while (this.syncAgain && this.isOnline());
        const now = Date.now();
        if (this.meta) {
          this.meta.lastSync = now;
          await this.store?.setMeta("core", { ...this.meta, version: CORE_VERSION });
        }
        this.setStatus({ lastSyncedAt: now, online: true });
      } catch (e) {
        if (isNetworkError(e)) this.setStatus({ online: false });
        throw e;
      } finally {
        this.setStatus({ syncing: false });
        this.syncRun = null;
      }
    };
    this.syncRun = run();
    this.syncRun.catch(() => {});
    return this.syncRun;
  }

  private async withLock<T>(fn: () => Promise<T>): Promise<T> {
    const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
    if (!locks?.request || !this.userId) return fn();
    return locks.request(`sifr-outbox-${this.userId}`, fn) as Promise<T>;
  }

  private async putRow(table: SyncTable, row: SyncRow) {
    this.table(table).set(row.id, row);
    await this.store?.putRows(table, [row]);
  }
  private async dropRows(table: SyncTable, ids: string[]) {
    const m = this.table(table);
    for (const id of ids) m.delete(id);
    await this.store?.deleteRows(table, ids);
  }

  /**
   * Drop a sent change. Later changes to the same row were made on top of it,
   * so their starting point becomes the row the server now holds.
   */
  private async finishOp(op: OutboxOp, stored?: SyncRow | null) {
    this.ops = this.ops.filter((o) => o.seq !== op.seq);
    await this.store?.removeOp(op.seq!);
    if (!stored) return;
    for (const later of this.ops) {
      if (later.table === op.table && later.id === op.id && later.status === "pending") {
        await this.markOp(later, { base: stored });
      }
    }
  }
  private async markOp(op: OutboxOp, patch: Partial<OutboxOp>) {
    const next = { ...op, ...patch };
    this.ops = this.ops.map((o) => (o.seq === op.seq ? next : o));
    await this.store?.putOp(next);
  }

  private async flush() {
    if (!this.store) return;
    this.ops = await this.store.listOps();
    const blocked = new Set<string>();
    let changed = false;
    for (const seq of this.ops.map((o) => o.seq!)) {
      // Read the op afresh: an edit made since the loop started may have folded into it.
      const op = this.ops.find((o) => o.seq === seq);
      if (!op) continue;
      const key = `${op.table}:${op.id}`;
      if (op.status !== "pending") {
        blocked.add(key);
        continue;
      }
      // A later change to a row waits behind that row's unsettled clash.
      if (blocked.has(key)) continue;
      const table = op.table as SyncTable;
      this.inFlight = seq;
      try {
        if (op.kind === "insert") {
          const row = await this.inner.syncInsert(op.table, op.id, op.patch ?? {});
          await this.putRow(table, row);
          await this.finishOp(op, row);
        } else if (op.kind === "update") {
          await this.flushUpdate(op, table);
        } else {
          await this.flushDelete(op, table);
        }
        changed = true;
      } catch (e) {
        if (isNetworkError(e)) {
          this.refreshOpStatus();
          throw e;
        }
        await this.markOp(op, {
          status: "failed",
          error: e instanceof Error ? e.message : String(e),
        });
        blocked.add(key);
      } finally {
        this.inFlight = null;
      }
      this.refreshOpStatus();
    }
    this.refreshOpStatus();
    if (changed) this.emitChange();
  }

  private async flushUpdate(op: OutboxOp, table: SyncTable) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const [server] = await this.inner.syncRowsById(op.table, [op.id]);
      const decision = decideUpdate(op, server ?? null);
      if (decision.kind === "conflict") {
        if (server) await this.putRow(table, server);
        await this.markOp(op, {
          status: "conflict",
          theirs: decision.theirs,
          conflictFields: decision.fields,
        });
        return;
      }
      if (decision.kind === "noop") {
        if (server) await this.putRow(table, server);
        await this.finishOp(op, server ?? null);
        return;
      }
      const row = await this.inner.syncUpdateIfUnchanged(
        op.table,
        op.id,
        decision.patch,
        decision.expected,
      );
      if (row) {
        await this.putRow(table, row);
        await this.finishOp(op, row);
        return;
      }
      // Someone saved in between: look again.
    }
    throw new Error("This record keeps changing on another device. Try again shortly.");
  }

  private async flushDelete(op: OutboxOp, table: SyncTable) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const [server] = await this.inner.syncRowsById(op.table, [op.id]);
      const decision = decideDelete(op, server ?? null);
      if (decision.kind === "gone") {
        await this.dropRows(table, [op.id]);
        await this.finishOp(op);
        return;
      }
      if (decision.kind === "conflict") {
        await this.putRow(table, decision.theirs);
        await this.markOp(op, { status: "conflict", theirs: decision.theirs, conflictFields: [] });
        return;
      }
      if (await this.inner.syncDeleteIfUnchanged(op.table, op.id, decision.expected)) {
        await this.dropRows(table, [op.id]);
        await this.finishOp(op);
        return;
      }
    }
    throw new Error("This record keeps changing on another device. Try again shortly.");
  }

  private async pull() {
    const meta = this.meta;
    if (!meta || !this.store) return;
    let changed = false;
    // Tombstones are kept 90 days; a device away longer compares ids instead.
    const awayTooLong = meta.lastSync !== null && Date.now() - meta.lastSync > 80 * 24 * 60 * 60_000;
    let reconcile =
      !meta.tombstones || awayTooLong || Date.now() - meta.lastReconcile > RECONCILE_EVERY_MS;
    await Promise.all(
      SYNC_TABLES.map(async (t) => {
        const local = this.table(t);
        let rows = await this.changedRows(t, sinceWithOverlap(meta.cursors[t] ?? null));
        if (rows === null) {
          rows = await this.inner.syncAllRows(t);
          const fresh = new Map(rows.map((r) => [r.id, r]));
          const pendingInserts = new Set(this.ops.filter((o) => o.table === t && o.kind === "insert").map((o) => o.id));
          const gone = [...local.keys()].filter((id) => !fresh.has(id) && !pendingInserts.has(id));
          if (gone.length) await this.dropRows(t, gone);
          changed = true;
        }
        const updates = rows.filter((r) => local.get(r.id)?.updated !== r.updated);
        // A new account may be one just shared with you: its older history
        // has old timestamps, so compare ids to pick it up.
        if (t === "accounts" && updates.some((r) => !local.has(r.id))) reconcile = true;
        if (updates.length) {
          for (const r of updates) local.set(r.id, r);
          await this.store!.putRows(t, updates);
          changed = true;
        }
        meta.cursors[t] = newestUpdated(rows, meta.cursors[t] ?? null);
      }),
    );
    if (meta.tombstones) {
      const list = await this.inner.syncTombstones(sinceWithOverlap(meta.tombstoneCursor));
      if (list === null) {
        meta.tombstones = false;
        reconcile = true;
      } else {
        for (const [table, ids] of groupTombstones(list)) {
          if (!isSyncTable(table)) continue;
          const present = ids.filter((id) => this.table(table).has(id));
          if (present.length) {
            await this.dropRows(table, present);
            changed = true;
          }
        }
        meta.tombstoneCursor = newestTombstone(list, meta.tombstoneCursor);
      }
    } else {
      // The server may have gained the tombstone table since.
      const probe = await this.inner.syncTombstones(new Date().toISOString()).catch(() => null);
      if (probe !== null) {
        meta.tombstones = true;
        meta.tombstoneCursor = await this.inner.syncLatestTombstone().catch(() => null);
      }
    }
    if (reconcile) {
      if (await this.reconcile()) changed = true;
      meta.lastReconcile = Date.now();
    }
    this.dirty = false;
    await this.saveMeta();
    if (changed) this.emitChange();
  }

  /**
   * Rows changed since `since`, page by page on (updated, id) so a server row
   * cap or many rows sharing one timestamp can't stall the read. null when there
   * are so many that reading the whole table is cheaper.
   */
  private async changedRows(t: SyncTable, since: string): Promise<SyncRow[] | null> {
    const out: SyncRow[] = [];
    let after: { updated: string; id: string } | undefined;
    for (;;) {
      const page = await this.inner.syncChangedRows(t, since, DELTA_PAGE, after);
      out.push(...page);
      if (!page.length || out.length >= DELTA_LIMIT) break;
      const last = page[page.length - 1];
      if (!last.updated) break;
      after = { updated: last.updated, id: last.id };
    }
    return out.length >= DELTA_LIMIT ? null : out;
  }

  /** Compare ids with the server: drop rows deleted there, fetch rows we're missing. */
  private async reconcile(): Promise<boolean> {
    let changed = false;
    for (const t of SYNC_TABLES) {
      const local = this.table(t);
      const ids = new Set(await this.inner.syncIds(t));
      const pendingInserts = new Set(this.ops.filter((o) => o.table === t && o.kind === "insert").map((o) => o.id));
      const gone = [...local.keys()].filter((id) => !ids.has(id) && !pendingInserts.has(id));
      const missing = [...ids].filter((id) => !local.has(id));
      if (gone.length) {
        await this.dropRows(t, gone);
        changed = true;
      }
      if (missing.length) {
        const rows = await this.inner.syncRowsById(t, missing);
        for (const r of rows) local.set(r.id, r);
        await this.store?.putRows(t, rows);
        changed = true;
      }
    }
    return changed;
  }

  /** Another kind of write happened: the copy needs a look at the server soon. */
  markDirty() {
    this.dirty = true;
    if (this.isOnline()) {
      setTimeout(() => void this.sync().catch(() => {}), 800);
    }
  }

  // ---- Writes ------------------------------------------------------------------

  /** Whether this write should go to the outbox rather than straight to the server. */
  private shouldQueue() {
    return !this.isOnline() || this.ops.some((o) => o.status === "pending");
  }

  canQueue(table: Table) {
    return OFFLINE_WRITE_TABLES.has(table) && Boolean(this.store && this.meta);
  }

  private visibleRow(table: SyncTable, id: string): SyncRow | undefined {
    const base = this.table(table).get(id);
    const rows = overlay(table, base ? [base] : [], this.ops.filter((o) => o.id === id), this.userId!);
    return rows.find((r) => r.id === id);
  }

  private async enqueue(op: OutboxOp) {
    const store = this.store!;
    // Never fold into the change being sent right now: its result would drop the new edit.
    const plan = coalesce(this.ops.filter((o) => o.seq !== this.inFlight), op);
    for (const r of plan.replace) await store.putOp(r);
    for (const seq of plan.remove) await store.removeOp(seq);
    if (plan.add) await store.addOp(plan.add);
    this.ops = await store.listOps();
    this.refreshOpStatus();
    if (this.isOnline()) void this.sync().catch(() => {});
  }

  async save(table: Table, value: Record<string, unknown>, id?: string): Promise<SyncRow> {
    const t = table as SyncTable;
    // One id for the record however many tries it takes, so a retry after a
    // lost response finds the first attempt instead of adding a second copy.
    const newId = id ? undefined : this.newId();
    if (!this.shouldQueue()) {
      try {
        const row = id
          ? ((await this.inner.save(table, value, id)) as unknown as SyncRow)
          : await this.inner.syncInsert(table, newId!, value);
        await this.putRow(t, row);
        return row;
      } catch (e) {
        if (!isNetworkError(e)) throw e;
        this.setStatus({ online: false });
      }
    }
    return this.queueSave(t, value, id, newId);
  }

  private async queueSave(
    table: SyncTable,
    value: Record<string, unknown>,
    id?: string,
    insertId?: string,
  ) {
    const createdAt = new Date().toISOString();
    if (!id) {
      const newId = insertId ?? this.newId();
      const patch = { ...value };
      delete patch.id;
      delete patch.created;
      delete patch.updated;
      await this.enqueue({ table, kind: "insert", id: newId, patch, createdAt, status: "pending" });
      return normalizeRecord(table, { ...patch, id: newId, user_id: this.userId } as never) as unknown as SyncRow;
    }
    const visible = this.visibleRow(table, id);
    if (!visible) throw new Error("This record isn't on this device. Reconnect and try again.");
    const patch = diffPatch(visible, value);
    if (Object.keys(patch).length) {
      await this.enqueue({
        table,
        kind: "update",
        id,
        patch,
        base: this.table(table).get(id) ?? null,
        createdAt,
        status: "pending",
      });
    }
    return normalizeRecord(table, { ...visible, ...patch } as never) as unknown as SyncRow;
  }

  async saveTransaction(
    value: Record<string, unknown>,
    id: string | undefined,
    receiptFile: File | null | undefined,
    removeReceipt: boolean | undefined,
  ): Promise<Transaction> {
    // Without a file, a transaction saves like any other record (client id, queued on failure).
    if (!receiptFile && !removeReceipt) {
      return (await this.save("transactions", value, id)) as unknown as Transaction;
    }
    try {
      const row = await this.inner.saveTransactionWithReceipt(value, id, receiptFile, removeReceipt);
      await this.putRow("transactions", row as unknown as SyncRow);
      return row;
    } catch (e) {
      if (!isNetworkError(e)) throw e;
      throw new NetworkError("Receipts need a connection. Save without the receipt, or try again online.");
    }
  }


  async remove(table: Table, id: string) {
    const t = table as SyncTable;
    if (!this.shouldQueue()) {
      try {
        await this.inner.remove(table, id);
        await this.dropRows(t, [id]);
        return;
      } catch (e) {
        if (!isNetworkError(e)) throw e;
        this.setStatus({ online: false });
      }
    }
    await this.enqueue({
      table,
      kind: "delete",
      id,
      base: this.table(t).get(id) ?? null,
      createdAt: new Date().toISOString(),
      status: "pending",
    });
  }

  async removeMany(table: Table, ids: string[], progress?: (deleted: string[]) => void) {
    const t = table as SyncTable;
    if (!this.shouldQueue()) {
      const done: string[] = [];
      try {
        await this.inner.removeMany(table, ids, (deleted) => {
          done.push(...deleted);
          progress?.(deleted);
        });
        await this.dropRows(t, ids);
        return;
      } catch (e) {
        if (done.length) await this.dropRows(t, done);
        if (!isNetworkError(e)) throw e;
        this.setStatus({ online: false });
        ids = ids.filter((id) => !done.includes(id));
      }
    }
    for (const id of ids) {
      await this.enqueue({
        table,
        kind: "delete",
        id,
        base: this.table(t).get(id) ?? null,
        createdAt: new Date().toISOString(),
        status: "pending",
      });
    }
    progress?.(ids);
  }

  // ---- Settling clashes and failures ----------------------------------------

  async resolve(seq: number, choice: "mine" | "theirs") {
    const op = this.ops.find((o) => o.seq === seq);
    if (!op || !this.store) return;
    const table = op.table as SyncTable;
    if (choice === "theirs") {
      if (op.theirs) await this.putRow(table, op.theirs);
      else await this.dropRows(table, [op.id]);
      await this.finishOp(op);
    } else if (op.kind === "update" && !op.theirs) {
      // Deleted elsewhere, but the person wants their version: add it back.
      const row = { ...(op.base ?? {}), ...op.patch } as Record<string, unknown>;
      delete row.id;
      delete row.created;
      delete row.updated;
      await this.markOp(op, {
        kind: "insert",
        patch: row,
        base: null,
        theirs: undefined,
        conflictFields: undefined,
        status: "pending",
      });
    } else {
      await this.markOp(op, {
        base: op.theirs ?? op.base,
        theirs: undefined,
        conflictFields: undefined,
        status: "pending",
      });
    }
    this.refreshOpStatus();
    this.emitChange();
    if (this.isOnline()) void this.sync().catch(() => {});
  }

  async retry(seq: number) {
    const op = this.ops.find((o) => o.seq === seq);
    if (!op) return;
    await this.markOp(op, { status: "pending", error: undefined });
    this.refreshOpStatus();
    if (this.isOnline()) void this.sync().catch(() => {});
  }

  async discard(seq: number) {
    const op = this.ops.find((o) => o.seq === seq);
    if (!op) return;
    await this.finishOp(op);
    this.refreshOpStatus();
    this.emitChange();
  }

  /** The row a queued change is about, for showing it in the review list. */
  describe(op: OutboxOp): SyncRow | null {
    const table = op.table as SyncTable;
    return this.visibleRow(table, op.id) ?? op.base ?? op.theirs ?? null;
  }

  // ---- Cached reads ----------------------------------------------------------

  async cachedRead<T>(key: string, fetch: () => Promise<T>): Promise<T> {
    const store = this.store;
    if (!store) return fetch();
    const cacheKey = `read:${key}`;
    const first = !this.served.has(key);
    this.served.add(key);
    const cached = await store.getMeta<{ value: T }>(cacheKey).catch(() => undefined);
    // First read this session: answer from the device and check the server behind it.
    if (cached && (first || !this.isOnline())) {
      if (this.isOnline()) void this.revalidate(cacheKey, fetch, cached.value);
      return cached.value;
    }
    try {
      const value = await fetch();
      await store.setMeta(cacheKey, { value }).catch(() => {});
      return value;
    } catch (e) {
      if (cached && isNetworkError(e)) {
        this.setStatus({ online: false });
        return cached.value;
      }
      throw e;
    }
  }

  private async revalidate<T>(cacheKey: string, fetch: () => Promise<T>, previous: T) {
    const at = this.revalidatedAt.get(cacheKey) ?? 0;
    if (Date.now() - at < REVALIDATE_MS) return;
    this.revalidatedAt.set(cacheKey, Date.now());
    const store = this.store;
    try {
      const value = await fetch();
      if (this.store !== store || !store) return;
      if (JSON.stringify(value) !== JSON.stringify(previous)) {
        await store.setMeta(cacheKey, { value });
        this.emitChange();
      }
    } catch {
      /* Keep the saved answer. */
    }
  }
}

function rowsOf(ledger: Ledger, table: SyncTable): SyncRow[] {
  if (table === "user_settings") {
    const s = ledger.user_settings as unknown as SyncRow | undefined;
    return s && typeof s.id === "string" && s.id ? [s] : [];
  }
  return ((ledger[table] ?? []) as unknown as SyncRow[]).filter((r) => typeof r?.id === "string");
}

export type OfflineBackend = QadrBackend & { readonly offline: OfflineEngine };

function supportsSync(b: QadrBackend): b is QadrBackend & SyncSource {
  return typeof (b as Partial<SyncSource>).syncChangedRows === "function";
}

/**
 * Wrap a backend with the offline layer. Backends without the sync calls
 * (PocketBase) are returned as they are.
 */
export function withOfflineCache(
  inner: QadrBackend,
  options: OfflineEngineOptions = {},
): QadrBackend | OfflineBackend {
  if (!supportsSync(inner)) return inner;
  const engine = new OfflineEngine(inner, options);
  let currentUser: string | null = null;
  inner.subscribe((s) => {
    currentUser = s?.user.id ?? null;
    if (s) {
      engine.rememberSession(s);
      engine.markOfflineSession(false);
    }
  });

  const restoreSession = async () => {
    if (!engine.getStatus().offlineSession) return;
    try {
      const s = await inner.getSession();
      if (s) {
        engine.markOfflineSession(false);
        void engine.sync().catch(() => {});
      }
    } catch {
      /* Still offline. */
    }
  };

  if (typeof window !== "undefined") {
    window.addEventListener("online", () => {
      engine.setOnline(true);
      void restoreSession();
    });
    window.addEventListener("offline", () => engine.setOnline(false));
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && engine.isOnline()) {
        void restoreSession().then(() => engine.sync().catch(() => {}));
      }
    });
    // Retry waiting changes now and then, in case "online" never fired.
    setInterval(() => {
      const st = engine.getStatus();
      if (st.pending > 0 && engine.isOnline() && !st.syncing) {
        void restoreSession().then(() => engine.sync().catch(() => {}));
      }
    }, 60_000);
  }

  const overrides: Partial<Record<string, unknown>> = {
    offline: engine,
    async getSession() {
      try {
        const s = await inner.getSession();
        engine.markOfflineSession(false);
        return s;
      } catch (e) {
        const saved = engine.savedSession();
        if (saved && (isNetworkError(e) || !engine.isOnline())) {
          // Open from the device copy; the real sign-in is checked once online.
          currentUser = saved.user.id;
          engine.markOfflineSession(true);
          return saved;
        }
        throw e;
      }
    },
    signOut() {
      void engine.signOut();
      currentUser = null;
      inner.signOut();
    },
    async loadWorkspaceCore(onProgress?: (p: WorkspaceCoreProgress) => void) {
      if (!currentUser) throw new Error("Please sign in.");
      return engine.loadCore(currentUser, onProgress);
    },
    async save(table: Table, value: Record<string, unknown>, id?: string) {
      if (!engine.canQueue(table)) {
        const result = await inner.save(table, value, id);
        if (isSyncTable(table)) engine.markDirty();
        return result;
      }
      return engine.save(table, value, id);
    },
    async saveTransactionWithReceipt(
      value: Record<string, unknown>,
      id?: string,
      receiptFile?: File | null,
      removeReceipt?: boolean,
    ) {
      if (!engine.canQueue("transactions")) {
        const result = await inner.saveTransactionWithReceipt(value, id, receiptFile, removeReceipt);
        engine.markDirty();
        return result;
      }
      return engine.saveTransaction(value, id, receiptFile, removeReceipt);
    },
    async remove(table: Table, id: string) {
      if (!engine.canQueue(table)) {
        await inner.remove(table, id);
        if (isSyncTable(table)) engine.markDirty();
        return;
      }
      return engine.remove(table, id);
    },
    async removeMany(table: Table, ids: string[], progress?: (deleted: string[]) => void) {
      if (!engine.canQueue(table)) {
        await inner.removeMany(table, ids, progress);
        if (isSyncTable(table)) engine.markDirty();
        return;
      }
      return engine.removeMany(table, ids, progress);
    },
  };

  return new Proxy(inner, {
    get(target, prop, receiver) {
      if (typeof prop === "string" && prop in overrides) return overrides[prop];
      const value = Reflect.get(target, prop, receiver);
      if (typeof value !== "function" || typeof prop !== "string") return value;
      if (prop.startsWith("sync") || PASS_THROUGH.has(prop)) return value.bind(target);
      if (CACHED_READS.has(prop)) {
        return (...args: unknown[]) =>
          engine.cachedRead(`${prop}:${JSON.stringify(args)}`, () =>
            (value as (...a: unknown[]) => Promise<unknown>).apply(target, args),
          );
      }
      // Anything else may change synced rows: look at the server again after it.
      return (...args: unknown[]) => {
        const result = (value as (...a: unknown[]) => unknown).apply(target, args);
        if (result && typeof (result as Promise<unknown>).then === "function") {
          return (result as Promise<unknown>).then((r) => {
            engine.markDirty();
            return r;
          });
        }
        return result;
      };
    },
  }) as unknown as OfflineBackend;
}

export function offlineEngineOf(backend: QadrBackend | null | undefined): OfflineEngine | null {
  const engine = (backend as Partial<OfflineBackend> | null | undefined)?.offline;
  return engine instanceof OfflineEngine ? engine : null;
}
