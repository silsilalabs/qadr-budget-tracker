import { AccountOptions, accountOptionLabel } from "./AccountOptions";
import { translateText as uiText } from "./i18n";
import {
  accountCurrency,
  money,
  plural,
  type Account,
  type Ledger,
} from "./domain";
import {
  DUPLICATE_KINDS,
  type CsvOptions,
  type DuplicateKind,
  type ImportTransaction,
  type previewCsv,
} from "./csv";
import type { TransferDecision, TransferMatch } from "./transferMatch";
import { Button } from "@silsilalabs/ui";

type CsvPreviewRow = ReturnType<typeof previewCsv>[number];

const DUPLICATE_LABELS: Record<
  DuplicateKind,
  { option: string; include: string; status: string }
> = {
  file: {
    option: "Repeated in this file",
    include:
      "Include rows repeated in this file (same date, amount and payee, e.g. two identical purchases)",
    status: "Repeated in this file",
  },
  account: {
    option: "Already in this account",
    include:
      "Include rows already in this account (same date, amount and payee)",
    status: "Already in this account",
  },
  transfer: {
    option: "Already recorded in another account",
    include:
      "Include transfers already recorded from another account (not recommended, this counts the money twice)",
    status: "Transfer already recorded in another account",
  },
};

function transferSummary(applied: TransferMatch[]): string {
  const count = (kind: TransferMatch["kind"]) =>
    applied.filter((m) => m.kind === kind).length;
  const parts = [
    count("named") &&
      `${plural(count("named"), "row is imported as a new transfer", "rows are imported as new transfers")}`,
    count("pair") &&
      `${plural(count("pair"), "row completes a transfer", "rows complete transfers")} with an entry already in another account (that entry becomes the transfer, no new row)`,
    count("recorded") &&
      `${plural(count("recorded"), "row is already recorded as a transfer and skipped", "rows are already recorded as transfers and skipped")} (you can still include them below)`,
  ].filter(Boolean);
  return parts.length
    ? `${parts.join("; ")}.`
    : "No rows are treated as transfers yet.";
}

/**
 * What a transfer match is based on: the existing entry it matched (date,
 * accounts, amount, payee and notes) and the reasons, so the user can judge it.
 */
function MatchDetails({
  match,
  accountById,
}: {
  match: TransferMatch;
  accountById: Map<string, Account>;
}) {
  const t = match.counterpart;
  const name = (id: string | null | undefined) =>
    accountById.get(id ?? "")?.name ?? uiText("another account");
  return (
    <span className="match-details">
      {t && (
        <span>
          {uiText("Matches existing entry:")} <b>{t.date}</b> ·{" "}
          {t.type === "transfer"
            ? `${name(t.account_id)} → ${name(t.to_account_id)}`
            : name(t.account_id)}{" "}
          ·{" "}
          {money(
            t.amount * (t.type === "expense" ? -1 : 1),
            accountCurrency(accountById.get(t.account_id)),
          )}{" "}
          · {t.payee || uiText("No payee")}
          {t.notes ? ` · ${uiText("Notes:")} ${t.notes}` : ""}
        </span>
      )}
      <span>
        {uiText("Why:")} {match.reasons.join(", ")}
      </span>
    </span>
  );
}

