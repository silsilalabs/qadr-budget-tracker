import { useMemo, useState } from "react";
import {
  formatCurrency,
  formatCurrencyInput,
  formatFxRate,
  parseCurrencyMinor,
  type FxSource,
} from "./currency";
import { errorMessage, type Ledger, type Transaction } from "./domain";
import {
  buildFxCorrectionPatch,
  DEFAULT_FX_FILTERS,
  filterFxRows,
  fxWorkbenchRows,
  type FxQuality,
  type FxWorkbenchRow,
} from "./fxWorkbench";
import { formatLocalizedDate, translateText as uiText } from "./i18n";
import { Panel, PanelBody, PanelHeading } from "./ui/Card";

const QUALITY_LABEL: Record<FxQuality, [string, string]> = {
  unavailable: ["Unavailable", "overdue"],
  awaiting: ["Awaiting confirmation", "due_today"],
  estimated: ["Estimated", "upcoming"],
  ok: ["Exact", "paid"],
};

const PROVENANCE_LABEL = {
  user_confirmed: "User-confirmed rate",
  provider_estimate: "Provider estimate",
  bank: "Bank message",
  manual: "Manual rate",
} as const;

const SOURCES: Array<[FxSource, string]> = [
  ["api_estimate", "Provider estimate"],
  ["bank_sms", "Bank message"],
  ["user_confirmed", "User-confirmed rate"],
  ["statement_match", "Statement match"],
  ["manual_rate", "Manual rate"],
];

type ConfirmPatch = Pick<Transaction, "amount" | "fx_rate" | "fx_source" | "fx_status">;

