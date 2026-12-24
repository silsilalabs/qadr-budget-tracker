import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import { rebaseEdit } from "./bulk";
import { MissingCollectionError } from "./backendTypes";
import { backend, type Session } from "./client";
import type { ImportTransaction } from "./csv";
import {
  validateTransaction,
  type Category,
  type ImportBatchSource,
  type Ledger,
  type Transaction,
} from "./domain";
import type { TaskQueue } from "./taskQueue";
import { buildImportBatch } from "./importBatches";
import {
  findOwnedCategory,
  mergeDisplayCategories,
  type OwnedHouseholdData,
} from "./householdWorkspaces";
import { saveBulkRow, needsOwnedCategoryFlow } from "./bulkOwnedCategories";
import { runMoves, type MoveRequest } from "./moveToHomePlan";
import { splitHouseholdRows } from "./householdImport";

/** Where an import came from and what was left out, for the import history. */
export interface ImportBatchInfo {
  source: ImportBatchSource;
  excluded?: number;
  duplicates?: number;
}

export function useImportAndBulk({
  demo,
  session,
  queue,
  ledger,
  setLedger,
  ledgerRef,
  busy,
  setBusy,
  generation,
  demoId,
  ownerGuard,
  checkOwner,
  load,
  latestTransaction,
  mergeRecords,
  updateTransactions,
  ownedByHomeRef,
}: {
  demo: boolean;
  session: Session | null;
  queue: TaskQueue;
  ledger: Ledger;
  setLedger: Dispatch<SetStateAction<Ledger>>;
  ledgerRef: MutableRefObject<Ledger>;
  busy: boolean;
  setBusy: Dispatch<SetStateAction<boolean>>;
  generation: MutableRefObject<number>;
  demoId: () => string;
  ownerGuard: () => () => boolean;
  checkOwner: (stillOwner: () => boolean) => void;
  load: () => Promise<void>;
  latestTransaction: (id: string) => Transaction | undefined;
  mergeRecords: <K extends "transactions" | "categories">(
    key: K,
    records: Ledger[K],
  ) => void;
  updateTransactions: (records: Transaction[]) => void;
  ownedByHomeRef?: MutableRefObject<Record<string, OwnedHouseholdData>>;
}) {
  // Household categories are not in the ledger's own list, so checks use both.
  const checkLedger = (base: Ledger): Ledger =>
    ownedByHomeRef
      ? { ...base, categories: mergeDisplayCategories(base.categories, ownedByHomeRef.current) }
      : base;
  const ownedHome = (categoryId: string | null | undefined) =>
    ownedByHomeRef
      ? findOwnedCategory(categoryId, ownedByHomeRef.current)?.household_id ?? undefined
      : undefined;
  async function bulkUpdate(
    rows: Transaction[],
    progress: (records: Transaction[]) => void,
  ) {
    rows.forEach((t) => validateTransaction(t, checkLedger(ledger)));
    if (demo) {
      updateTransactions(rows);
      progress(rows);
      return;
    }
    if (!backend || !session) throw new Error("Please sign in.");
    const api = backend;
    const stillOwner = ownerGuard();
    const originals = new Map(
      ledger.transactions.map((t) => [t.id, t] as const),
    );
    queue.enqueue({
      label: `Update ${rows.length} ${rows.length === 1 ? "transaction" : "transactions"}`,
      total: rows.length,
      run: async (ctx) => {
        checkOwner(stillOwner);
        try {
          const fresh = rows.map((row) => {
            const original = originals.get(row.id);
            const latest = latestTransaction(row.id);
            return original && latest ? rebaseEdit(original, row, latest) : row;
          });
          fresh.forEach((t) => validateTransaction(t, checkLedger(ledgerRef.current)));
          // Rows moving into, out of or within a household's own categories
          // go one at a time through the assignment the server allows.
          const owned = fresh.filter((row) =>
            needsOwnedCategoryFlow(latestTransaction(row.id) ?? originals.get(row.id) ?? row, row, ownedHome),
          );
          const plain = fresh.filter((row) => !owned.includes(row));
          let done = 0;
          if (plain.length)
            await api.updateTransactions(
              plain,
              (saved, records) => {
                if (!stillOwner()) return;
                updateTransactions(records);
                done = saved;
                ctx.progress(saved);
              },
              stillOwner,
            );
          for (const row of owned) {
            checkOwner(stillOwner);
            const saved = await saveBulkRow(
              api,
              latestTransaction(row.id) ?? originals.get(row.id) ?? row,
              row,
              ownedHome,
              stillOwner,
            );
            if (!stillOwner()) return;
            updateTransactions([saved]);
            done += 1;
            ctx.progress(done);
          }
        } catch (e) {
          if (stillOwner()) await load();
          throw e;
        }
      },
    });
  }

  /** Moves personal-card expenses into households' own categories, one at a time. */
  async function moveToHome(
    requests: MoveRequest[],
    progress: (records: Transaction[]) => void,
  ) {
    if (!requests.length) return;
    if (demo) {
      const byId = new Map(requests.map((r) => [r.transactionId, r]));
      const moved = ledger.transactions
        .filter((t) => byId.has(t.id))
        .map((t) => {
          const r = byId.get(t.id)!;
          return {
            ...t,
            category_id: r.categoryId,
            share_household_id: r.householdId,
            share_amount: r.shareAmount,
            share_opt_out: false,
          };
        });
      updateTransactions(moved);
      progress(moved);
      return;
    }
    if (!backend || !session) throw new Error("Please sign in.");
    const api = backend;
    if (!api.attributePersonalExpense)
      throw new Error("Moving expenses to a household needs the latest version of the server.");
    const attribute = api.attributePersonalExpense.bind(api);
    const stillOwner = ownerGuard();
    queue.enqueue({
      label: `Move ${requests.length} ${requests.length === 1 ? "expense" : "expenses"} to a household`,
      total: requests.length,
      run: async (ctx) => {
        checkOwner(stillOwner);
        try {
          await runMoves(
            attribute,
            requests,
            (saved, done) => {
              if (!stillOwner()) return;
              updateTransactions([saved]);
              progress([saved]);
              ctx.progress(done);
            },
            stillOwner,
          );
        } catch (e) {
          if (stillOwner()) await load();
          throw e;
        }
      },
    });
  }

  async function importTransactions(
    rows: ImportTransaction[],
    progress: (n: number) => void,
    source = "Import",
    onSaved?: (n: number) => void,
    paired: Transaction[] = [],
    confirmExistingSms = false,
    batch?: ImportBatchInfo,
  ) {
    // Rows a rule sent to a household category are saved as personal, then moved into the household.
    const split = splitHouseholdRows(
      rows,
      ledger.accounts,
      ownedByHomeRef?.current ?? {},
      demo ? undefined : session?.user.id,
      demo ? demoId : undefined,
    );
    const householdMoves = split.moves;
    rows = split.rows;
    rows.forEach((row) => validateTransaction(row, ledger));
    paired.forEach((t) => validateTransaction(t, ledger));
    const count = rows.length + paired.length;
    if (demo) {
      const byId = new Map(paired.map((t) => [t.id, t]));
      const moveById = new Map(householdMoves.map((m) => [m.transactionId, m]));
      const created: Transaction[] = rows.map((row) => {
        const tx: Transaction = { id: demoId(), ...row };
        const move = moveById.get(tx.id);
        return move
          ? {
              ...tx,
              category_id: move.categoryId,
              share_household_id: move.householdId,
              share_amount: move.shareAmount,
              share_opt_out: false,
            }
          : tx;
      });
      setLedger((l) => ({
        ...l,
        transactions: [
          ...l.transactions.map((t) => byId.get(t.id) ?? t),
          ...created,
        ],
        import_batches:
          batch && created.length
            ? [
                { id: demoId(), ...buildImportBatch(batch.source, created, batch) },
                ...(l.import_batches ?? []),
              ]
            : l.import_batches,
      }));
      progress(rows.length);
      onSaved?.(rows.length);
      return;
    }
    if (!backend || !session) throw new Error("Please sign in.");
    const api = backend;
    const stillOwner = ownerGuard();
    queue.enqueue({
      label: `${source} ${count} ${count === 1 ? "transaction" : "transactions"}`,
      total: count,
      run: async (ctx) => {
        checkOwner(stillOwner);
        // A replayed SMS batch can return rows that already existed; they are not this batch's.
        const existed = new Set(ledgerRef.current.transactions.map((t) => t.id));
        const created: Transaction[] = [];
        let failure: unknown = null;
        try {
          await api.createMany(
            "transactions",
            rows,
            (saved, records) => {
              if (!stillOwner()) return;
              mergeRecords("transactions", records);
              created.push(...records.filter((r) => !existed.has(r.id)));
              ctx.progress(saved);
              onSaved?.(saved);
            },
            stillOwner,
            confirmExistingSms,
          );
          const fresh = paired.flatMap((p) => {
            const latest = latestTransaction(p.id);
            if (
              !latest ||
              latest.type === "transfer" ||
              latest.amount !== p.amount ||
              latest.account_id !==
                (latest.type === "expense" ? p.account_id : p.to_account_id)
            )
              return [];
            return [
              {
                ...latest,
                type: "transfer" as const,
                category_id: null,
                account_id: p.account_id,
                to_account_id: p.to_account_id,
              },
            ];
          });
          fresh.forEach((t) => validateTransaction(t, ledgerRef.current));
          if (fresh.length)
            await api.updateTransactions(
              fresh,
              (saved, records) => {
                if (!stillOwner()) return;
                updateTransactions(records);
                ctx.progress(rows.length + saved);
              },
              stillOwner,
            );
          if (householdMoves.length && api.attributePersonalExpense) {
            const attribute = api.attributePersonalExpense.bind(api);
            await runMoves(
              attribute,
              householdMoves,
              (saved) => {
                if (stillOwner()) updateTransactions([saved]);
              },
              stillOwner,
            );
          }
          ctx.progress(count);
        } catch (e) {
          failure = e;
        }
        // Record whatever was saved, even after a partial failure, so it can be undone.
        if (batch && created.length && stillOwner()) {
          try {
            const record = await api.save(
              "import_batches",
              buildImportBatch(batch.source, created, batch),
            );
            if (stillOwner())
              setLedger((l) =>
                l.import_batches
                  ? { ...l, import_batches: [record, ...l.import_batches] }
                  : l,
              );
          } catch (e) {
            // Servers without the import history table still import normally.
            if (!(e instanceof MissingCollectionError)) failure ??= e;
          }
        }
        if (failure) {
          if (stillOwner()) await load();
          throw failure;
        }
      },
    });
  }

  async function createCategories(
    rows: Omit<Category, "id">[],
    progress: (n: number) => void,
  ) {
    if (busy) throw new Error("Another operation is running.");
    setBusy(true);
    const current = generation.current;
    try {
      if (rows.some((row) => !row.name.trim() || row.name.length > 80))
        throw new Error("Category names must contain 1–80 characters.");
      if (demo) {
        setLedger((l) => ({
          ...l,
          categories: [
            ...l.categories,
            ...rows.map((row) => ({ ...row, id: demoId() })),
          ],
        }));
        progress(rows.length);
      } else {
        if (!backend || !session) throw new Error("Please sign in.");
        await backend.createMany(
          "categories",
          rows,
          (saved, records) => {
            if (generation.current !== current) return;
            setLedger((l) => ({
              ...l,
              categories: [...l.categories, ...records],
            }));
            progress(saved);
          },
          () => generation.current === current,
        );
      }
    } finally {
      if (!demo && generation.current === current) await load();
      setBusy(false);
    }
  }

  async function createCategoriesQueued(
    rows: Omit<Category, "id">[],
    label?: string,
  ): Promise<Category[]> {
    if (!rows.length) return [];
    if (rows.some((row) => !row.name.trim() || row.name.length > 80)) {
      throw new Error("Category names must contain 1–80 characters.");
    }
    const taskLabel =
      label ??
      `Add ${rows.length} ${rows.length === 1 ? "category" : "categories"}`;
    if (demo) {
      return new Promise<Category[]>((resolve, reject) => {
        queue.enqueue({
          label: taskLabel,
          total: rows.length,
          run: async (ctx) => {
            try {
              const created: Category[] = rows.map((row) => ({
                ...row,
                id: demoId(),
              }));
              mergeRecords("categories", created);
              ctx.progress(created.length);
              resolve(created);
            } catch (e) {
              reject(e);
              throw e;
            }
          },
        });
      });
    }
    if (!backend || !session) throw new Error("Please sign in.");
    const api = backend;
    const stillOwner = ownerGuard();
    return new Promise<Category[]>((resolve, reject) => {
      queue.enqueue({
        label: taskLabel,
        total: rows.length,
        run: async (ctx) => {
          try {
            checkOwner(stillOwner);
            const created: Category[] = [];
            await api.createMany(
              "categories",
              rows,
              (saved, records) => {
                if (!stillOwner()) return;
                created.push(...records);
                mergeRecords("categories", records);
                ctx.progress(saved);
              },
              stillOwner,
            );
            ctx.progress(rows.length);
            resolve(created);
          } catch (e) {
            if (stillOwner()) await load();
            reject(e);
            throw e;
          }
        },
      });
    });
  }

  return { bulkUpdate, moveToHome, importTransactions, createCategories, createCategoriesQueued };
}
