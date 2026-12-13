import { useMemo, useState, type FormEvent } from "react";
import { Check } from "lucide-react";
import {
  homesForMove,
  moveTotals,
  planMoveToHome,
  skipCounts,
  type MoveCategoryChoice,
  type MoveRequest,
  type MoveSkipReason,
} from "./moveToHomePlan";
import {
  accountCurrency,
  money,
  type Ledger,
  type Transaction,
} from "./domain";
import { mergeDisplayCategories, type OwnedHouseholdData } from "./householdWorkspaces";
import { formatLocalizedDate, formatLocalizedNumber, translateText as uiText } from "./i18n";
import { ImportProgress } from "./ImportProgress";
import type { ScopeHousehold } from "./scope";

const MATCH = "__match__";
const PAGE = 100;

const SKIP_LABELS: Record<MoveSkipReason, string> = {
  "no-match": "No household category with the same name: {count}",
  "already-there": "Already in that household category: {count}",
  income: "Income, which stays personal: {count}",
  transfer: "Transfers: {count}",
  split: "Split across categories: {count}",
  "home-account": "On the household's own accounts, so change their category with Edit details: {count}",
  "shared-account": "On an account you already share with this household: {count}",
  "not-yours": "On someone else's account: {count}",
};

const withCount = (text: string, count: number) =>
  uiText(text).replace("{count}", formatLocalizedNumber(count));

/** Whether any selected transaction could move into a household. */
export function canMoveAnyToHome({
  items,
  ledger,
  households,
  ownedByHome,
  userId,
}: {
  items: readonly Transaction[];
  ledger: Ledger;
  households: readonly ScopeHousehold[];
  ownedByHome: Record<string, OwnedHouseholdData>;
  userId?: string;
}) {
  // Whether a row could move depends on the row, not the category picked,
  // so a row already in the trial category still counts.
  return homesForMove(households, ownedByHome).some((home) => {
    const plan = planMoveToHome({
      items,
      accounts: ledger.accounts,
      categories: [],
      homeId: home.id,
      ownedCategories: ownedByHome[home.id].categories,
      choice: { mode: "one", categoryId: ownedByHome[home.id].categories[0]?.id ?? "" },
      userId,
    });
    return (
      plan.moves.length > 0 ||
      plan.skipped.some((s) => s.reason === "already-there" || s.reason === "no-match")
    );
  });
}

/**
 * Moves many personal-card expenses into a household's own categories at
 * once. They stay on their account and count as the household's spending.
 */
