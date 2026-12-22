import { useState, useSyncExternalStore } from "react";
import { AlertTriangle, CloudOff, RefreshCw } from "lucide-react";
import { Alert, Button, Dialog } from "@silsilalabs/ui";
import { translateText as uiText } from "./i18n";
import { errorMessage } from "./domain";
import type { OfflineEngine, SyncStatus } from "./offline/offlineBackend";
import type { OutboxOp } from "./offline/store";

const IDLE: SyncStatus = {
  online: true,
  syncing: false,
  pending: 0,
  conflicts: [],
  failed: [],
  hasLocalCopy: false,
  lastSyncedAt: null,
  offlineSession: false,
};
const noop = () => () => {};
const idle = () => IDLE;

export function useSyncStatus(engine: OfflineEngine | null): SyncStatus {
  return useSyncExternalStore(
    engine ? engine.subscribeStatus : noop,
    engine ? engine.getStatus : idle,
    idle,
  );
}

function countText(n: number, one: string, many: string) {
  return uiText(n === 1 ? one : many).replace("{n}", String(n));
}

/**
 * Offline and sync state above the page: offline with changes kept on the
 * device, changes being sent, and changes that need the person to look.
 */
export function SyncBanner({
  engine,
  status,
  online,
}: {
  engine: OfflineEngine | null;
  status: SyncStatus;
  /** The browser's own online flag. */
  online: boolean;
}) {
  const [reviewOpen, setReviewOpen] = useState(false);
  if (!engine || !status.hasLocalCopy) return null;
  const attention = status.conflicts.length + status.failed.length;
  const offline = !online || status.offlineSession;
  const waiting = status.pending
    ? ` ${countText(status.pending, "1 change is waiting to sync.", "{n} changes are waiting to sync.")}`
    : "";
  return (
    <div className="sync-banners">
      {offline && (
        <Alert tone="warning" icon={CloudOff}>
          {uiText("You're offline. Changes are saved on this device and sync when you reconnect.")}
          {waiting}
        </Alert>
      )}
      {!offline && status.pending > 0 && (
        <Alert tone="info" icon={RefreshCw}>
          {countText(status.pending, "Syncing 1 change…", "Syncing {n} changes…")}
        </Alert>
      )}
      {attention > 0 && (
        <Alert
          tone="danger"
          icon={AlertTriangle}
          action={
            <Button variant="secondary" size="sm" onClick={() => setReviewOpen(true)}>
              {uiText("Review")}
            </Button>
          }
        >
          {countText(
            attention,
            "1 offline change needs a look before it can sync.",
            "{n} offline changes need a look before they can sync.",
          )}
        </Alert>
      )}
      <SyncReviewDialog
        engine={engine}
        status={status}
        open={reviewOpen && attention > 0}
        onClose={() => setReviewOpen(false)}
      />
    </div>
  );
}

const NOUNS: Record<string, string> = {
  accounts: "Account",
  categories: "Category",
  transactions: "Transaction",
  budgets: "Budget",
  rules: "Rule",
};

const FIELD_LABELS: Record<string, string> = {
  amount: "Amount",
  payee: "Payee",
  notes: "Notes",
  date: "Date",
  category_id: "Category",
  account_id: "Account",
  to_account_id: "To account",
  type: "Type",
  tags: "Tags",
  name: "Name",
  opening_balance: "Opening balance",
  currency: "Currency",
};

function label(op: OutboxOp, row: Record<string, unknown> | null) {
  const noun = uiText(NOUNS[op.table] ?? "Record");
  const name = String(row?.payee || row?.name || row?.notes || "").trim();
  const date = typeof row?.date === "string" ? row.date : "";
  return [noun, name, date].filter(Boolean).join(" · ");
}

function show(value: unknown) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function what(op: OutboxOp) {
  if (op.status === "failed") return op.error || uiText("The server didn't accept this change.");
  if (op.kind === "delete") return uiText("You deleted this, but it was changed on another device.");
  if (!op.theirs) return uiText("You edited this, but it was deleted on another device.");
  return uiText("You and another device changed the same details.");
}

export function SyncReviewDialog({
  engine,
  status,
  open,
  onClose,
}: {
  engine: OfflineEngine;
  status: SyncStatus;
  open: boolean;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const items = [...status.conflicts, ...status.failed];
  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={uiText("Offline changes to review")}
      description={uiText("Pick which version to keep for each one.")}
      size="md"
    >
      {error && <Alert tone="danger">{error}</Alert>}
      <ul className="sync-review-list">
        {items.map((op) => {
          const row = engine.describe(op);
          return (
            <li key={op.seq} className="sync-review-item">
              <strong>{label(op, row)}</strong>
              <p className="muted">{what(op)}</p>
              {op.status === "conflict" && op.theirs && (op.conflictFields ?? []).length > 0 && (
                <table className="sync-review-fields">
                  <thead>
                    <tr>
                      <th />
                      <th>{uiText("Yours")}</th>
                      <th>{uiText("Other device")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(op.conflictFields ?? []).map((field) => (
                      <tr key={field}>
                        <th>{uiText(FIELD_LABELS[field] ?? field)}</th>
                        <td>{show(op.patch?.[field])}</td>
                        <td>{show(op.theirs?.[field])}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <div className="sync-review-actions">
                {op.status === "conflict" ? (
                  <>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void act(() => engine.resolve(op.seq!, "theirs"))}
                    >
                      {uiText("Keep other device's")}
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={busy}
                      onClick={() => void act(() => engine.resolve(op.seq!, "mine"))}
                    >
                      {uiText("Keep mine")}
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void act(() => engine.discard(op.seq!))}
                    >
                      {uiText("Discard change")}
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={busy}
                      onClick={() => void act(() => engine.retry(op.seq!))}
                    >
                      {uiText("Try again")}
                    </Button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}
