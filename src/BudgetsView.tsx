import { WorkspaceItemEditor, type WorkspaceItemOperations } from "./WorkspaceItemEditor";
import { translateText as uiText } from "./i18n";
import React, { useEffect, useMemo, useRef, useState } from "react";
import type { QadrBackend } from "./backendTypes";
import { isHouseholdScope, type LedgerScope, type ScopeHousehold } from "./scope";
import {
  applyPersonalSpendingExclusion,
  householdExpenseToVirtualTransaction,
  openHouseholdExpensesInRange,
  virtualHouseholdExpenseAccount,
} from "./householdWorkspaces";
import { PeriodPicker } from "./PeriodPicker";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CalendarClock,
  GripVertical,
  ListPlus,
  Pencil,
  PiggyBank,
  Plus,
  Tags,
  Trash2,
  X,
} from "lucide-react";
import { Alert, Button, EmptyState, IconButton, TextField } from "@silsilalabs/ui";
import {
  budgetForMonth,
  budgetReport,
  unbudgetedCategories,
  ownedBudgetPartRouter,
  validateBudget,
  type BudgetProgress,
} from "./budgets";
import { formatCurrencyInput, parseCurrencyMinor, mainCurrency } from "./currency";
import {
  errorMessage,
  reportingCurrency,
  shiftMonth,
  today,
  type Budget,
  type Category,
  type HouseholdExpense,
  type Ledger,
  type Transaction,
} from "./domain";
import { HelpContextButton } from "./help/ContextualHelp";
import { standardItemMenu, useItemActions } from "./itemActions";
import { applyOrder, compareOrder, planMove, type DropPosition } from "./ordering";
import { confirmDialog } from "./dialogStore";
import { itemMenuProps, type ItemMenuSpec } from "./ui/ItemMenu";
import { reorderHandleProps, reorderRowProps } from "./ui/reorder";
import { CategoryOptions } from "./CategoryOptions";
import { buildCategoryChoiceGroups, flattenPickerGroups, sortPickerGroups } from "./categoryOptions";
import { SelectField } from "./ui/SelectField";
import { isBackdropClick } from "./ui/backdropClick";

export type BudgetDraft = Omit<Budget, "id">;

export const monthLabel = (month: string) =>
  new Date(`${month}-15T12:00:00Z`).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "Asia/Dubai",
  });

const shortMonth = (month: string) =>
  new Date(`${month}-15T12:00:00Z`).toLocaleDateString("en-GB", {
    month: "short",
    year: "numeric",
    timeZone: "Asia/Dubai",
  });

/** "+AED 120 carried over" or "AED 50 overspent last time", for a row's caption. */
export function carriedCaption(carried: number, concealed: (v: number) => string) {
  if (!carried) return "";
  return carried > 0
    ? `${concealed(carried)} ${uiText("carried over")}`
    : `${concealed(-carried)} ${uiText("overspent earlier, taken from this month")}`;
}

export function budgetPeriod(b: Pick<Budget, "start_month" | "end_month">) {
  if (!b.end_month) return `Every month from ${shortMonth(b.start_month)}`;
  if (b.end_month === b.start_month) return `${shortMonth(b.start_month)} only`;
  return `${shortMonth(b.start_month)} – ${shortMonth(b.end_month)}`;
}

function CategoryIcon({ category }: { category: Category }) {
  return (
    <span
      className="category-symbol"
      style={{ color: category.color, background: category.color + "18" }}
    >
      {category.emoji || <Tags size={20} />}
    </span>
  );
}

function BudgetRow({
  row,
  concealed,
  caption,
  actions,
  lead,
  rowProps,
}: {
  row: BudgetProgress;
  concealed: (v: number) => string;
  caption?: string;
  actions?: React.ReactNode;
  lead?: React.ReactNode;
  rowProps?: React.HTMLAttributes<HTMLDivElement>;
}) {
  const pct = Number.isFinite(row.ratio) ? Math.round(row.ratio * 100) : null;
  const fill = row.budget > 0 ? Math.min(row.actual / row.budget, 1) : 1;
  return (
    <div className={`category-item budget-row ${row.status}`} {...rowProps}>
      {lead}
      <CategoryIcon category={row.category} />
      <div>
        <div className="budget-row-head">
          <b>{row.category.name}</b>
          <span className={`budget-status ${row.status}`}>
            {row.status === "over"
              ? `Over by ${concealed(-row.remaining)}`
              : `${concealed(row.remaining)} left`}
          </span>
        </div>
        <div
          className="budget-bar"
          role="progressbar"
          aria-label={`${row.category.name} budget used`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct === null ? 100 : Math.min(pct, 100)}
          aria-valuetext={
            pct === null
              ? "Spending against a zero budget"
              : `${pct}% of budget used`
          }
        >
          <span
            className={row.status}
            style={{
              width: `${(row.actual > 0 || row.budget === 0 ? fill : 0) * 100}%`,
            }}
          />
        </div>
        <p>
          {concealed(row.actual)} {uiText("of")} {concealed(row.budget)}
          {pct !== null && ` · ${pct}%`}
          {row.carried !== 0 && ` · ${carriedCaption(row.carried, concealed)}`}
          {caption && ` · ${caption}`}
        </p>
      </div>
      {actions}
    </div>
  );
}