export function BulkMoveToHome({
  items,
  ledger,
  households,
  ownedByHome,
  userId,
  onBusyChange,
  onClose,
  onMove,
}: {
  items: Transaction[];
  ledger: Ledger;
  households: readonly ScopeHousehold[];
  ownedByHome: Record<string, OwnedHouseholdData>;
  userId?: string;
  onBusyChange: (busy: boolean) => void;
  onClose: () => void;
  onMove: (
    requests: MoveRequest[],
    progress: (records: Transaction[]) => void,
  ) => Promise<void>;
}) {
  const homes = useMemo(() => homesForMove(households, ownedByHome), [households, ownedByHome]);
  const [homeId, setHomeId] = useState(homes[0]?.id ?? "");
  const [category, setCategory] = useState(MATCH);
  const [confirmed, setConfirmed] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [error, setError] = useState("");
  const home = homes.find((h) => h.id === homeId);
  const homeName = home?.name ?? uiText("Household");
  const ownedCategories = useMemo(
    () =>
      (ownedByHome[homeId]?.categories ?? [])
        .filter((c) => c.household_owned && c.household_id === homeId)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [ownedByHome, homeId],
  );
  const plan = useMemo(() => {
    const choice: MoveCategoryChoice =
      category === MATCH ? { mode: "match" } : { mode: "one", categoryId: category };
    return planMoveToHome({
      items,
      accounts: ledger.accounts,
      categories: mergeDisplayCategories(ledger.categories, ownedByHome),
      homeId,
      ownedCategories,
      choice,
      userId,
    });
  }, [items, ledger, ownedByHome, homeId, ownedCategories, category, userId]);
  const accountById = useMemo(
    () => new Map(ledger.accounts.map((a) => [a.id, a])),
    [ledger.accounts],
  );
  const currencyOf = (t: Transaction) => accountCurrency(accountById.get(t.account_id));
  const totals = moveTotals(plan.moves, currencyOf);
  const skipped = skipCounts(plan);
  const moving = plan.moves.length;
  const rows = plan.moves.slice(0, shown);

  function change(next: () => void) {
    next();
    setConfirmed(false);
    setShown(PAGE);
    setError("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!moving || !confirmed || busy) return;
    setBusy(true);
    onBusyChange(true);
    setError("");
    try {
      await onMove(
        plan.moves.map((m) => ({
          transactionId: m.transaction.id,
          householdId: homeId,
          categoryId: m.categoryId,
          shareAmount: m.shareAmount,
        })),
        (records) => setDone((n) => n + records.length),
      );
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : uiText("Could not move these transactions."));
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <fieldset disabled={busy} className="bulk-fields">
        <div className="form-row">
          {homes.length > 1 && (
            <label>
              {uiText("Household")}
              <select value={homeId} onChange={(e) => change(() => setHomeId(e.target.value))}>
                {homes.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {uiText("Household category")}
            <select value={category} onChange={(e) => change(() => setCategory(e.target.value))}>
              <option value={MATCH}>{uiText("Same name as now")}</option>
              <optgroup label={uiText("Put them all in")}>
                {ownedCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
        </div>
        <div className="notice move-preview">
          <p className="move-preview-lead">
            {moving
              ? withCount(
                  moving === 1
                    ? "1 expense will move to {home}."
                    : "{count} expenses will move to {home}.",
                  moving,
                ).replace("{home}", homeName)
              : uiText("None of these can move to {home} like this.").replace("{home}", homeName)}
            {moving > 0 && totals.length > 0 && (
              <> {uiText("Total")}: {totals.map((t) => money(t.amount, t.currency)).join(" + ")}</>
            )}
          </p>
          {moving > 0 && (
            <p>
              {uiText(
                "They stay on your card and keep their amounts and dates, but count as {home}'s spending under its categories. Everyone in {home} will see them. To take one back later, give it a personal category.",
              ).replaceAll("{home}", homeName)}
            </p>
          )}
          {skipped.length > 0 && (
            <p>
              {uiText("These stay as they are")}:{" "}
              {skipped.map(({ reason, count }) => withCount(SKIP_LABELS[reason], count)).join("; ")}.
            </p>
          )}
          {rows.length > 0 && (
            <ul className="move-preview-list" aria-label={uiText("Transactions that will move")}>
              {rows.map((m) => (
                <li key={m.transaction.id} className="move-preview-row">
                  <span className="move-preview-date">
                    {formatLocalizedDate(m.transaction.date)}
                  </span>
                  <span className="move-preview-main">
                    <b>{m.transaction.payee || uiText("No payee")}</b>
                    <span className="muted small">
                      {accountById.get(m.transaction.account_id)?.name ?? ""} ·{" "}
                      {m.fromName || uiText("Uncategorized")} → {m.categoryName}
                    </span>
                  </span>
                  <span className="move-preview-amount">
                    {money(m.shareAmount, currencyOf(m.transaction))}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {moving > rows.length && (
            <button type="button" className="text-button" onClick={() => setShown((n) => n + PAGE)}>
              {withCount("Show more ({count} left)", moving - rows.length)}
            </button>
          )}
          {moving > 0 && (
            <label className="selection-label">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              {uiText("Move these expenses to {home}").replace("{home}", homeName)}
            </label>
          )}
        </div>
      </fieldset>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {(busy || done > 0) && (
        <ImportProgress label={uiText("Moving transactions")} value={done} total={moving} />
      )}
      <div className="modal-actions">
        <button type="button" className="secondary" disabled={busy} onClick={onClose}>
          {uiText("Cancel")}
        </button>
        <button className="primary" disabled={busy || !moving || !confirmed}>
          {busy
            ? uiText("Moving…")
            : withCount(moving === 1 ? "Move 1 expense" : "Move {count} expenses", moving)}
          <Check size={16} />
        </button>
      </div>
    </form>
  );
}
