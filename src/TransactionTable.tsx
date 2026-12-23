import { shiftHeld, toggleWithRange } from "./rangeSelect";
import { OwnedExpenseCategoryDialog, ownedExpenseHome } from "./OwnedExpenseCategory";
import type { QadrBackend } from "./backendTypes";
import { accountPeriodBreakdown } from "./householdWorkspaces";
import { AccountOptions } from "./AccountOptions";
import { translateText as uiText } from "./i18n";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUp,
  BellRing,
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  MessageSquareText,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  GripVertical,
  Paperclip,
  Pencil,
  ReceiptText,
  Trash2,
} from "lucide-react";
import {
  ActionMenu,
  Button,
  EmptyState,
  IconButton,
  SegmentedControl,
  Checkbox,
  SearchField,
  InlineCombobox,
} from "@silsilalabs/ui";
import {
  formatCurrency,
  formatOriginalCurrencyPill,
  normalizeCurrencyCode,
} from "./currency";
import {
  accountCurrency,
  reportingCurrency,
  today,
  type Category,
  type Kind,
  type HouseholdSettlement,
  type Ledger,
  type Transaction,
} from "./domain";
import { collectLedgerTags } from "./enrichment";
import { downloadBlob, transactionsToCsv } from "./export";
import {
  buildRegister,
  entryCategory,
  entryNotes,
  entryPayee,
  filterRegister,
  groupByDay,
  sortRegister,
  type RegisterEntry,
  type SortDir,
  type SortKey,
} from "./register";
import { useDensity } from "./density";
import { useLocale } from "./i18n";
import "./transactionTable.css";
import { standardItemMenu, useItemActions } from "./itemActions";
import type { DropPosition } from "./ordering";
import { itemMenuProps } from "./ui/ItemMenu";
import { reorderHandleProps, reorderRowProps } from "./ui/reorder";
import {
  drillThroughLabel,
  matchesDrillThrough,
  type ReportTransactionDrillThrough,
} from "./reportsDrillThrough";
import { brandFilePrefix } from "./brand";
import { CategoryOptions, useCategoryChoiceOptions } from "./CategoryOptions";
import { CATEGORY_EMPTY_LABELS } from "./categoryOptions";
import { settlementsByTransaction, transferSettleUpBadge } from "./transferSettleUp";
import { SelectField } from "./ui/SelectField";
import { formatDate, formatDayHeading } from "./dates";

const DEFAULT_PAGE_SIZE = 100;
const PAGE_SIZE_OPTIONS = [50, 100, 250] as const;
const SORT_KEYS: SortKey[] = [
  "date",
  "account",
  "payee",
  "notes",
  "category",
  "payment",
  "deposit",
  "balance",
];