type BoardRow = { row: BudgetProgress; budget: Budget };
type BoardMoves = { moveUp: (() => void) | null; moveDown: (() => void) | null };

/**
 * One budgets layout for every workspace: three summary tiles, this month's
 * budgets with progress (left) and every budget period (right). Me, Home and
 * Everything all render this, so a change to one changes them all.
 */
function BudgetBoard({
  month,
  report,
  monthRows,
  allBudgets,
  categoryById,
  unbudgeted,
  concealed,
  busy,
  tour,
  canAdd,
  hasCategories,
  rowCaption,
  badgesFor,
  rowActions,
  menuFor,
  reorder,
  onAdd,
  onBulkAdd,
  showAddButton = false,
}: {
  month: string;
  report: ReturnType<typeof budgetReport>;
  monthRows: BoardRow[];
  allBudgets: Budget[];
  categoryById: Map<string, Category>;
  unbudgeted: { category: Category; actual: number }[];
  concealed: (v: number) => string;
  busy: boolean;
  tour?: boolean;
  canAdd: boolean;
  hasCategories: boolean;
  rowCaption: (budget: Budget) => string;
  badgesFor: (budget: Budget) => React.ReactNode;
  rowActions: (budget: Budget, categoryName: string) => React.ReactNode;
  menuFor: (budget: Budget, title: string, moves?: BoardMoves) => ItemMenuSpec | null;
  reorder: {
    enabled: boolean;
    group: string;
    onReorder: (list: readonly Budget[], id: string, targetId: string, position: DropPosition) => void;
  };
  onAdd: (draft: Partial<BudgetDraft>) => void;
  onBulkAdd?: () => void;
  showAddButton?: boolean;
}) {
  const monthBudgets = monthRows.map((x) => x.budget);
  const left = report.totalBudget - report.totalActual;
  const overCount = report.rows.filter((r) => r.status === "over").length;
  const movesFor = (index: number): BoardMoves => {
    const id = monthBudgets[index]?.id;
    return {
      moveUp: reorder.enabled && index > 0
        ? () => reorder.onReorder(monthBudgets, id, monthBudgets[index - 1].id, "before")
        : null,
      moveDown: reorder.enabled && index < monthBudgets.length - 1
        ? () => reorder.onReorder(monthBudgets, id, monthBudgets[index + 1].id, "after")
        : null,
    };
  };
  const menuProps = (budget: Budget, title: string, moves?: BoardMoves) => {
    const menu = menuFor(budget, title, moves);
    return menu ? itemMenuProps(() => menu) : {};
  };
  return (
    <>
      <section className="stats" data-tour={tour ? "budgets-summary" : undefined}>
        <article className="stat net">
          <div className="stat-label">
            {" "}
            {uiText("Budgeted")} <PiggyBank size={17} />
          </div>
          <h2>{concealed(report.totalBudget)}</h2>
          <small>
            {report.rows.length}{" "}
            {report.rows.length === 1 ? "category" : "categories"}{" "}
            <span>{monthLabel(month)}</span>
          </small>
          <div className="stat-decoration" />
        </article>
        <article className="stat">
          <div className="stat-label">{uiText("Spent against budgets")}</div>
          <h2>{concealed(report.totalActual)}</h2>
          <small>
            {report.totalBudget > 0
              ? `${Math.round((report.totalActual / report.totalBudget) * 100)}% used`
              : uiText("No limits set")}{" "}
            <span>
              {report.unbudgeted > 0
                ? `${concealed(report.unbudgeted)} unbudgeted`
                : uiText("All spending budgeted")}
            </span>
          </small>
        </article>
        <article className="stat">
          <div className="stat-label">
            {left < 0 ? uiText("Over budget") : uiText("Left to spend")}
          </div>
          <h2 className={left < 0 ? "budget-over-text" : undefined}>
            {concealed(Math.abs(left))}
          </h2>
          <small>
            {overCount
              ? `${overCount} ${overCount === 1 ? "category" : "categories"} over`
              : uiText("Nothing over budget")}
          </small>
        </article>
      </section>
      <div className="category-grid budget-grid">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>{monthLabel(month)}</h2>
              <p>{uiText("Spending against each category's monthly limit")}</p>
            </div>
            {onBulkAdd && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                leadingIcon={ListPlus}
                disabled={busy}
                onClick={onBulkAdd}
              >
                {uiText("Add several")}
              </Button>
            )}
            {showAddButton && canAdd && hasCategories && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                leadingIcon={Plus}
                disabled={busy}
                onClick={() => onAdd({ start_month: month })}
              >
                {uiText("Add budget")}
              </Button>
            )}
            <span className="count">{report.rows.length}</span>
          </div>
          {monthRows.map(({ row, budget }, index) => {
            const moves = movesFor(index);
            return (
              <BudgetRow
                key={row.category.id}
                row={row}
                concealed={concealed}
                caption={rowCaption(budget)}
                rowProps={{
                  ...reorderRowProps(budget.id, reorder.group),
                  ...menuProps(budget, `${row.category.name} ${uiText("budget")}`, moves),
                }}
                lead={
                  reorder.enabled && monthBudgets.length > 1 ? (
                    <button
                      {...reorderHandleProps({
                        id: budget.id,
                        group: reorder.group,
                        label: `${uiText("Drag to reorder")} ${row.category.name}`,
                        disabled: busy,
                        onDrop: (targetId, position) =>
                          reorder.onReorder(monthBudgets, budget.id, targetId, position),
                        onStep: (delta) => (delta < 0 ? moves.moveUp : moves.moveDown)?.(),
                      })}
                    >
                      <GripVertical size={15} aria-hidden />
                    </button>
                  ) : null
                }
                actions={rowActions(budget, row.category.name)}
              />
            );
          })}
          {!report.rows.length && (
            <EmptyState
              className="empty"
              icon={PiggyBank}
              title={`${uiText("No budgets for")} ${monthLabel(month)}`}
              description={
                hasCategories
                  ? uiText("Set a monthly limit for a category to track your spending against it.")
                  : uiText("Create a category first, then give it a monthly limit.")
              }
              action={
                canAdd && hasCategories ? (
                  <Button
                    type="button"
                    variant="primary"
                    className="empty-cta"
                    leadingIcon={Plus}
                    disabled={busy}
                    onClick={() => onAdd({ start_month: month })}
                  >
                    {uiText("Add budget")}
                  </Button>
                ) : undefined
              }
            />
          )}
        </section>
        <div className="budget-side">
          {unbudgeted.length > 0 && (
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <h2>{uiText("Not budgeted yet")}</h2>
                  <p>{uiText("Categories with spending this month but no limit")}</p>
                </div>
              </div>
              {unbudgeted.map(({ category, actual }) => (
                <div className="category-item" key={category.id}>
                  <CategoryIcon category={category} />
                  <div>
                    <b>{category.name}</b>
                    <p>
                      {concealed(actual)} {uiText("spent")}
                    </p>
                  </div>
                  {canAdd && (
                    <Button
                      type="button"
                      variant="text"
                      size="sm"
                      trailingIcon={ArrowRight}
                      disabled={busy}
                      onClick={() => onAdd({ category_id: category.id, start_month: month })}
                    >
                      {uiText("Set budget")}
                    </Button>
                  )}
                </div>
              ))}
            </section>
          )}
          <section className="panel">
            <div className="panel-heading">
              <div>
                <h2>{uiText("All budgets")}</h2>
                <p>{uiText("Past, current and upcoming limits")}</p>
              </div>
              <span className="count">{allBudgets.length}</span>
            </div>
            {allBudgets.map((b) => {
              const category = categoryById.get(b.category_id);
              if (!category) return null;
              return (
                <div
                  className="category-item"
                  key={b.id}
                  {...menuProps(b, `${category.name} · ${budgetPeriod(b)}`)}
                >
                  <CategoryIcon category={category} />
                  <div>
                    <b>
                      <span>{category.name}</span> {badgesFor(b)}
                    </b>
                    <p>
                      {concealed(b.amount)} {uiText("a month ·")} {budgetPeriod(b)}
                    </p>
                  </div>
                  {rowActions(b, category.name)}
                </div>
              );
            })}
            {!allBudgets.length && (
              <EmptyState
                className="empty"
                icon={PiggyBank}
                title={uiText("No budgets yet")}
                description={uiText("Budgets repeat every month until you give them an end month.")}
              />
            )}
          </section>
        </div>
      </div>
    </>
  );
}