export function FxReviewPage({
  ledger,
  reportingCurrency,
  busy = false,
  hidden = false,
  onConfirm,
}: {
  ledger: Ledger;
  reportingCurrency: string;
  busy?: boolean;
  hidden?: boolean;
  onConfirm: (tx: Transaction, patch: ConfirmPatch) => Promise<void>;
}) {
  const [filters, setFilters] = useState(DEFAULT_FX_FILTERS);
  const [editing, setEditing] = useState<string | null>(null);
  const [mode, setMode] = useState<"amount" | "rate">("amount");
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const show = (minor: number, currency: string) =>
    hidden ? "••••••" : formatCurrency(minor, currency);

  const rows = useMemo(
    () => fxWorkbenchRows(ledger, reportingCurrency),
    [ledger, reportingCurrency],
  );
  const visible = useMemo(() => filterFxRows(rows, filters), [rows, filters]);
  const currencies = useMemo(
    () => [...new Set(rows.flatMap((r) => [r.originalCurrency, r.accountCurrency]))].sort(),
    [rows],
  );
  const accName = useMemo(
    () => new Map(ledger.accounts.map((a) => [a.id, a.name])),
    [ledger.accounts],
  );
  const set = (patch: Partial<typeof filters>) => setFilters((f) => ({ ...f, ...patch }));

  function startEdit(row: FxWorkbenchRow) {
    setEditing(row.tx.id);
    setMode("amount");
    setError("");
    setInput(row.tx.amount > 0 ? formatCurrencyInput(row.tx.amount, row.accountCurrency) : "");
  }

  async function save(row: FxWorkbenchRow) {
    setError("");
    try {
      const patch = buildFxCorrectionPatch(
        row,
        mode === "amount"
          ? { kind: "amount", minor: parseCurrencyMinor(input, row.accountCurrency) }
          : { kind: "rate", rate: Number(input.replace(/,/g, "")) },
      );
      setSaving(true);
      await onConfirm(row.tx, patch);
      setEditing(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Panel>
      <PanelHeading>
        <div>
          <h2>{uiText("Converted amounts")}</h2>
          <p>
            {uiText("Converted values that are estimated, unavailable or awaiting confirmation.")}{" "}
            {reportingCurrency}
          </p>
        </div>
      </PanelHeading>
      <div className="panel-bleed filters">
        <div className="segmented" role="tablist" aria-label={uiText("Filter by status")}>
          {(
            [
              ["review", "Needs review"],
              ["all", "All"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={filters.status === key}
              className={`segmented-btn ${filters.status === key ? "active" : ""}`}
              onClick={() => set({ status: key })}
            >
              {uiText(label)}
            </button>
          ))}
        </div>
        <select
          aria-label={uiText("Currency")}
          value={filters.currency}
          onChange={(e) => set({ currency: e.target.value })}
        >
          <option value="">{uiText("All currencies")}</option>
          {currencies.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select
          aria-label={uiText("Source")}
          value={filters.source}
          onChange={(e) => set({ source: e.target.value as FxSource | "" })}
        >
          <option value="">{uiText("All sources")}</option>
          {SOURCES.map(([value, label]) => (
            <option key={value} value={value}>{uiText(label)}</option>
          ))}
        </select>
        <input
          type="date"
          aria-label={uiText("From")}
          value={filters.from}
          onChange={(e) => set({ from: e.target.value })}
        />
        <input
          type="date"
          aria-label={uiText("To")}
          value={filters.to}
          onChange={(e) => set({ to: e.target.value })}
        />
      </div>
      {visible.length === 0 ? (
        <PanelBody>
          <p className="muted">{uiText("Nothing to review for these filters.")}</p>
        </PanelBody>
      ) : (
        <div className="panel-bleed reports-table-wrap">
          <table className="reports-table">
            <thead>
              <tr>
                <th>{uiText("Date")}</th>
                <th>{uiText("Payee")}</th>
                <th className="num">{uiText("Original")}</th>
                <th className="num">{uiText("Account amount")}</th>
                <th className="num">{reportingCurrency}</th>
                <th>{uiText("Status")}</th>
                <th>{uiText("Rate source")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {visible.flatMap((row) => {
                const { tx } = row;
                const [qLabel, qClass] = QUALITY_LABEL[row.quality];
                const isEditing = editing === tx.id;
                const cells = (
                  <tr key={tx.id}>
                    <td>{formatLocalizedDate(tx.date)}</td>
                    <td>
                      {tx.payee || uiText("No payee")}
                      <div className="muted small">{accName.get(tx.account_id) ?? ""}</div>
                    </td>
                    <td className="num">{show(row.originalAmount, row.originalCurrency)}</td>
                    <td className="num">
                      {tx.amount > 0 ? show(tx.amount, row.accountCurrency) : "—"}
                      {row.correctable && tx.fx_rate ? (
                        <div className="muted small">
                          1 {row.originalCurrency} = {formatFxRate(tx.fx_rate)} {row.accountCurrency}
                        </div>
                      ) : null}
                    </td>
                    <td className="num">
                      {row.reportingAmount === null ? "—" : show(row.reportingAmount, reportingCurrency)}
                    </td>
                    <td>
                      <span className={`status-pill ${qClass}`}>{uiText(qLabel)}</span>
                    </td>
                    <td>{uiText(PROVENANCE_LABEL[row.provenance])}</td>
                    <td>
                      {row.correctable && !hidden && !isEditing && (
                        <button
                          type="button"
                          className="text-button"
                          disabled={busy}
                          onClick={() => startEdit(row)}
                        >
                          {uiText("Correct")}
                        </button>
                      )}
                    </td>
                  </tr>
                );
                if (!isEditing) return [cells];
                return [
                  cells,
                  <tr key={`${tx.id}-edit`}>
                    <td colSpan={8}>
                      <div className="filters">
                        <div className="segmented" role="tablist" aria-label={uiText("Correct by")}>
                          {(
                            [
                              ["amount", `${uiText("Account amount")} (${row.accountCurrency})`],
                              ["rate", `${uiText("Rate")} (1 ${row.originalCurrency})`],
                            ] as const
                          ).map(([key, label]) => (
                            <button
                              key={key}
                              type="button"
                              role="tab"
                              aria-selected={mode === key}
                              className={`segmented-btn ${mode === key ? "active" : ""}`}
                              onClick={() => {
                                setMode(key);
                                setInput(
                                  key === "rate"
                                    ? formatFxRate(tx.fx_rate ?? 0)
                                    : tx.amount > 0
                                      ? formatCurrencyInput(tx.amount, row.accountCurrency)
                                      : "",
                                );
                              }}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label={mode === "amount" ? uiText("Account amount") : uiText("Rate")}
                          value={input}
                          disabled={saving}
                          onChange={(e) => setInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void save(row);
                            }
                          }}
                        />
                        <button type="button" className="primary" disabled={saving || busy} onClick={() => void save(row)}>
                          {uiText("Save")}
                        </button>
                        <button type="button" className="secondary" disabled={saving} onClick={() => setEditing(null)}>
                          {uiText("Cancel")}
                        </button>
                        {error && <span className="error-text" role="alert">{error}</span>}
                      </div>
                    </td>
                  </tr>,
                ];
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
