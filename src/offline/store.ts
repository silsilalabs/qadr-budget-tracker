// The on-device copy of a signed-in person's workspace.
//
// Rows live in IndexedDB, one database per user, so the web app and the
// Android WebView can open the ledger without a connection and only fetch
// what changed since last time. Changes made offline wait in an outbox until
// they can be sent. A memory store with the same shape backs the tests.

import type { SyncRow, Table } from "../backendTypes.ts";

export type OutboxKind = "insert" | "update" | "delete";
export type OutboxStatus = "pending" | "conflict" | "failed";

export type OutboxOp = {
  /** Order the change was made in; assigned by the store. */
  seq?: number;
  table: Table;
  kind: OutboxKind;
  id: string;
  /** insert: the whole new row; update: only the fields that changed. */
  patch?: Record<string, unknown>;
  /** The row as this device last saw it from the server (update and delete). */
  base?: SyncRow | null;
  createdAt: string;
  status: OutboxStatus;
  /** Why a change failed, in words for the person. */
  error?: string;
  /** For a conflict: the row as it is on the server now (null when deleted there). */
  theirs?: SyncRow | null;
  /** For a conflict: the fields both sides changed differently. */
  conflictFields?: string[];
};

export interface OfflineStore {
  getRows(table: Table): Promise<SyncRow[]>;
  putRows(table: Table, rows: SyncRow[]): Promise<void>;
  deleteRows(table: Table, ids: string[]): Promise<void>;
  replaceTable(table: Table, rows: SyncRow[]): Promise<void>;
  getMeta<T>(key: string): Promise<T | undefined>;
  setMeta(key: string, value: unknown): Promise<void>;
  deleteMeta(key: string): Promise<void>;
  listOps(): Promise<OutboxOp[]>;
  addOp(op: OutboxOp): Promise<number>;
  putOp(op: OutboxOp): Promise<void>;
  removeOp(seq: number): Promise<void>;
  /** Forget everything stored for this user. */
  destroy(): Promise<void>;
}

const clone = <T,>(v: T): T => (v === undefined ? v : structuredClone(v));

export class MemoryOfflineStore implements OfflineStore {
  private rows = new Map<string, Map<string, SyncRow>>();
  private meta = new Map<string, unknown>();
  private ops = new Map<number, OutboxOp>();
  private nextSeq = 1;
  private table(name: string) {
    let t = this.rows.get(name);
    if (!t) this.rows.set(name, (t = new Map()));
    return t;
  }
  async getRows(table: Table) {
    return [...this.table(table).values()].map(clone);
  }
  async putRows(table: Table, rows: SyncRow[]) {
    const t = this.table(table);
    for (const r of rows) t.set(r.id, clone(r));
  }
  async deleteRows(table: Table, ids: string[]) {
    const t = this.table(table);
    for (const id of ids) t.delete(id);
  }
  async replaceTable(table: Table, rows: SyncRow[]) {
    this.rows.set(table, new Map(rows.map((r) => [r.id, clone(r)])));
  }
  async getMeta<T>(key: string) {
    return clone(this.meta.get(key)) as T | undefined;
  }
  async setMeta(key: string, value: unknown) {
    this.meta.set(key, clone(value));
  }
  async deleteMeta(key: string) {
    this.meta.delete(key);
  }
  async listOps() {
    return [...this.ops.values()].sort((a, b) => a.seq! - b.seq!).map(clone);
  }
  async addOp(op: OutboxOp) {
    const seq = this.nextSeq++;
    this.ops.set(seq, clone({ ...op, seq }));
    return seq;
  }
  async putOp(op: OutboxOp) {
    if (op.seq == null) throw new Error("Outbox change has no sequence number.");
    this.ops.set(op.seq, clone(op));
  }
  async removeOp(seq: number) {
    this.ops.delete(seq);
  }
  async destroy() {
    this.rows.clear();
    this.meta.clear();
    this.ops.clear();
  }
}

const DB_VERSION = 1;

function promisify<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error("Local save was cancelled."));
    tx.onerror = () => reject(tx.error);
  });
}

export function offlineDbName(userId: string) {
  return `sifr-offline-${userId}`;
}

export class IndexedDbOfflineStore implements OfflineStore {
  private dbPromise: Promise<IDBDatabase> | null = null;
  private readonly name: string;
  constructor(name: string) {
    this.name = name;
  }