/** Ended before the month on screen. */
const closedBefore = (budget: Budget, month: string) =>
  !!budget.end_month && budget.end_month < month;

const sortAllBudgets = (list: readonly Budget[], categoryById: Map<string, Category>) =>
  list
    .slice()
    .sort(
      (a, b) =>
        (categoryById.get(a.category_id)?.name ?? "").localeCompare(
          categoryById.get(b.category_id)?.name ?? "",
        ) || b.start_month.localeCompare(a.start_month),
    );

const orderMonthRows = (rows: readonly BudgetProgress[], budgets: readonly Budget[], month: string): BoardRow[] =>
  rows
    .map((row, i) => ({ row, i, budget: budgetForMonth(budgets as Budget[], row.category.id, month)! }))
    .filter((x) => !!x.budget)
    .sort((a, b) => compareOrder(a.budget, b.budget) || a.i - b.i)
    .map(({ row, budget }) => ({ row, budget }));

export function BudgetsPage({
  ledger,
  workspaceItemOperations,
  month,
  onMonthChange,
  concealed,
  busy,
  onAdd,
  onEdit,
  onDelete,
  onBulkAdd,
  onOpenHelpArticle,
  ownedBackend,
  households,
  householdExpenses = [],
  ownedCreateSignal = 0,
  scope = "all",
}: {
  ledger: Ledger;
  workspaceItemOperations?: WorkspaceItemOperations;
  month: string;
  onMonthChange: (month: string) => void;
  concealed: (v: number, currency?: string) => string;
  ownedBackend?: OwnedBudgetBackend | null;
  households?: ScopeHousehold[];
  householdExpenses?: HouseholdExpense[];
  ownedCreateSignal?: number;
  scope?: LedgerScope;
  busy: boolean;
  onAdd: (draft?: Partial<BudgetDraft>) => void;
  onEdit: (budget: Budget) => void;
  onDelete: (budget: Budget) => void;
  onBulkAdd?: () => void;
  onOpenHelpArticle?: (articleId: string) => void;
}) {
  const actions = useItemActions();
  const repCurr = reportingCurrency(ledger);
  const [owned, setOwned] = useState<Record<string, OwnedBudgetData>>({});
  const [ownedError, setOwnedError] = useState("");
  const [moving, setMoving] = useState<{ budget: Budget; categoryName: string } | null>(null);
  const [ownedRevision, reloadOwned] = useState(0);
  const [ownedForm, setOwnedForm] = useState<OwnedForm | null>(null);
  const [ownedSaving, setOwnedSaving] = useState(false);
  const moveButton = (budget: Budget, categoryName: string) => workspaceItemOperations && (
    <Button
      variant="text"
      aria-label={`${uiText("Move budget")}: ${categoryName}`}
      disabled={busy || ownedSaving}
      onClick={() => setMoving({ budget, categoryName })}
    >
      {uiText("Move")}
    </Button>
  );
  useEffect(() => {
    let active = true;
    setOwned({});
    setOwnedError("");
    if (!ownedBackend?.loadOwnedBudgets) return;
    const homes = (households ?? []).filter((home) => scope === "all" || scope === home.id);
    void Promise.allSettled(homes.map(async (home) => [
      home.id, await ownedBackend.loadOwnedBudgets!(home.id),
    ] as const)).then((results) => {
      if (!active) return;
      const records: Record<string, OwnedBudgetData> = {};
      for (const result of results) {
        if (result.status === "rejected") setOwnedError(errorMessage(result.reason));
        else if (result.value[1]) records[result.value[0]] = result.value[1];
      }
      setOwned(records);
    });
    return () => { active = false; };
  }, [ownedBackend, households, scope, ownedRevision]);
  useEffect(() => { setOwnedForm(null); }, [scope]);

  const inHouseholdWorkspace = isHouseholdScope(scope);
  // The page's own "Add budget" button bumps this counter. Only a press made
  // while this page is open counts, so opening Budgets (or switching to Home)
  // later never pops the form open by itself.
  const handledCreateSignal = useRef(ownedCreateSignal);
  const signalScope = useRef(scope);
  useEffect(() => {
    if (signalScope.current !== scope) {
      // A press waiting for one workspace never opens the form in another.
      signalScope.current = scope;
      handledCreateSignal.current = ownedCreateSignal;
      return;
    }
    if (ownedCreateSignal === handledCreateSignal.current) return;
    const data = inHouseholdWorkspace ? owned[scope] : undefined;
    if (inHouseholdWorkspace && !data && !ownedError) return; // Still loading: open once it arrives.
    handledCreateSignal.current = ownedCreateSignal;
    if (data?.enabled && data.can_write && ownedBackend?.saveOwnedBudget) {
      setOwnedForm({ homeId: scope });
    }
  }, [ownedCreateSignal, inHouseholdWorkspace, scope, owned, ownedError, ownedBackend]);

  const visibleHomes = useMemo(() => (households ?? []).filter((h) =>
    (scope === "all" || scope === h.id) &&
    (owned[h.id]?.enabled || !!owned[h.id]?.budgets.length)), [households, scope, owned]);
  const ownedCategoryIds = useMemo(
    () => new Set(visibleHomes.flatMap((h) => owned[h.id].categories.map((c) => c.id))),
    [visibleHomes, owned],
  );
  const legacyLedger = useMemo(
    () => ({
      ...ledger,
      transactions: applyPersonalSpendingExclusion(ledger.transactions, ownedCategoryIds),
    }),
    [ledger, ownedCategoryIds],
  );
  const routeOwnedPart = useMemo(() => ownedBudgetPartRouter(
    ledger.accounts,
    visibleHomes.flatMap((h) => owned[h.id].categories),
    new Set(visibleHomes.map((h) => h.id)),
  ), [ledger.accounts, visibleHomes, owned]);
  const legacyOptions = useMemo(() => ({
    reportingCurrency: repCurr,
    includePart: (tx: Transaction, categoryId: string | null) => !routeOwnedPart(tx, categoryId),
  }), [repCurr, routeOwnedPart]);
  const report = useMemo(
    () => budgetReport(legacyLedger, month, month, legacyOptions),
    [legacyLedger, month, legacyOptions],
  );
  const unbudgeted = useMemo(
    () => unbudgetedCategories(legacyLedger, month, legacyOptions).filter((row) => !row.category.household_owned),
    [legacyLedger, month, legacyOptions],
  );
  const budgets = ledger.budgets ?? [];
  const categoryById = new Map(ledger.categories.map((c) => [c.id, c]));
  const allBudgets = sortAllBudgets(budgets, categoryById);
  const budgetMonths = useMemo(() => {
    // Dot every month that has at least one budget, so gaps are easy to spot.
    const set = new Set<string>();
    for (const b of [...budgets, ...visibleHomes.flatMap((h) => owned[h.id].budgets)]) {
      if (!/^\d{4}-\d{2}$/.test(b.start_month)) continue;
      const last = b.end_month || shiftMonth(month, 60);
      for (let m = b.start_month; m <= last; m = shiftMonth(m, 1)) set.add(m);
    }
    return set;
  }, [budgets, month, owned, visibleHomes]);
  const monthRows = useMemo(() => orderMonthRows(report.rows, budgets, month), [report.rows, budgets, month]);

  const updateOwned = (homeId: string, change: (list: Budget[]) => Budget[]) =>
    setOwned((previous) => !previous[homeId] ? previous : ({
      ...previous,
      [homeId]: { ...previous[homeId], budgets: change(previous[homeId].budgets) },
    }));
  async function ownedWrite(work: () => Promise<void>) {
    setOwnedSaving(true);
    setOwnedError("");
    try { await work(); }
    catch (err) { setOwnedError(errorMessage(err)); }
    finally { setOwnedSaving(false); }
  }

  const personalBoard = (tour: boolean) => (
    <BudgetBoard
      month={month}
      report={report}
      monthRows={monthRows}
      allBudgets={allBudgets}
      categoryById={categoryById}
      unbudgeted={unbudgeted}
      concealed={concealed}
      busy={busy}
      tour={tour}
      canAdd
      hasCategories={ledger.categories.length > 0}
      rowCaption={(budget) => budget.household_id ? `${budgetPeriod(budget)} · ${uiText("Shared-in")}` : budgetPeriod(budget)}
      badgesFor={(b) => <>
        {b.household_id && <span className="shared-badge">{uiText("Shared-in")}</span>}
        {b.rollover && <span className="shared-badge">{uiText("Carries over")}</span>}
        {closedBefore(b, month) && <span className="shared-badge">{uiText("Closed")}</span>}
      </>}
      rowActions={(budget, name) => (
        <>
          {moveButton(budget, name)}
          <IconButton
            icon={Pencil}
            label={`Edit ${name} budget ${budgetPeriod(budget)}`}
            variant="text"
            size="sm"
            disabled={busy}
            onClick={() => onEdit(budget)}
          />
          <IconButton
            icon={Trash2}
            label={`Delete ${name} budget ${budgetPeriod(budget)}`}
            variant="text"
            size="sm"
            disabled={busy}
            onClick={() => onDelete(budget)}
          />
        </>
      )}
      menuFor={(budget, title, moves) => standardItemMenu(actions, "budget", budget, title, moves ?? {})}
      reorder={{
        enabled: actions.canReorder,
        group: "budgets-month",
        onReorder: (list, id, targetId, position) => actions.reorder("budget", list, id, targetId, position),
      }}
      onAdd={(draft) => onAdd(draft)}
      onBulkAdd={onBulkAdd}
    />
  );

  const householdBoard = (house: ScopeHousehold) => {
    const data = owned[house.id];
    const canWrite = !!(data.enabled && data.can_write && ownedBackend?.saveOwnedBudget);
    const canDelete = canWrite && !!ownedBackend?.deleteOwnedBudget;
    const canOrder = canWrite && !!ownedBackend?.orderOwnedBudgets;
    const homeLedger = householdBudgetLedger(ledger, data, openHouseholdExpensesInRange(householdExpenses, house.id));
    const options = {
      reportingCurrency: data.currency,
      includePart: (tx: Transaction, categoryId: string | null) => routeOwnedPart(tx, categoryId) === house.id,
    };
    const homeReport = budgetReport(homeLedger, month, month, options);
    const homeUnbudgeted = unbudgetedCategories(homeLedger, month, options);
    const homeCategories = new Map(data.categories.map((c) => [c.id, c]));
    const amount = (v: number) => concealed(v, data.currency);
    const busyNow = busy || ownedSaving;
    const edit = (budget: Budget) => setOwnedForm({ homeId: house.id, item: budget });
    const end = (budget: Budget) => setOwnedForm({ homeId: house.id, item: budget, ending: true });
    const remove = (budget: Budget, name: string) => void ownedWrite(async () => {
      const ok = await confirmDialog({
        title: uiText("Delete this budget?"),
        message: `${name} · ${budgetPeriod(budget)}. ${uiText("Your transactions are not affected.")}`,
        confirmLabel: uiText("Delete budget"),
        tone: "danger",
      });
      if (!ok) return;
      await ownedBackend!.deleteOwnedBudget!(house.id, budget.id);
      updateOwned(house.id, (list) => list.filter((b) => b.id !== budget.id));
    });
    const reorderOwned = (list: readonly Budget[], id: string, targetId: string, position: DropPosition) => {
      const updates = planMove(list, id, targetId, position);
      if (!updates.length) return;
      void ownedWrite(async () => {
        await ownedBackend!.orderOwnedBudgets!(house.id, updates);
        updateOwned(house.id, (all) => applyOrder(all, updates));
      });
    };
    return (
      <BudgetBoard
        month={month}
        report={homeReport}
        monthRows={orderMonthRows(homeReport.rows, data.budgets, month)}
        allBudgets={sortAllBudgets(data.budgets, homeCategories)}
        categoryById={homeCategories}
        unbudgeted={homeUnbudgeted}
        concealed={amount}
        busy={busyNow}
        canAdd={canWrite}
        hasCategories={data.categories.length > 0}
        rowCaption={budgetPeriod}
        badgesFor={(b) => closedBefore(b, month) && <span className="shared-badge">{uiText("Closed")}</span>}
        rowActions={(budget, name) => canWrite && (
          <>
            {moveButton(budget, name)}
            {!budget.end_month && (
              <Button
                variant="text"
                aria-label={`${uiText("End budget")}: ${name}`}
                disabled={busyNow}
                onClick={() => end(budget)}
              >
                {uiText("End")}
              </Button>
            )}
            <IconButton
              icon={Pencil}
              label={`Edit ${name} budget ${budgetPeriod(budget)}`}
              variant="text"
              size="sm"
              disabled={busyNow}
              onClick={() => edit(budget)}
            />
            {canDelete && (
              <IconButton
                icon={Trash2}
                label={`Delete ${name} budget ${budgetPeriod(budget)}`}
                variant="text"
                size="sm"
                disabled={busyNow}
                onClick={() => remove(budget, name)}
              />
            )}
          </>
        )}
        menuFor={(budget, title, moves) => !canWrite ? null : {
          title,
          actions: [
            { label: "Edit", icon: Pencil, onSelect: () => edit(budget), disabled: busyNow },
            !budget.end_month && { label: "End budget", icon: CalendarClock, onSelect: () => end(budget), disabled: busyNow },
            moves?.moveUp && { label: "Move up", icon: ArrowUp, onSelect: moves.moveUp, disabled: busyNow },
            moves?.moveDown && { label: "Move down", icon: ArrowDown, onSelect: moves.moveDown, disabled: busyNow },
            canDelete && {
              label: "Delete budget", icon: Trash2, danger: true, disabled: busyNow,
              onSelect: () => remove(budget, homeCategories.get(budget.category_id)?.name ?? uiText("Category")),
            },
          ],
        }}
        reorder={{ enabled: canOrder, group: `owned-budgets-${house.id}`, onReorder: reorderOwned }}
        onAdd={(draft) => setOwnedForm({ homeId: house.id, draft })}
        showAddButton={!inHouseholdWorkspace}
      />
    );
  };

  const formHome = ownedForm ? owned[ownedForm.homeId] : undefined;
  const hasPersonal = budgets.length > 0 || report.rows.length > 0 || report.unbudgeted > 0;
  const showPersonal = !inHouseholdWorkspace || visibleHomes.length === 0 || hasPersonal;

  return (
    <>
      {moving && workspaceItemOperations && (
        <WorkspaceItemEditor kind="budget" budget={moving.budget} categoryName={moving.categoryName}
          homes={households ?? []}
          operations={{ ...workspaceItemOperations, moveBudget: async (...args) => {
            await workspaceItemOperations.moveBudget(...args);
            reloadOwned((value) => value + 1);
          }}}
          onClose={() => setMoving(null)} />
      )}
      {ownedForm && formHome && ownedBackend?.saveOwnedBudget && (
        <BudgetEditorModal
          ledger={householdBudgetLedger(ledger, formHome, [])}
          item={ownedForm.item}
          currency={formHome.currency}
          draft={{ start_month: month, ...ownedForm.draft }}
          busy={ownedSaving}
          owned
          ending={ownedForm.ending}
          selectedMonth={month}
          onClose={() => { if (!ownedSaving) setOwnedForm(null); }}
          onSave={async (draft, id) => {
            const homeId = ownedForm.homeId;
            setOwnedSaving(true);
            try {
              const saved = await ownedBackend.saveOwnedBudget!(homeId, formHome.currency, draft, id);
              updateOwned(homeId, (list) => [...list.filter((b) => b.id !== saved.id), saved]
                .sort((a, b) => a.start_month.localeCompare(b.start_month) || a.id.localeCompare(b.id)));
              setOwnedForm(null);
            } finally {
              setOwnedSaving(false);
            }
          }}
        />
      )}
      <div className="period-row">
        <PeriodPicker
          label="Budget month"
          month={month}
          currentMonth={today().slice(0, 7)}
          activeMonths={budgetMonths}
          onChange={(next) => onMonthChange(next.month)}
        />
        <span className="muted">
          {uiText("Budgets compare against expenses only")}
          {(report.estimatedCount ?? 0) > 0 &&
            ` · includes ${report.estimatedCount} estimated ${report.estimatedCount === 1 ? "amount" : "amounts"}`}
        </span>
        {onOpenHelpArticle && (
          <HelpContextButton
            articleId="budgets-vs-actual"
            topicLabel={uiText("Budgets")}
            onOpenHelpArticle={onOpenHelpArticle}
          />
        )}
      </div>
      {ownedError && <p className="error" role="alert">{ownedError}</p>}
      {inHouseholdWorkspace && visibleHomes.map((house) => (
        <section key={house.id} className="budget-workspace" aria-label={`${house.name} ${uiText("household-owned budgets")}`}>
          {householdBoard(house)}
        </section>
      ))}
      {showPersonal && (
        <section className="budget-workspace" aria-label={uiText(inHouseholdWorkspace ? "Shared from a personal workspace" : "Personal and shared-in budgets")}>
          {visibleHomes.length > 0 && (
            <div className="accounts-section-head">
              <h2>
                {inHouseholdWorkspace
                  ? uiText("Shared from a personal workspace")
                  : uiText("Personal and shared-in budgets")}
              </h2>
            </div>
          )}
          {personalBoard(true)}
        </section>
      )}
      {!inHouseholdWorkspace && visibleHomes.map((house) => (
        <section key={house.id} className="budget-workspace" aria-label={`${house.name} ${uiText("household-owned budgets")}`}>
          <div className="accounts-section-head">
            <h2>{house.name} · {uiText("Owned by this household")}</h2>
            <span className="muted">
              {uiText("Counts expenses from household-owned accounts and household-attributed personal card charges.")}
            </span>
          </div>
          {householdBoard(house)}
        </section>
      ))}
    </>
  );
}

