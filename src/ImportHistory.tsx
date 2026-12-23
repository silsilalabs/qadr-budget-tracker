import { useEffect, useMemo, useState } from "react";
import { translateText as uiText } from "./i18n";
import {
  accountCurrency,
  errorMessage,
  money,
  type ImportBatch,
  type ImportBatchSource,
  type Ledger,
  type Transaction,
} from "./domain";
import { planImportUndo, type ImportUndoReason } from "./importBatches";
import { Button } from "@silsilalabs/ui";
import { formatDate } from "./dates";

const SOURCE_LABEL: Record<ImportBatchSource, string> = {
  csv: "CSV file",
  pdf: "PDF statement",
  sms: "SMS messages",
  capture: "Captured alerts",
};

const REASON_LABEL: Record<ImportUndoReason, string> = {
  edited: "Edited after import",
  transfer: "Part of a transfer",
  split: "Has splits",
  shared: "Shared with a household",
  receipt: "Has a receipt",
  recurring: "Linked to a recurring payment",
  goal: "Linked to a goal",
};

const SHOWN = 10;

/** Import batches with a guarded undo that only removes untouched rows the batch created. */
export function ImportHistory({
  ledger,
  busy,
  onLoad,
  onUndo,
}: {
  ledger: Ledger;
  busy: boolean;
  /** Reads the batches from the server; omitted in the demo workspace. */
  onLoad?: () => Promise<void>;
  onUndo: (transactionIds: string[]) => void;
}) {
  const [error, setError] = useState("");
  const [reviewing, setReviewing] = useState<string | null>(null);
  const batches = useMemo(
    () =>
      [...(ledger.import_batches ?? [])].sort((a, b) =>
        b.imported_at.localeCompare(a.imported_at),
      ),
    [ledger.import_batches],
  );

  useEffect(() => {
    if (!onLoad) return;
    onLoad().catch((e) => setError(errorMessage(e)));
    // Load once when the panel opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const label = (t: Transaction) =>
    `${formatDate(t.date)} · ${t.payee || uiText("No payee")} · ${money(
      t.amount,
      accountCurrency(ledger.accounts.find((a) => a.id === t.account_id)),
    )}`;

  return (
    <section className="data-backup" aria-labelledby="import-history-heading">
      <div className="data-backup-head">
        <h3 id="import-history-heading">{uiText("Import history")}</h3>
        <p className="muted small">
          {uiText(
            "Undo removes only transactions an import created that you have not changed or linked since. Everything else stays.",
          )}
        </p>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!batches.length && !error && (
        <p className="muted small">{uiText("No imports recorded yet.")}</p>
      )}
      {batches.map((batch) => (
        <BatchRow
          key={batch.id}
          batch={batch}
          ledger={ledger}
          busy={busy}
          open={reviewing === batch.id}
          label={label}
          onReview={(open) => setReviewing(open ? batch.id : null)}
          onUndo={(ids) => {
            setReviewing(null);
            try {
              onUndo(ids);
            } catch (e) {
              setError(errorMessage(e));
            }
          }}
        />
      ))}
    </section>
  );
}

function BatchRow({
  batch,
  ledger,
  busy,
  open,
  label,
  onReview,
  onUndo,
}: {
  batch: ImportBatch;
  ledger: Ledger;
  busy: boolean;
  open: boolean;
  label: (t: Transaction) => string;
  onReview: (open: boolean) => void;
  onUndo: (ids: string[]) => void;
}) {
  const plan = useMemo(() => planImportUndo(ledger, batch), [ledger, batch]);
  const remaining = plan.remove.length + plan.keep.length;
  return (
    <div className="data-backup-preview">
      <div className="data-backup-preview-head">
        <b>{uiText(SOURCE_LABEL[batch.source] ?? batch.source)}</b>
        <span className="muted small">
          {batch.imported_at.slice(0, 16).replace("T", " ")}
        </span>
      </div>
      <ul className="data-backup-counts">
        <li>
          {batch.included} {uiText("imported")}
        </li>
        <li>
          {batch.excluded} {uiText("excluded")}
        </li>
        <li>
          {batch.duplicates} {uiText("duplicates skipped")}
        </li>
        {plan.gone > 0 && (
          <li>
            {plan.gone} {uiText("already deleted")}
          </li>
        )}
      </ul>
      {!open ? (
        <div className="data-backup-actions">
          <Button
            variant="secondary"
            type="button"
            disabled={busy || remaining === 0}
            onClick={() => onReview(true)}
          >
            {remaining === 0 ? uiText("Nothing left to undo") : uiText("Review undo")}
          </Button>
        </div>
      ) : (
        <>
          <b className="small">
            {plan.remove.length} {uiText("will be removed")}
          </b>
          <ul className="data-backup-counts">
            {plan.remove.slice(0, SHOWN).map((t) => (
              <li key={t.id}>{label(t)}</li>
            ))}
            {plan.remove.length > SHOWN && (
              <li>
                +{plan.remove.length - SHOWN} {uiText("more")}
              </li>
            )}
          </ul>
          {plan.keep.length > 0 && (
            <>
              <b className="small">
                {plan.keep.length} {uiText("will stay")}
              </b>
              <ul className="data-backup-counts">
                {plan.keep.slice(0, SHOWN).map(({ transaction, reason }) => (
                  <li key={transaction.id}>
                    {label(transaction)} — {uiText(REASON_LABEL[reason])}
                  </li>
                ))}
                {plan.keep.length > SHOWN && (
                  <li>
                    +{plan.keep.length - SHOWN} {uiText("more")}
                  </li>
                )}
              </ul>
            </>
          )}
          <div className="data-backup-actions">
            <Button
              variant="danger"
              type="button"
              disabled={busy || plan.remove.length === 0}
              onClick={() => onUndo(plan.remove.map((t) => t.id))}
            >
              {uiText("Remove")} {plan.remove.length}{" "}
              {uiText(plan.remove.length === 1 ? "transaction" : "transactions")}
            </Button>
            <Button variant="secondary" type="button" onClick={() => onReview(false)}>
              {uiText("Cancel")}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