export function TransactionsPanel({
  ledger,
  visibleTransactions,
  from,
  to,
  hidden,
  busy,
  loading,
  search,
  onSearch,
  accountFilter,
  onAccountFilter,
  categoryFilter: controlledCategoryFilter,
  onCategoryFilter,
  kindFilter,
  onKindFilter,
  attributionFilter = "all",
  onAttributionFilter,
  displayCategories,
  households = [],
  settlements = [],
  selected,
  onSelectionChange,
  onImport,
  onImportSms,
  onImportPdf,
  pendingAlertCount = 0,
  estimatedCount = 0,
  onOpenConfirmAmounts,
  onOpenCaptureAlerts,
  onEditSelected,
  onDeleteSelected,
  onEdit,
  onDelete,
  onCategorize,
  ownedCategoryReader,
  ownedCategoryHomes,
  onAssignOwnedCategory,
  drillThroughFilter,
  onClearDrillThrough,
}: {
  ledger: Ledger;
  /** Only list these (balances still come from the whole ledger). */
  visibleTransactions?: ReadonlySet<Transaction>;
  from?: string;
  to?: string;
  hidden: boolean;
  busy: boolean;
  loading: boolean;
  search: string;
  onSearch: (v: string) => void;
  accountFilter: string;
  onAccountFilter: (v: string) => void;
  /** When given, the category filter is kept by the caller, so another page can open the list already filtered. */
  categoryFilter?: string;
  onCategoryFilter?: (v: string) => void;
  kindFilter: string;
  onKindFilter: (v: string) => void;
  attributionFilter?: "all" | "personal" | "household";
  onAttributionFilter?: (v: "all" | "personal" | "household") => void;
  /** Merged legacy + owned categories for displaying category labels cleanly. */
  displayCategories?: Category[];
  households?: { id: string; name: string }[];
  /** Household settle-ups, to mark transfers that count as one. */
  settlements?: HouseholdSettlement[];
  selected: Set<string>;
  onSelectionChange: (next: Set<string>) => void;
  onImport: () => void;
  onImportSms: () => void;
  onImportPdf: () => void;
  pendingAlertCount?: number;
  estimatedCount?: number;
  onOpenConfirmAmounts?: (txId?: string) => void;
  onOpenCaptureAlerts?: () => void;
  onEditSelected: (items: Transaction[]) => void;
  onDeleteSelected: (items: Transaction[]) => void;
  onEdit: (t: Transaction) => void;
  onDelete: (t: Transaction) => void;
  onCategorize: (t: Transaction, categoryId: string) => void;
  ownedCategoryReader?: QadrBackend["loadOwnedCategories"];
  ownedCategoryHomes?: { id: string }[];
  onAssignOwnedCategory?: (home: string, tx: Transaction, category: Category | null) => Promise<void>;
  drillThroughFilter?: ReportTransactionDrillThrough | null;
  onClearDrillThrough?: () => void;
}) {
  const [categoryTargetId, setCategoryTargetId] = useState<string | null>(null);
  const categoryTarget = ledger.transactions.find((tx) => tx.id === categoryTargetId);
  const homeKey = JSON.stringify((ownedCategoryHomes ?? []).map((home) => home.id)
    .filter((id) => ledger.accounts.some((account) => account.household_owned && account.household_id === id)));
  const [ownedChoices, setOwnedChoices] = useState<{ key: string; choices: Map<string, Category[]> }>();
  useEffect(() => {
    if (!ownedCategoryReader) return;
    let active = true;
    void Promise.all((JSON.parse(homeKey) as string[]).map(async (home) => {
      try {
        const data = await ownedCategoryReader(home);
        return [home, data?.enabled === true && data.can_assign_expenses === true
          ? data.categories.filter((c) => c.household_owned === true && c.household_id === home) : []] as const;
      } catch {
        return [home, []] as const;
      }
    })).then((choices) => {
      if (active) setOwnedChoices({ key: homeKey, choices: new Map(choices.map(([home, cats]) => [home, [...cats]])) });
    });
    return () => { active = false; };
  }, [homeKey, ownedCategoryReader]);
  const allDisplayCategories = displayCategories ?? ledger.categories;
  const householdNameById = useMemo(
    () => new Map(households.map((h) => [h.id, h.name])),
    [households],
  );
  const settlementsByTx = useMemo(
    () => settlementsByTransaction(settlements),
    [settlements],
  );
  const settleUpBadge = (t: Transaction) => {
    const links = settlementsByTx.get(t.id);
    if (!links) return null;
    const label = transferSettleUpBadge(t, links, (id) => householdNameById.get(id), uiText);
    return label ? <span className="shared-badge">{label}</span> : null;
  };
  const assignmentChoices = (tx: Transaction) => {
    const home = ownedExpenseHome(tx, ledger.accounts.find((a) => a.id === tx.account_id));
    const current = allDisplayCategories.find((c) => c.id === tx.category_id);
    if (!home || !ownedCategoryReader || !onAssignOwnedCategory || ownedChoices?.key !== homeKey ||
      (current?.household_owned && current.household_id !== home)) return null;
    const choices = ownedChoices.choices.get(home);
    return choices?.length ? { home, choices } : null;
  };
  const assignment = categoryTarget ? assignmentChoices(categoryTarget) : null;
  const legacyCategories = useMemo(
    () => ledger.categories.filter((category) => !category.household_owned),
    [ledger.categories],
  );
  const legacyCategoryOptions = useCategoryChoiceOptions({ categories: legacyCategories });
  const [localCategoryFilter, setLocalCategoryFilter] = useState("");
  const categoryFilter = controlledCategoryFilter ?? localCategoryFilter;
  const setCategoryFilter = onCategoryFilter ?? setLocalCategoryFilter;
  const [tagFilter, setTagFilter] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({
    key: "date",
    dir: "desc",
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const [categorizing, setCategorizing] = useState<string | null>(null);
  const [density] = useDensity();
  const { t: tr } = useLocale();
  const repCurr = reportingCurrency(ledger);

  // Changing what the list shows clears the selection, so bulk edit and
  // delete never reach rows the filters have hidden.
  const filterKey = [
    from,
    to,
    search,
    accountFilter,
    kindFilter,
    attributionFilter,
    categoryFilter,
    tagFilter,
  ].join("\u0000");
  const lastFilterKey = useRef(filterKey);
  const selectionRef = useRef(selected);
  selectionRef.current = selected;
  useEffect(() => {
    if (lastFilterKey.current === filterKey) return;
    lastFilterKey.current = filterKey;
    if (selectionRef.current.size) onSelectionChange(new Set());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey]);

  useEffect(() => {
    setPage(1);
  }, [
    from,
    to,
    search,
    accountFilter,
    kindFilter,
    attributionFilter,
    categoryFilter,
    tagFilter,
    sort.key,
    sort.dir,
    pageSize,
    drillThroughFilter,
  ]);

  const ledgerTags = useMemo(() => collectLedgerTags(ledger), [ledger]);
  const account = ledger.accounts.find((a) => a.id === accountFilter);
  // A running balance only means something for one account. Across all
  // accounts it would add up different currencies and off-budget accounts,
  // so the column (and sorting by it) only shows once one account is picked.
  const showBalance = Boolean(account);
  useEffect(() => {
    if (!showBalance && sort.key === "balance")
      setSort({ key: "date", dir: "desc" });
  }, [showBalance, sort.key]);
  const accountBreakdown = useMemo(
    () =>
      account && !account.household_owned
        ? accountPeriodBreakdown(account, ledger.transactions, { from, to })
        : null,
    [account, ledger.transactions, from, to],
  );
  const register = useMemo(() => {
    const all = buildRegister(ledger, account?.id ?? "", {
      reportingCurrency: repCurr,
    });
    return visibleTransactions
      ? all.filter((e) => visibleTransactions.has(e.tx))
      : all;
  }, [ledger, account?.id, repCurr, visibleTransactions]);
  const rows = useMemo(() => {
    const base = filterRegister(register, ledger, {
      from: drillThroughFilter ? undefined : from,
      to: drillThroughFilter ? undefined : to,
      search: drillThroughFilter ? "" : search,
      kind: drillThroughFilter ? "" : (kindFilter as Kind | ""),
      category: drillThroughFilter ? "" : categoryFilter,
      tag: drillThroughFilter ? "" : tagFilter,
    });
    const reportRows = drillThroughFilter
      ? base.filter((entry) => matchesDrillThrough(entry.tx, drillThroughFilter))
      : base;
    const scopedByAttribution =
      attributionFilter === "household"
        ? reportRows.filter((e) => e.tx.type === "expense" && Boolean(e.tx.share_household_id))
        : attributionFilter === "personal"
          ? reportRows.filter(
              (e) =>
                e.tx.type !== "expense" ||
                !e.tx.share_household_id ||
                (e.tx.share_amount != null && e.tx.share_amount < e.tx.amount),
            )
          : reportRows;
    return sortRegister(scopedByAttribution, ledger, sort.key, sort.dir);
  }, [
    register,
    ledger,
    from,
    to,
    search,
    kindFilter,
    attributionFilter,
    categoryFilter,
    tagFilter,
    drillThroughFilter,
    sort,
  ]);
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const startIdx = (currentPage - 1) * pageSize;
  const shown = useMemo(
    () => rows.slice(startIdx, startIdx + pageSize),
    [rows, startIdx, pageSize],
  );
  const visibleIds = useMemo(
    () => [...new Set(rows.map((r) => r.tx.id))],
    [rows],
  );
  const pageIds = useMemo(
    () => [...new Set(shown.map((r) => r.tx.id))],
    [shown],
  );
  const selectedOnPage = pageIds.filter((id) => selected.has(id)).length;
  const actions = useItemActions();
  // Manual order only makes sense in date order, inside one day.
  const canDrag = actions.canReorder && sort.key === "date";
  const flip = (p: DropPosition): DropPosition =>
    p === "before" ? "after" : "before";
  /** Display position to chronological position (newest-first lists flip). */
  const chrono = (p: DropPosition) => (sort.dir === "desc" ? flip(p) : p);
  /** The neighbouring row on the same day, skipping the other side of a transfer. */
  const neighbour = (index: number, step: -1 | 1) => {
    const e = rows[index];
    for (let i = index + step; i >= 0 && i < rows.length; i += step) {
      const other = rows[i];
      if (other.tx.date !== e.tx.date) return null;
      if (other.tx.id !== e.tx.id) return other.tx;
    }
    return null;
  };
  const moveStep = (index: number, step: -1 | 1) => {
    const target = neighbour(index, step);
    if (!target) return null;
    const id = rows[index].tx.id;
    return () =>
      actions.reorderTransaction(
        id,
        target.id,
        chrono(step < 0 ? "before" : "after"),
      );
  };
  const rowIndex = new Map(rows.map((r, i) => [r.key, i]));
  const txRowProps = (e: RegisterEntry, label: string) => {
    const index = rowIndex.get(e.key) ?? -1;
    return {
      ...reorderRowProps(e.tx.id, `day-${e.tx.date}`),
      ...itemMenuProps(() =>
        standardItemMenu(
          actions,
          "transaction",
          e.tx,
          label,
          canDrag && index >= 0
            ? { moveUp: moveStep(index, -1), moveDown: moveStep(index, 1) }
            : {},
        ),
      ),
    };
  };
  const dragHandle = (e: RegisterEntry, label: string) => {
    if (!canDrag) return null;
    const index = rowIndex.get(e.key) ?? -1;
    if (index < 0 || (!neighbour(index, -1) && !neighbour(index, 1)))
      return <span className="reorder-spacer" aria-hidden />;
    return (
      <button
        {...reorderHandleProps({
          id: e.tx.id,
          group: `day-${e.tx.date}`,
          label: `${uiText("Drag to reorder")} ${label}`,
          disabled: busy,
          onDrop: (targetId, position) =>
            actions.reorderTransaction(e.tx.id, targetId, chrono(position)),
          onStep: (delta) => moveStep(index, delta)?.(),
        })}
      >
        <GripVertical size={14} aria-hidden />
      </button>
    );
  };
  const showAccount = !account;
  const noAccounts = !ledger.accounts.length;
  const fmt = (v: number, curr = repCurr) =>
    hidden ? `${curr} ••••` : formatCurrency(v, curr);

  function toggleSort(key: SortKey) {
    setSort((s) =>
      s.key === key
        ? { key, dir: s.dir === "asc" ? "desc" : "asc" }
        : {
            key,
            dir:
              key === "date" ||
              key === "balance" ||
              key === "payment" ||
              key === "deposit"
                ? "desc"
                : "asc",
          },
    );
  }
  // The last row ticked or unticked by hand, where a Shift-click range starts.
  const selectAnchor = useRef<string | null>(null);
  function toggleOne(id: string, shift = false) {
    onSelectionChange(
      toggleWithRange(selected, visibleIds, selectAnchor.current, id, shift),
    );
    selectAnchor.current = id;
  }
  const header = (key: SortKey, label: string, className = "") => {
    const active = sort.key === key;
    const Icon = !active
      ? ChevronsUpDown
      : sort.dir === "asc"
        ? ArrowUp
        : ArrowDown;
    return (
      <th
        className={className}
        aria-sort={
          active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"
        }
      >
        <button
          type="button"
          className={`tx-sort ${active ? "is-active" : ""}`}
          onClick={() => toggleSort(key)}
        >
          {label}
          <Icon size={13} aria-hidden />
        </button>
      </th>
    );
  };
  const categoryCell = (e: RegisterEntry) => {
    if (e.direction)
      return <span className="tx-transfer">{uiText("Transfer")}</span>;
    if (e.tx.splits && e.tx.splits.length > 0) {
      return (
        <span
          className="tx-category split-badge"
          title={entryCategory(e, ledger)}
        >
          {" "}
          {uiText("Split (")}
          {e.tx.splits.length})
        </span>
      );
    }
    const category = allDisplayCategories.find((c) => c.id === e.tx.category_id);
    if (assignmentChoices(e.tx)) return (
      <button type="button" className="tx-categorize" disabled={busy}
        aria-label={`${uiText("Change household category")}: ${e.tx.payee || e.tx.notes || uiText("Expense")}`}
        onClick={(ev) => { ev.stopPropagation(); setCategoryTargetId(e.tx.id); }}>
        {category?.name ?? uiText("Choose household category")}
      </button>
    );
    if (category)
      return (
        <span className="tx-category">
          <i style={{ background: category.color }} aria-hidden />
          <span className="tx-clamp">{category.name}</span>
        </span>
      );
    if (categorizing === e.key && legacyCategories.length)
      return (
        <span
          className="tx-categorize-picker"
          onClick={(ev) => ev.stopPropagation()}
          onKeyDown={(ev) => {
            ev.stopPropagation();
            if (ev.key === "Escape") setCategorizing(null);
          }}
        >
          <InlineCombobox
            autoFocus
            aria-label={`Category for ${e.tx.payee || e.tx.notes || "transaction"}`}
            placeholder={uiText(CATEGORY_EMPTY_LABELS.choose)}
            options={legacyCategoryOptions}
            value={null}
            disabled={busy}
            onBlur={() => setCategorizing(null)}
            onChange={(categoryId) => {
              onCategorize(e.tx, categoryId);
              setCategorizing(null);
            }}
          />
        </span>
      );
    return (
      <button
        type="button"
        className="tx-categorize"
        disabled={busy}
        onClick={(ev) => {
          ev.stopPropagation();
          if (legacyCategories.length) setCategorizing(e.key);
          else onEdit(e.tx);
        }}
      >
        {" "}
        {uiText("Categorize")}{" "}
      </button>
    );
  };

  const endIdx = Math.min(startIdx + pageSize, rows.length);
  const more = rows.length > 0 && (
    <div className="tx-more tx-pagination">
      <span className="muted small">
        {" "}
        {uiText("Showing")} {startIdx + 1}–{endIdx} {uiText("of")} {rows.length}
      </span>
      <SelectField
        label={uiText("Rows")}
        className="tx-page-size"
        value={pageSize}
        onChange={(e) => setPageSize(Number(e.target.value))}
      >
        {PAGE_SIZE_OPTIONS.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </SelectField>
      {totalPages > 1 && (
        <div className="tx-page-nav">
          <Button
            variant="secondary"
            type="button"
            aria-label={uiText("Previous page")}
            disabled={currentPage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            <ChevronLeft size={15} /> {uiText("Prev")}{" "}
          </Button>
          <span className="muted small">
            {" "}
            {uiText("Page")} {currentPage} {uiText("of")} {totalPages}
          </span>
          <Button
            variant="secondary"
            type="button"
            aria-label={uiText("Next page")}
            disabled={currentPage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            {" "}
            {uiText("Next")} <ChevronRight size={15} />
          </Button>
        </div>
      )}
    </div>
  );
  const signed = (v: number, curr = repCurr) =>
    hidden ? `${curr} ••••` : `${v > 0 ? "+" : v < 0 ? "−" : ""}${fmt(Math.abs(v), curr)}`;
  const card = (e: RegisterEntry) => {
    const t = e.tx;
    const label = t.payee || t.notes || "transaction";
    const notes = entryNotes(e);
    const isSelected = selected.has(t.id);
    const category = e.direction
      ? undefined
      : allDisplayCategories.find((c) => c.id === t.category_id);
    const sharedHouseholdName = t.share_household_id
      ? householdNameById.get(t.share_household_id)
      : undefined;
    const entryAcc = ledger.accounts.find((a) => a.id === e.accountId);
    const accountName = entryAcc?.name;
    const entryCurr = e.currency ?? accountCurrency(entryAcc);
    const balCurr = e.balanceCurrency ?? repCurr;
    const origCurr = t.original_currency
      ? normalizeCurrencyCode(t.original_currency)
      : entryCurr;
    const showForeignPill =
      origCurr !== entryCurr && t.original_amount !== undefined;
    const isEst = t.fx_status === "estimated";
    const amount = e.deposit - e.payment;
    const Icon = e.direction
      ? ArrowLeftRight
      : t.type === "income"
        ? ArrowDownLeft
        : ReceiptText;
    return (
      <li
        key={e.key}
        className={`tx-card ${isSelected ? "is-selected" : ""} ${e.direction ? "is-transfer" : ""}`}
        onClick={() => !busy && onEdit(t)}
        {...txRowProps(e, label)}
      >
        <span className="tx-card-check" onClick={(ev) => ev.stopPropagation()}>
          {dragHandle(e, label)}
          <input
            type="checkbox"
            aria-label={`Select ${label} on ${t.date}`}
            disabled={busy}
            checked={isSelected}
            onChange={(ev) => toggleOne(t.id, shiftHeld(ev))}
          />
        </span>
        <span
          className={`tx-card-icon ${e.direction ? "transfer" : t.type}`}
          style={
            category
              ? { background: category.color + "18", color: category.color }
              : undefined
          }
          aria-hidden
        >
          {category?.emoji || <Icon size={19} />}
        </span>
        <span className="tx-card-main">
          <b title={entryPayee(e, ledger)}>{entryPayee(e, ledger)}</b>
          <span className="tx-card-meta">
            {categoryCell(e)}
            {showAccount && accountName && (
              <span className="tx-card-account">{accountName}</span>
            )}
            {t.share_household_id && (
              <span className="shared-badge">
                {t.share_amount && t.share_amount !== t.amount
                  ? uiText("Partly shared")
                  : uiText("Shared")}
                {sharedHouseholdName ? ` · ${sharedHouseholdName}` : ""}
              </span>
            )}
            {settleUpBadge(t)}
            {sort.key !== "date" && (
              <span className="tx-card-date">
                {formatDate(t.date)}
              </span>
            )}
          </span>
          {notes && (
            <small className="tx-card-notes" title={notes}>
              {notes}
            </small>
          )}
          {((t.tags && t.tags.length > 0) || t.receipt) && (
            <span className="tx-tags-row">
              {(t.tags ?? []).map((tag) => (
                <span className="tag-badge" key={tag}>
                  #{tag}
                </span>
              ))}
              {t.receipt && (
                <span
                  className="tag-badge receipt-badge"
                  title={uiText("Receipt attached")}
                >
                  <Paperclip size={11} /> {uiText("Receipt")}{" "}
                </span>
              )}
            </span>
          )}
        </span>
        <span className="tx-card-value">
          <b className={amount > 0 ? "is-in" : ""}>
            {isEst ? "≈ " : ""}
            {signed(amount, entryCurr)}
          </b>
          {showForeignPill && (
            <span className="tag-badge fx-pill">
              {hidden
                ? `${origCurr} ••••`
                : formatOriginalCurrencyPill(
                    t.original_amount!,
                    origCurr,
                    t.fx_rate,
                  )}
            </span>
          )}
          {isEst && onOpenConfirmAmounts && (
            <button
              type="button"
              className="tag-badge fx-pill"
              onClick={(ev) => {
                ev.stopPropagation();
                onOpenConfirmAmounts(t.id);
              }}
              title="Confirm real charged amount"
              style={{ cursor: "pointer" }}
            >
              ≈ {tr("fx.estimated")}
            </button>
          )}
          {showBalance && (
            <small className={e.balance < 0 ? "is-negative" : ""}>
              {uiText("Balance")} {fmt(e.balance, balCurr)}
            </small>
          )}
        </span>
        <span
          className="tx-card-actions"
          onClick={(ev) => ev.stopPropagation()}
        >
          <IconButton
            icon={Pencil}
            variant="ghost"
            size="sm"
            disabled={busy}
            label={`Edit ${label}`}
            onClick={() => onEdit(t)}
          />
          <IconButton
            icon={Trash2}
            variant="ghost"
            size="sm"
            className="delete"
            disabled={busy}
            label={`Delete ${label}`}
            onClick={() => onDelete(t)}
          />
        </span>
      </li>
    );
  };
  const relaxedView = (
    <div className="panel-inset tx-relaxed">
      <div className="tx-relaxed-sort">
        <SelectField
          label={uiText("Sort by")}
          value={sort.key}
          onChange={(ev) => toggleSort(ev.target.value as SortKey)}
        >
          {SORT_KEYS
            .filter((k) => k !== "account" || showAccount)
            .filter((k) => k !== "balance" || showBalance)
            .map((k) => (
              <option key={k} value={k}>
                {tr(`tx.col.${k}`)}
              </option>
            ))}
        </SelectField>
        <IconButton
          icon={sort.dir === "asc" ? ArrowUp : ArrowDown}
          variant="ghost"
          size="sm"
          label={
            sort.dir === "asc"
              ? uiText("Sorted ascending")
              : uiText("Sorted descending")
          }
          title={
            sort.dir === "asc" ? uiText("Ascending") : uiText("Descending")
          }
          onClick={() => toggleSort(sort.key)}
        />
      </div>
      {sort.key === "date" ? (
        groupByDay(shown).map((g) => (
          <section className="tx-day" key={g.date + g.entries[0].key}>
            <header className="tx-day-head">
              <h3>{formatDayHeading(g.date)}</h3>
              <span className={g.net > 0 ? "is-in" : ""}>
                {signed(g.net, account ? accountCurrency(account) : repCurr)}
              </span>
            </header>
            <ul className="tx-cards">{g.entries.map(card)}</ul>
          </section>
        ))
      ) : (
        <ul className="tx-cards tx-cards-flat">{shown.map(card)}</ul>
      )}
      {more}
    </div>
  );

  return (
    <section className="panel">
      {drillThroughFilter && (
        <div className="panel-inset tx-drill-filter" role="status">
          <span>
            <strong>{uiText("Filtered from Insights")}:</strong>{" "}
            {uiText(drillThroughLabel(drillThroughFilter))}
          </span>
          <Button
            variant="secondary"
            type="button"
            onClick={() => {
              setCategoryFilter("");
              setTagFilter("");
              onSearch("");
              onAccountFilter("");
              onKindFilter("");
              onAttributionFilter?.("all");
              onClearDrillThrough?.();
            }}
          >
            {uiText("Clear filters")}
          </Button>
        </div>
      )}
      <div className="panel-bleed filters filters-stacked" data-tour="tx-search-filters">
        <div className="filters-actions">
          {estimatedCount > 0 && onOpenConfirmAmounts && (
            <Button
              variant="primary"
              type="button"
              disabled={busy || loading}
              onClick={() => onOpenConfirmAmounts()}
            >
              ≈ {tr("fx.confirmAmounts")} ({estimatedCount})
            </Button>
          )}
          <div data-tour="tx-import-actions">
            <ActionMenu
              title={uiText("Import")}
              triggerLabel={uiText("Import transactions")}
              items={[
                {
                  id: "csv",
                  label: uiText("CSV file"),
                  icon: FileSpreadsheet,
                  disabled: noAccounts,
                  onAction: onImport,
                },
                {
                  id: "sms",
                  label: uiText("Bank SMS messages"),
                  icon: MessageSquareText,
                  disabled: noAccounts,
                  onAction: onImportSms,
                },
                {
                  id: "pdf",
                  label: uiText("PDF statement"),
                  icon: FileText,
                  disabled: noAccounts,
                  onAction: onImportPdf,
                },
                ...(onOpenCaptureAlerts
                  ? [
                      {
                        id: "alerts",
                        label:
                          tr("settings.capturedAlerts") +
                          (pendingAlertCount > 0 ? ` (${pendingAlertCount})` : ""),
                        icon: BellRing,
                        separatorBefore: true,
                        onAction: onOpenCaptureAlerts,
                      },
                    ]
                  : []),
              ]}
              trigger={
                <button
                  type="button"
                  className="sl-button sl-button--secondary sl-button--md"
                  aria-label={
                    uiText("Import transactions") +
                    (pendingAlertCount > 0
                      ? ` (${pendingAlertCount} ${uiText("captured alerts")})`
                      : "")
                  }
                  disabled={busy || loading}
                >
                  <Download size={15} aria-hidden />
                  {uiText("Import")}
                  {pendingAlertCount > 0 && (
                    <span className="import-menu-count">{pendingAlertCount}</span>
                  )}
                  <ChevronDown size={15} aria-hidden />
                </button>
              }
            />
          </div>
          <Button
            variant="secondary"
            type="button"
            disabled={busy || loading || !visibleIds.length}
            onClick={() => {
              const seen = new Set<string>();
              const filtered = rows.flatMap((r) => {
                if (seen.has(r.tx.id)) return [];
                seen.add(r.tx.id);
                return [r.tx];
              });
              downloadBlob(
                transactionsToCsv(filtered, ledger),
                `${brandFilePrefix()}-transactions-${today()}.csv`,
                "text/csv;charset=utf-8",
              );
            }}
          >
            {tr("tx.exportCsv")}
          </Button>
        </div>
        <div className="filters-row">
          <SearchField
            className="search-field"
            aria-label={uiText("Search transactions")}
            placeholder={tr("tx.searchPlaceholder")}
            value={search}
            onChange={(value) => onSearch(value)}
          />
          <SelectField
            searchable
            aria-label={uiText("Filter account")}
            value={accountFilter}
            onChange={(e) => onAccountFilter(e.target.value)}
          >
            <option value="">{tr("tx.allAccounts")}</option>
            <AccountOptions accounts={ledger.accounts} includeReadOnly />
          </SelectField>
          <SelectField
            aria-label={uiText("Filter type")}
            value={kindFilter}
            onChange={(e) => onKindFilter(e.target.value)}
          >
            <option value="">{tr("tx.allTypes")}</option>
            <option value="expense">{tr("tx.expense")}</option>
            <option value="income">{tr("tx.income")}</option>
            <option value="transfer">{tr("tx.transfer")}</option>
          </SelectField>
          <SelectField
            searchable
            aria-label={uiText("Filter category")}
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="">{tr("tx.allCategories")}</option>
            <option value="uncategorized">{uiText(CATEGORY_EMPTY_LABELS.none)}</option>
            <CategoryOptions
              categories={allDisplayCategories}
              households={households}
              includeOwned
            />
          </SelectField>
          {ledgerTags.length > 0 && (
            <SelectField
              aria-label={uiText("Filter tag")}
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
            >
              <option value="">{uiText("All tags")}</option>
              {ledgerTags.map((tag) => (
                <option key={tag} value={tag}>
                  #{tag}
                </option>
              ))}
            </SelectField>
          )}
          <span className="muted small filters-count">
            {visibleIds.length} {uiText("transaction")}
            {visibleIds.length === 1 ? "" : "s"}
          </span>
        </div>
      </div>
      {account &&
        !account.household_owned &&
        accountBreakdown &&
        (attributionFilter !== "all" || accountBreakdown.household > 0) && (
          <div
            className="panel-inset account-attribution-bar"
            role="region"
            aria-label={uiText("Spending breakdown")}
          >
            <div className="account-breakdown-grid">
              <div className="account-breakdown-cell">
                <span className="muted small">{uiText("Personal")}</span>
                <strong>
                  {fmt(accountBreakdown.personal, accountCurrency(account))}
                </strong>
              </div>
              <div className="account-breakdown-cell">
                <span className="muted small">{uiText("Household")}</span>
                <strong>
                  {fmt(accountBreakdown.household, accountCurrency(account))}
                </strong>
              </div>
              <div className="account-breakdown-cell">
                <span className="muted small">{uiText("Total")}</span>
                <strong>
                  {fmt(accountBreakdown.total, accountCurrency(account))}
                </strong>
              </div>
            </div>
            {onAttributionFilter && (
              <SegmentedControl
                aria-label={uiText("Filter by attribution")}
                value={attributionFilter ?? "all"}
                onChange={onAttributionFilter}
                options={[
                  { value: "all", label: uiText("All") },
                  { value: "personal", label: uiText("Personal") },
                  { value: "household", label: uiText("Household") },
                ]}
              />
            )}
          </div>
        )}
      <div className="panel-bleed bulk-toolbar">
        <Checkbox
          isDisabled={busy || loading || !pageIds.length}
          isSelected={pageIds.length > 0 && selectedOnPage === pageIds.length}
          onChange={(checked) => {
            const next = new Set(selected);
            for (const id of pageIds) {
              if (checked) next.add(id);
              else next.delete(id);
            }
            onSelectionChange(next);
          }}
          label={<>{totalPages > 1 ? `Select all ${pageIds.length} on page` : `Select all ${pageIds.length} results`}</>}
          className="selection-label"
        />
        <span>
          {selected.size} {uiText("selected ·")} {selectedOnPage}{" "}
          {uiText("on this page")}{" "}
        </span>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={busy || loading || !selected.size}
          onClick={() =>
            onEditSelected(
              ledger.transactions.filter((t) => selected.has(t.id)),
            )
          }
        >
          {uiText("Edit selected")}
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="danger-outline"
          leadingIcon={Trash2}
          disabled={busy || loading || !selected.size}
          onClick={() =>
            onDeleteSelected(
              ledger.transactions.filter((t) => selected.has(t.id)),
            )
          }
        >
          {uiText("Delete selected")}
        </Button>
        <Button
          type="button"
          variant="text"
          size="sm"
          disabled={busy || !selected.size}
          onClick={() => onSelectionChange(new Set())}
        >
          {uiText("Clear selection")}
        </Button>
      </div>
      {rows.length && density === "relaxed" ? (
        relaxedView
      ) : rows.length ? (
        <div className="panel-bleed tx-table-wrap">
          <table
            className={`tx-table ${showAccount ? "with-account" : ""}${showBalance ? " with-balance" : ""}${canDrag ? " has-reorder" : ""}`}
          >
            <thead>
              <tr>
                <th className="tx-check">
                  <span className="sr-only">{uiText("Select")}</span>
                </th>
                {header("date", tr("tx.col.date"))}
                {showAccount && header("account", tr("tx.col.account"))}
                {header("payee", tr("tx.col.payee"))}
                {header("notes", tr("tx.col.notes"))}
                {header("category", tr("tx.col.category"))}
                {header("payment", tr("tx.col.payment"), "num")}
                {header("deposit", tr("tx.col.deposit"), "num")}
                {showBalance &&
                  header("balance", tr("tx.col.balance"), "num tx-balance")}
                <th className="tx-actions">
                  <span className="sr-only">{uiText("Actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((e) => {
                const t = e.tx;
                const label = t.payee || t.notes || "transaction";
                const notes = entryNotes(e);
                const isSelected = selected.has(t.id);
                const entryAcc = ledger.accounts.find((a) => a.id === e.accountId);
                const entryCurr = e.currency ?? accountCurrency(entryAcc);
                const balCurr = e.balanceCurrency ?? repCurr;
                const origCurr = t.original_currency
                  ? normalizeCurrencyCode(t.original_currency)
                  : entryCurr;
                const showForeignPill =
                  origCurr !== entryCurr && t.original_amount !== undefined;
                const isEst = t.fx_status === "estimated";
                // One amount per cell: a clickable ≈ marks an estimate that
                // still needs the real charge, and the pill shows the
                // original amount (the rate is in its tooltip).
                const amountCell = (value: number) => (
                  <>
                    <span>
                      {isEst && onOpenConfirmAmounts ? (
                        <button
                          type="button"
                          className="tx-estimate-mark"
                          title={uiText("Estimated. Confirm the real charged amount")}
                          aria-label={uiText("Estimated. Confirm the real charged amount")}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            onOpenConfirmAmounts(t.id);
                          }}
                        >
                          ≈
                        </button>
                      ) : isEst ? (
                        "≈ "
                      ) : (
                        ""
                      )}
                      {fmt(value, entryCurr)}
                    </span>
                    {showForeignPill && (
                      <span
                        className="tag-badge fx-pill"
                        title={
                          hidden
                            ? undefined
                            : formatOriginalCurrencyPill(
                                t.original_amount!,
                                origCurr,
                                t.fx_rate,
                              )
                        }
                      >
                        {hidden
                          ? `${origCurr} ••••`
                          : formatOriginalCurrencyPill(t.original_amount!, origCurr)}
                      </span>
                    )}
                  </>
                );
                return (
                  <tr
                    key={e.key}
                    className={`${isSelected ? "is-selected" : ""} ${e.direction ? "is-transfer" : ""}`}
                    onClick={() => !busy && onEdit(t)}
                    {...txRowProps(e, label)}
                  >
                    <td
                      className="tx-check"
                      onClick={(ev) => ev.stopPropagation()}
                    >
                      {dragHandle(e, label)}
                      <input
                        type="checkbox"
                        aria-label={`Select ${label} on ${t.date}`}
                        disabled={busy}
                        checked={isSelected}
                        onChange={(ev) => toggleOne(t.id, shiftHeld(ev))}
                      />
                    </td>
                    <td className="tx-date">
                      {formatDate(t.date)}
                    </td>
                    {showAccount && (
                      <td
                        className="tx-text tx-account"
                        title={entryAcc?.name}
                      >
                        <span className="tx-clamp">{entryAcc?.name ?? ""}</span>
                      </td>
                    )}
                    <td
                      className="tx-text tx-payee"
                      title={entryPayee(e, ledger)}
                    >
                      <span className="tx-clamp">{entryPayee(e, ledger)}</span>
                      {t.share_household_id && (
                        <span className="shared-badge">
                          {t.share_amount && t.share_amount !== t.amount
                            ? uiText("Partly shared")
                            : uiText("Shared")}
                          {householdNameById.get(t.share_household_id)
                            ? ` · ${householdNameById.get(t.share_household_id)}`
                            : ""}
                        </span>
                      )}
                      {settleUpBadge(t)}
                      {t.tags && t.tags.length > 0 && (
                        <span className="tx-tags-inline">
                          {t.tags.map((tag) => (
                            <span className="tag-badge" key={tag}>
                              #{tag}
                            </span>
                          ))}
                        </span>
                      )}
                    </td>
                    <td className="tx-text tx-notes" title={notes}>
                      <span className="tx-clamp">{notes}</span>
                    </td>
                    <td
                      className="tx-text"
                      title={
                        allDisplayCategories.find((c) => c.id === t.category_id)
                          ?.name ?? entryCategory(e, ledger)
                      }
                    >
                      {categoryCell(e)}
                    </td>
                    <td className="num">
                      {e.payment ? amountCell(e.payment) : ""}
                    </td>
                    <td className="num tx-deposit">
                      {e.deposit ? amountCell(e.deposit) : ""}
                    </td>
                    {showBalance && (
                      <td
                        className={`num tx-balance ${e.balance < 0 ? "is-negative" : ""}`}
                      >
                        {fmt(e.balance, balCurr)}
                      </td>
                    )}
                    <td
                      className="tx-actions"
                      onClick={(ev) => ev.stopPropagation()}
                    >
                      {t.receipt && (
                        <IconButton
                          icon={Paperclip}
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          title={uiText("View receipt")}
                          label={`View receipt for ${label}`}
                          onClick={() => onEdit(t)}
                        />
                      )}
                      <IconButton
                        icon={Pencil}
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        label={`Edit ${label}`}
                        onClick={() => onEdit(t)}
                      />
                      <IconButton
                        icon={Trash2}
                        variant="ghost"
                        size="sm"
                        className="delete"
                        disabled={busy}
                        label={`Delete ${label}`}
                        onClick={() => onDelete(t)}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {more}
        </div>
      ) : (
        <EmptyState
          className="empty"
          icon={ReceiptText}
          title={uiText("Nothing here yet")}
          description={uiText(
            "Add a transaction, or try a different period, search or filter.",
          )}
        />
      )}
      {assignment && categoryTarget && <OwnedExpenseCategoryDialog
        key={categoryTarget.id} transaction={categoryTarget} categories={assignment.choices}
        save={(category) => onAssignOwnedCategory!(assignment.home, categoryTarget, category)}
        close={() => setCategoryTargetId(null)} />}
    </section>
  );
}