export function CsvReviewSection({
  ledger,
  data,
  options,
  skip,
  header,
  busy,
  done,
  parseError,
  preview,
  visible,
  selected,
  filter,
  includeDuplicates,
  excluded,
  matches,
  matchRows,
  pendingMatches,
  applied,
  appliedByIndex,
  matchByIndex,
  transfers,
  accountById,
  matchLabel,
  onDecide,
  onSetFilter,
  onSetIncludeDuplicates,
  onToggleExcluded,
  onChangeTransfers,
}: {
  ledger: Ledger;
  data: string[][];
  options: CsvOptions;
  skip: number;
  header: boolean;
  busy: boolean;
  done: boolean;
  parseError: string;
  preview: CsvPreviewRow[];
  visible: CsvPreviewRow[];
  selected: CsvPreviewRow[];
  filter: string;
  includeDuplicates: Record<DuplicateKind, boolean>;
  excluded: Set<number>;
  matches: TransferMatch[];
  matchRows: Map<number, ImportTransaction>;
  pendingMatches: TransferMatch[];
  applied: TransferMatch[];
  appliedByIndex: Map<number, TransferMatch>;
  matchByIndex: Map<number, TransferMatch>;
  transfers: Record<number, string>;
  accountById: Map<string, Account>;
  matchLabel: (m: TransferMatch) => string;
  onDecide: (indexes: number[], decision: TransferDecision) => void;
  onSetFilter: (filter: string) => void;
  onSetIncludeDuplicates: (next: Record<DuplicateKind, boolean>) => void;
  onToggleExcluded: (index: number, checked: boolean) => void;
  onChangeTransfers: (next: Record<number, string>) => void;
}) {
  const invalidCount = preview.filter((r) => r.error).length;
  const duplicateCounts = Object.fromEntries(
    DUPLICATE_KINDS.map((kind) => [
      kind,
      preview.filter((r) => r.duplicateKind === kind).length,
    ]),
  ) as Record<DuplicateKind, number>;
  const duplicateCount = DUPLICATE_KINDS.reduce(
    (sum, kind) => sum + duplicateCounts[kind],
    0,
  );
  const presentKinds = DUPLICATE_KINDS.filter((k) => duplicateCounts[k] > 0);
  const skipped = (r: CsvPreviewRow) =>
    !!r.duplicateKind && !includeDuplicates[r.duplicateKind];

  return (
    <>
      {matches.length > 0 && !parseError && !done && (
        <section className="transfer-matches" aria-labelledby="tm-title">
          <h3 id="tm-title">{uiText("Transfers between your accounts")}</h3>
          <p className="muted">
            {transferSummary(applied)}{" "}
            {uiText("Change any row with its type menu in the table.")}{" "}
          </p>
          {pendingMatches.length > 0 && (
            <>
              <p>
                {pendingMatches.length === 1
                  ? uiText("One more row looks like a transfer.")
                  : `${pendingMatches.length} more rows look like transfers.`}{" "}
                {uiText("Confirm the ones that are:")}{" "}
              </p>
              <ul className="transfer-match-list">
                {pendingMatches.map((m) => {
                  const t = matchRows.get(m.index);
                  return (
                    <li key={m.index}>
                      <div>
                        <b>
                          {t?.date} ·{" "}
                          {t
                            ? money(
                                t.amount * (t.type === "expense" ? -1 : 1),
                                accountCurrency(accountById.get(t.account_id)),
                              )
                            : ""}{" "}
                          · {t?.payee || "No payee"}
                        </b>
                        {t?.notes && (
                          <span className="muted small">
                            {uiText("Notes:")} {t.notes}
                          </span>
                        )}
                        <span className="muted small">{matchLabel(m)}</span>
                        <MatchDetails match={m} accountById={accountById} />
                      </div>
                      <div className="csv-category-actions">
                        <Button
                          variant="primary"
                          type="button"
                          disabled={busy}
                          onClick={() => onDecide([m.index], "accept")}
                        >
                          {" "}
                          {uiText("Confirm")}{" "}
                        </Button>
                        <Button
                          variant="secondary"
                          type="button"
                          disabled={busy}
                          onClick={() => onDecide([m.index], "reject")}
                        >
                          {" "}
                          {uiText("Not a transfer")}{" "}
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {pendingMatches.length > 1 && (
                <div className="csv-category-actions">
                  <Button
                    variant="primary"
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      onDecide(
                        pendingMatches.map((m) => m.index),
                        "accept",
                      )
                    }
                  >
                    {" "}
                    {uiText("Confirm all")} {pendingMatches.length}
                  </Button>
                  <Button
                    variant="secondary"
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      onDecide(
                        pendingMatches.map((m) => m.index),
                        "reject",
                      )
                    }
                  >
                    {" "}
                    {uiText("None are transfers")}{" "}
                  </Button>
                </div>
              )}
            </>
          )}
        </section>
      )}
      {!!preview.length && !parseError && (
        <>
          <h3>{uiText("Review transactions")}</h3>
          <p>
            {selected.length} {uiText("selected ·")} {invalidCount}{" "}
            {uiText("invalid ·")} {duplicateCount}{" "}
            {uiText("possible duplicates")}
            {presentKinds.length > 0 &&
              ` (${presentKinds
                .map(
                  (k) =>
                    `${duplicateCounts[k]} ${uiText(DUPLICATE_LABELS[k].option).toLowerCase()}`,
                )
                .join(", ")})`}{" "}
          </p>
          {presentKinds.length > 0 && (
            <p className="muted small">
              {uiText(
                "Possible duplicates are left out unless you include them. Choose each kind separately:",
              )}
            </p>
          )}
          {presentKinds.map((kind) => (
            <label className="csv-check" key={kind}>
              <input
                type="checkbox"
                disabled={busy || done}
                checked={includeDuplicates[kind]}
                onChange={(e) =>
                  onSetIncludeDuplicates({
                    ...includeDuplicates,
                    [kind]: e.target.checked,
                  })
                }
              />{" "}
              {uiText(DUPLICATE_LABELS[kind].include)} ({duplicateCounts[kind]})
            </label>
          ))}
          <label>
            {" "}
            {uiText("Show rows")}{" "}
            <select
              value={filter}
              onChange={(e) => onSetFilter(e.target.value)}
            >
              <option value="all">
                {uiText("All rows (")}
                {preview.length})
              </option>
              <option value="invalid">
                {uiText("Invalid fields (")}
                {invalidCount})
              </option>
              <option value="duplicates">
                {" "}
                {uiText("Possible duplicates (")}
                {duplicateCount})
              </option>
              {presentKinds.map((kind) => (
                <option key={kind} value={`duplicates:${kind}`}>
                  {"  · "}
                  {uiText(DUPLICATE_LABELS[kind].option)} (
                  {duplicateCounts[kind]})
                </option>
              ))}
              <option value="selected">
                {uiText("Selected (")}
                {selected.length})
              </option>
              {matches.length > 0 && (
                <option value="transfers">
                  {" "}
                  {uiText("Transfers found (")}
                  {matches.length})
                </option>
              )}
            </select>
          </label>
          <div className="csv-table">
            <table>
              <thead>
                <tr>
                  <th>{uiText("Include")}</th>
                  <th>{uiText("Row")}</th>
                  <th>{uiText("Date")}</th>
                  <th>{uiText("Payee")}</th>
                  <th>{uiText("Notes")}</th>
                  <th>{uiText("Amount")}</th>
                  <th>{uiText("Type / transfer account")}</th>
                  <th>{uiText("Status")}</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <tr key={r.index}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Include row ${r.index + 1}`}
                        disabled={
                          busy ||
                          done ||
                          !r.transaction ||
                          skipped(r)
                        }
                        checked={
                          !!r.transaction &&
                          !excluded.has(r.index) &&
                          !skipped(r)
                        }
                        onChange={(e) =>
                          onToggleExcluded(r.index, e.target.checked)
                        }
                      />
                    </td>
                    <td>{r.index + skip + (header ? 2 : 1)}</td>
                    <td>
                      {r.transaction?.date ??
                        data[r.index]?.[options.date] ??
                        "—"}
                    </td>
                    <td>
                      {r.transaction?.payee ||
                        data[r.index]?.[options.payee] ||
                        "—"}
                    </td>
                    <td className="csv-notes">
                      {r.transaction?.notes ||
                        (options.notes >= 0
                          ? data[r.index]?.[options.notes]
                          : "") ||
                        "—"}
                    </td>
                    <td>
                      {r.transaction
                        ? money(
                            r.transaction.amount *
                              (r.transaction.type === "expense" ? -1 : 1),
                            accountCurrency(
                              accountById.get(r.transaction.account_id),
                            ),
                          )
                        : "—"}
                    </td>
                    <td>
                      <select
                        aria-label={`Transfer account for row ${r.index + skip + (header ? 2 : 1)}`}
                        disabled={busy || done}
                        value={transfers[r.index] ?? ""}
                        onChange={(e) =>
                          onChangeTransfers({
                            ...options.transfers,
                            [r.index]: e.target.value,
                          })
                        }
                      >
                        <option value="">{uiText("Income / expense")}</option>
                        <AccountOptions accounts={ledger.accounts
                          .filter((a) => a.id !== options.account)} render={(a) => (
                            <option key={a.id} value={a.id}>
                              {" "}
                              {uiText("Transfer ·")} {accountOptionLabel(a)}
                            </option>
                          )} />
                      </select>
                      {r.transaction?.type === "transfer" && (
                        <small>
                          {accountById.get(r.transaction.account_id)?.name} →{" "}
                          {
                            accountById.get(r.transaction.to_account_id ?? "")
                              ?.name
                          }
                        </small>
                      )}
                    </td>
                    <td>
                      {r.error ||
                        (appliedByIndex.has(r.index) ? (
                          <>
                            {matchLabel(appliedByIndex.get(r.index)!)}{" "}
                            <MatchDetails
                              match={appliedByIndex.get(r.index)!}
                              accountById={accountById}
                            />
                            <Button
                              variant="text"
                              type="button"
                              disabled={busy || done}
                              onClick={() => onDecide([r.index], "reject")}
                            >
                              {" "}
                              {uiText("Not a transfer")}{" "}
                            </Button>
                          </>
                        ) : matchByIndex.has(r.index) ? (
                          <>
                            {" "}
                            {uiText("Possible")}{" "}
                            {matchLabel(matchByIndex.get(r.index)!).replace(
                              /^Transfer|^Already/,
                              (w) => w.toLowerCase(),
                            )}{" "}
                            <MatchDetails
                              match={matchByIndex.get(r.index)!}
                              accountById={accountById}
                            />
                            <Button
                              variant="text"
                              type="button"
                              disabled={busy || done}
                              onClick={() => onDecide([r.index], "accept")}
                            >
                              {" "}
                              {uiText("Confirm")}{" "}
                            </Button>
                          </>
                        ) : r.duplicateKind ? (
                          uiText(DUPLICATE_LABELS[r.duplicateKind].status)
                        ) : (
                          "Ready"
                        ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