  static available() {
    try {
      return typeof indexedDB !== "undefined" && indexedDB !== null;
    } catch {
      return false;
    }
  }

  private db(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(this.name, DB_VERSION);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains("rows")) {
            const rows = db.createObjectStore("rows", { keyPath: ["t", "id"] });
            rows.createIndex("t", "t");
          }
          if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta");
          if (!db.objectStoreNames.contains("outbox")) {
            db.createObjectStore("outbox", { keyPath: "seq", autoIncrement: true });
          }
        };
        request.onsuccess = () => {
          const db = request.result;
          // Another tab upgrading or deleting this database: let it.
          db.onversionchange = () => {
            db.close();
            this.dbPromise = null;
          };
          resolve(db);
        };
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error("The offline copy is busy in another tab."));
      });
      this.dbPromise.catch(() => {
        this.dbPromise = null;
      });
    }
    return this.dbPromise;
  }

  async getRows(table: Table): Promise<SyncRow[]> {
    const db = await this.db();
    const tx = db.transaction("rows", "readonly");
    const entries = await promisify(
      tx.objectStore("rows").index("t").getAll(IDBKeyRange.only(table)),
    );
    return (entries as Array<{ t: string; id: string; row: SyncRow }>).map((e) => e.row);
  }

  async putRows(table: Table, rows: SyncRow[]) {
    if (!rows.length) return;
    const db = await this.db();
    const tx = db.transaction("rows", "readwrite");
    const store = tx.objectStore("rows");
    for (const row of rows) store.put({ t: table, id: row.id, row });
    await done(tx);
  }

  async deleteRows(table: Table, ids: string[]) {
    if (!ids.length) return;
    const db = await this.db();
    const tx = db.transaction("rows", "readwrite");
    const store = tx.objectStore("rows");
    for (const id of ids) store.delete([table, id]);
    await done(tx);
  }

  async replaceTable(table: Table, rows: SyncRow[]) {
    const db = await this.db();
    const tx = db.transaction("rows", "readwrite");
    const store = tx.objectStore("rows");
    store.delete(IDBKeyRange.bound([table], [table, []]));
    for (const row of rows) store.put({ t: table, id: row.id, row });
    await done(tx);
  }

  async getMeta<T>(key: string): Promise<T | undefined> {
    const db = await this.db();
    const tx = db.transaction("meta", "readonly");
    return (await promisify(tx.objectStore("meta").get(key))) as T | undefined;
  }

  async setMeta(key: string, value: unknown) {
    const db = await this.db();
    const tx = db.transaction("meta", "readwrite");
    tx.objectStore("meta").put(value, key);
    await done(tx);
  }

  async deleteMeta(key: string) {
    const db = await this.db();
    const tx = db.transaction("meta", "readwrite");
    tx.objectStore("meta").delete(key);
    await done(tx);
  }

  async listOps(): Promise<OutboxOp[]> {
    const db = await this.db();
    const tx = db.transaction("outbox", "readonly");
    const ops = (await promisify(tx.objectStore("outbox").getAll())) as OutboxOp[];
    return ops.sort((a, b) => a.seq! - b.seq!);
  }

  async addOp(op: OutboxOp): Promise<number> {
    const db = await this.db();
    const tx = db.transaction("outbox", "readwrite");
    const { seq: _drop, ...rest } = op;
    const key = await promisify(tx.objectStore("outbox").add(rest));
    await done(tx);
    return Number(key);
  }

  async putOp(op: OutboxOp) {
    if (op.seq == null) throw new Error("Outbox change has no sequence number.");
    const db = await this.db();
    const tx = db.transaction("outbox", "readwrite");
    tx.objectStore("outbox").put(op);
    await done(tx);
  }

  async removeOp(seq: number) {
    const db = await this.db();
    const tx = db.transaction("outbox", "readwrite");
    tx.objectStore("outbox").delete(seq);
    await done(tx);
  }

  async destroy() {
    const db = await this.dbPromise?.catch(() => null);
    db?.close();
    this.dbPromise = null;
    await new Promise<void>((resolve) => {
      const request = indexedDB.deleteDatabase(this.name);
      request.onsuccess = request.onerror = request.onblocked = () => resolve();
    });
  }
}