export function BudgetReportPanel({
  ledger,
  startMonth,
  endMonth,
  rangeLabel,
  concealed,
  onManage,
}: {
  ledger: Ledger;
  startMonth: string;
  endMonth: string;
  rangeLabel: string;
  concealed: (v: number) => string;
  onManage: () => void;
}) {
  const report = useMemo(
    () => budgetReport(ledger, startMonth, endMonth),
    [ledger, startMonth, endMonth],
  );
  const multiMonth = report.months.length > 1;
  return (
    <section className="panel budget-report">
      <div className="panel-heading">
        <div>
          <h2>{uiText("Budget vs actual")}</h2>
          <p>
            {rangeLabel}
            {multiMonth && " · budgets add up across the months they cover"}
          </p>
        </div>
        <Button variant="text" onClick={onManage}>
          {" "}
          {uiText("Manage budgets")} <ArrowRight size={15} />
        </Button>
      </div>
      {report.rows.length > 0 ? (
        <>
          <div className="panel-bleed filters">
            <b>
              {uiText("Budgeted")} {concealed(report.totalBudget)}
            </b>
            <b>
              {uiText("Spent")} {concealed(report.totalActual)}
            </b>
            <b
              className={
                report.totalActual > report.totalBudget
                  ? "budget-over-text"
                  : undefined
              }
            >
              {report.totalActual > report.totalBudget
                ? `Over ${concealed(report.totalActual - report.totalBudget)}`
                : `Left ${concealed(report.totalBudget - report.totalActual)}`}
            </b>
            {report.unbudgeted > 0 && (
              <span className="muted">
                {" "}
                {uiText("Unbudgeted spending")} {concealed(report.unbudgeted)}
              </span>
            )}
          </div>
          {report.rows.map((row) => (
            <BudgetRow
              key={row.category.id}
              row={row}
              concealed={concealed}
              caption={
                multiMonth
                  ? `${row.budgetedMonths} of ${report.months.length} months budgeted`
                  : undefined
              }
            />
          ))}
        </>
      ) : (
        <div className="empty">
          <PiggyBank size={28} />
          <h3>{uiText("No budgets in this period")}</h3>
          <p>
            {" "}
            {uiText(
              "Set monthly limits per category to compare them with your spending.",
            )}{" "}
          </p>
        </div>
      )}
    </section>
  );
}

