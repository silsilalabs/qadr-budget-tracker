import { Alert, Button, IconButton } from "@silsilalabs/ui";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Tags, X } from "lucide-react";
import { translateText as uiText } from "./i18n";
import { formatCurrencyInput } from "./currency";
import {
  errorMessage,
  reportingCurrency,
  type Ledger,
} from "./domain";
import {
  MAX_BULK_LINES,
  planBulkBudgets,
  planBulkCategories,
  type BulkAddKind,
  type BulkAddPlan,
  type BulkRow,
} from "./bulkAdd";

const examples: Record<BulkAddKind, string> = {
  categories: "Groceries\nRent\n☕ Coffee\nFuel\nGym",
  budgets: "Groceries 1500\nRent 6000\nCoffee 200\nFuel",
};

/** Type a list of names, one per line, and add them all at once. */
export function BulkAddModal({
  kind,
  ledger,
  month,
  busy,
  onClose,
  onAdd,
}: {
  kind: BulkAddKind;
  ledger: Ledger;
  month: string;
  busy: boolean;
  onClose: () => void;
  onAdd: (plan: BulkAddPlan) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  const [defaultAmount, setDefaultAmount] = useState("");
  const [startMonth, setStartMonth] = useState(month);
  const [createMissing, setCreateMissing] = useState(true);
  const [error, setError] = useState("");
  const repCurr = reportingCurrency(ledger);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const { rows, plan } = useMemo(
    () =>
      kind === "categories"
        ? planBulkCategories(text, ledger)
        : planBulkBudgets(text, ledger, {
            currency: repCurr,
            defaultAmountText: defaultAmount,
            startMonth: /^\d{4}-\d{2}$/.test(startMonth) ? startMonth : month,
            endMonth: null,
            createMissing,
          }),
    [kind, text, ledger, repCurr, defaultAmount, startMonth, month, createMissing],
  );
  const lineCount = text.split(/\r?\n/).filter((l) => l.trim()).length;
  const adding = kind === "categories" ? plan.categories.length : plan.budgets.length;
  const newCats = kind === "budgets" ? plan.categories.length : 0;
  const noun = kind === "categories" ? "categor" : "budget";
  const countLabel = (n: number) =>
    kind === "categories"
      ? `${n} ${n === 1 ? "category" : "categories"}`
      : `${n} ${n === 1 ? "budget" : "budgets"}`;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!adding) {
      setError(
        kind === "categories"
          ? "Type at least one new category name."
          : "Type at least one budget with an amount.",
      );
      return;
    }
    try {
      await onAdd(plan);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const statusText = (row: BulkRow) =>
    row.status === "new"
      ? row.createsCategory
        ? uiText("New category")
        : uiText("Add")
      : uiText(row.note ?? "Skipped");

  return (
    <dialog
      ref={dialog}
      className="modal bulk-add-modal"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
      aria-labelledby="bulk-add-title"
    >
      <div className="modal-head">
        <div>
          <span className="eyebrow">{uiText("ADD SEVERAL AT ONCE")}</span>
          <h2 id="bulk-add-title">
            {kind === "categories"
              ? uiText("Add categories")
              : uiText("Add budgets")}
          </h2>
        </div>
        <IconButton
          icon={X}
          label={uiText("Close dialog")}
          variant="text"
          size="sm"
          disabled={busy}
          className="icon-button"
          onClick={onClose}
        />
      </div>
      <form onSubmit={submit}>
        <label>
          {kind === "categories"
            ? uiText("One category per line")
            : uiText("One budget per line: category name, then the monthly amount")}
          <textarea
            className="bulk-add-input"
            autoFocus
            rows={8}
            value={text}
            placeholder={examples[kind]}
            spellCheck={false}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <p className="form-hint">
          {kind === "categories"
            ? uiText(
                "Each gets its own colour and a matching emoji. Start a line with an emoji to pick your own. Names you already have are skipped.",
              )
            : uiText(
                "Names are matched to your categories. Start a line with an emoji to pick the icon for a new category.",
              )}
          {lineCount > MAX_BULK_LINES &&
            ` ${uiText("Only the first")} ${MAX_BULK_LINES} ${uiText("lines are used.")}`}
        </p>
        {kind === "budgets" && (
          <>
            <div className="form-row">
              <label>
                {uiText("Default amount")} <span className="muted">{repCurr}</span>
                <input
                  inputMode="decimal"
                  placeholder={formatCurrencyInput(0, repCurr)}
                  value={defaultAmount}
                  onChange={(e) => setDefaultAmount(e.target.value)}
                />
              </label>
              <label>
                {uiText("Starts")}
                <input
                  type="month"
                  placeholder="YYYY-MM"
                  pattern="[0-9]{4}-[0-9]{2}"
                  min="1970-01"
                  max="2100-12"
                  required
                  value={startMonth}
                  onChange={(e) => setStartMonth(e.target.value)}
                />
              </label>
            </div>
            <label className="budget-check">
              <input
                type="checkbox"
                checked={createMissing}
                onChange={(e) => setCreateMissing(e.target.checked)}
              />{" "}
              {uiText("Create categories that don't exist yet")}
            </label>
            <p className="form-hint">
              {uiText("Budgets repeat every month until you give them an end month.")}
            </p>
          </>
        )}
        {rows.length > 0 && (
          <ul className="bulk-add-preview" aria-label={uiText("Preview")}>
            {rows.map((row) => (
              <li
                key={`${row.line}-${row.name}`}
                className={`bulk-add-row${row.status === "new" ? "" : " is-skipped"}`}
              >
                <span
                  className="compact-symbol"
                  style={{ color: row.color, background: row.color + "18" }}
                  aria-hidden
                >
                  {row.emoji || <Tags size={15} />}
                </span>
                <b className="bulk-add-name">{row.name || "—"}</b>
                {kind === "budgets" && row.amount !== undefined && (
                  <span className="muted small">
                    {formatCurrencyInput(row.amount, repCurr)}
                  </span>
                )}
                <span className="muted small bulk-add-status">{statusText(row)}</span>
              </li>
            ))}
          </ul>
        )}
        {error && <Alert tone="danger">{error}</Alert>}
        <div className="modal-actions">
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {uiText("Cancel")}
          </Button>
          <Button type="submit" variant="primary" loading={busy} disabled={busy || !adding} className="primary">
            {busy
              ? uiText("Adding…")
              : adding
                ? `${uiText("Add")} ${countLabel(adding)}${newCats ? ` (+${newCats} ${newCats === 1 ? "category" : "categories"})` : ""}`
                : `${uiText("Add")} ${noun === "budget" ? "budgets" : "categories"}`}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