type OwnedBudgetBackend = Pick<QadrBackend, "loadOwnedBudgets" | "saveOwnedBudget" | "deleteOwnedBudget" | "orderOwnedBudgets">;
type OwnedBudgetData = NonNullable<Awaited<ReturnType<NonNullable<QadrBackend["loadOwnedBudgets"]>>>>;
type OwnedForm = { homeId: string; item?: Budget; ending?: boolean; draft?: Partial<BudgetDraft> };

/** The ledger a household's own budgets are measured against. */
function householdBudgetLedger(ledger: Ledger, data: OwnedBudgetData, householdExpenses: HouseholdExpense[]): Ledger {
  const virtualCurrencies = [...new Set(householdExpenses.map((e) => e.currency || mainCurrency()))];
  return {
    ...ledger,
    accounts: [
      ...ledger.accounts,
      ...virtualCurrencies.map(virtualHouseholdExpenseAccount),
    ],
    transactions: [
      ...ledger.transactions,
      ...householdExpenses.map(householdExpenseToVirtualTransaction),
    ],
    categories: data.categories,
    budgets: data.budgets,
  };
}

export function BudgetEditorModal({
  ledger,
  item,
  draft,
  busy,
  onClose,
  onSave,
  currency,
  owned = false,
  ending = false,
  selectedMonth,
  allowRollover = false,
}: {
  ledger: Ledger;
  item?: Budget;
  currency?: string;
  owned?: boolean;
  /** Offers "carry leftovers into next month" (personal budgets on Supabase or demo). */
  allowRollover?: boolean;
  ending?: boolean;
  selectedMonth?: string;
  draft?: Partial<BudgetDraft>;
  busy: boolean;
  onClose: () => void;
  onSave: (value: BudgetDraft, id?: string) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [repeats, setRepeats] = useState(
    !ending && (item ? !item.end_month : !draft?.end_month),
  );
  const showRollover = allowRollover && !owned && !ending;
  const [rollover, setRollover] = useState(
    Boolean(item ? item.rollover : draft?.rollover),
  );
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const initial = item ?? draft ?? {};
  // Prefer a category that is still free in the starting month so a new budget does not clash.
  // The first category without a budget, as the picker lists them.
  const pickerOrder = flattenPickerGroups(
    sortPickerGroups(buildCategoryChoiceGroups({ categories: ledger.categories })),
  );
  const defaultCategory =
    initial.category_id ??
    (
      pickerOrder.find(
        (c) =>
          !initial.start_month ||
          !budgetForMonth(ledger.budgets ?? [], c.id, initial.start_month),
      ) ?? pickerOrder[0]
    )?.id;
  const repCurr = currency ?? reportingCurrency(ledger);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const f = new FormData(e.currentTarget),
      s = (key: string) => String(f.get(key) ?? "").trim();
    try {
      const value: BudgetDraft = {
        category_id: ending && item ? item.category_id : s("category_id"),
        amount: ending && item ? item.amount : parseCurrencyMinor(s("amount"), repCurr),
        start_month: ending && item ? item.start_month : s("start_month"),
        end_month: repeats ? null : s("end_month") || null,
      };
      // Only send the field when it is on, or when the budget already has it,
      // so saving works before the database has the rollover column.
      if (showRollover && (rollover || typeof item?.rollover === "boolean"))
        value.rollover = rollover;
      if (!repeats && !value.end_month)
        throw new Error("Choose an end month, or let the budget repeat.");
      validateBudget({ ...value, id: item?.id }, ledger);
      await onSave(value, item?.id);
    } catch (err) {
      const message = errorMessage(err);
      setError(
        rollover && /rollover/i.test(message)
          ? uiText("Carrying over needs the latest database update. Untick it to save for now.")
          : message,
      );
    }
  }
  return (
    <dialog
      ref={dialog}
      className="modal"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (isBackdropClick(e)) onClose();
      }}
      aria-labelledby="budget-modal-title"
    >
      <div className="modal-head">
        <div>
          <span className="eyebrow">{uiText("SPEND WITH INTENTION")}</span>
          <h2 id="budget-modal-title">
            {ending ? uiText("End household budget") : owned ? uiText(item ? "Edit household budget" : "Add household budget") : <>{item ? uiText("Edit") : uiText("Add")} {uiText("budget")}</>}
          </h2>
        </div>
        <IconButton
          icon={X}
          variant="ghost"
          size="sm"
          disabled={busy}
          label={uiText("Close dialog")}
          onClick={onClose}
        />
      </div>
      <form onSubmit={submit}>
        {ending && <p>{uiText("Choose the final month this budget applies to. Earlier months and transaction history stay in place.")}</p>}
        <div hidden={ending}>
        {!ledger.categories.length && (
          <Alert tone="info">
            {uiText("Create a category first to set a budget.")}
          </Alert>
        )}
        <SelectField
          label={uiText("Category")}
          name="category_id"
          required={!ending}
          disabled={ending}
          defaultValue={defaultCategory}
        >
          <CategoryOptions categories={ledger.categories} />
        </SelectField>
        <TextField
          label={<>{uiText("Monthly limit")} <span className="muted">{repCurr}</span></>}
          name="amount"
          required={!ending}
          disabled={ending}
          autoFocus={!ending}
          inputMode="decimal"
          placeholder={formatCurrencyInput(0, repCurr)}
          defaultValue={
            initial.amount !== undefined
              ? formatCurrencyInput(initial.amount, repCurr)
              : ""
          }
        />
        </div>
        <div className="form-row">
          <div hidden={ending}>
            <TextField
              label={uiText("Starts")}
              name="start_month"
              type="month"
              placeholder="YYYY-MM"
              pattern="[0-9]{4}-[0-9]{2}"
              required={!ending}
              disabled={ending}
              min="1970-01"
              max="2100-12"
              defaultValue={initial.start_month}
            />
          </div>
          <TextField
            label={uiText(ending ? "Final month" : "Ends")}
            name="end_month"
            type="month"
            placeholder="YYYY-MM"
            pattern="[0-9]{4}-[0-9]{2}"
            min="1970-01"
            max="2100-12"
            disabled={repeats}
            required={!repeats}
            defaultValue={ending && item ? (selectedMonth && selectedMonth > item.start_month ? selectedMonth : item.start_month) : initial.end_month ?? ""}
          />
        </div>
        <label className="budget-check" hidden={ending}>
          <input
            type="checkbox"
            checked={repeats}
            onChange={(e) => setRepeats(e.target.checked)}
          />{" "}
          {uiText("Repeat every month with no end date")}{" "}
        </label>
        {showRollover && (
          <label className="budget-check">
            <input
              type="checkbox"
              name="rollover"
              checked={rollover}
              onChange={(e) => setRollover(e.target.checked)}
            />{" "}
            {uiText("Carry what's left into next month")}{" "}
          </label>
        )}
        {showRollover && rollover && (
          <p className="form-hint">
            {uiText(
              "Money left at the end of a month is added to the next month's limit. Overspending is taken from the next month.",
            )}
          </p>
        )}
        <p className="form-hint" hidden={ending}>
          {" "}
          {uiText(
            "Only expenses count toward a budget. Editing the amount changes every month this budget covers; to change it from a later month, give this budget an end month and add a new one.",
          )}{" "}
        </p>
        {error && (
          <Alert tone="danger" className="error">
            {error}
          </Alert>
        )}
        <div className="modal-actions">
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={onClose}
          >
            {uiText("Cancel")}
          </Button>
          <Button
            type="submit"
            variant="primary"
            loading={busy}
            disabled={busy || !ledger.categories.length}
          >
            {busy ? uiText("Saving…") : uiText(ending ? "End budget" : "Save budget")}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
