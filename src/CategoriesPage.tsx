import { useEffect, useRef, useState } from "react";
import { shiftHeld, toggleWithRange } from "./rangeSelect";
import {
  loadCategorySort,
  nextCategorySort,
  saveCategorySort,
  sortCategories,
  type CategorySort,
  type CategorySortKey,
} from "./categorySort";
import { translateText as uiText, useLocale } from "./i18n";
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  ListPlus,
  Pencil,
  Plus,
  Sparkles,
  Tags,
  Trash2,
  Wand2,
} from "lucide-react";
import { Button, IconButton } from "@silsilalabs/ui";
import { errorMessage, plural, type Category, type Ledger } from "./domain";
import { standardItemMenu, stepMoves, useItemActions } from "./itemActions";
import { itemMenuProps } from "./ui/ItemMenu";
import { reorderHandleProps, reorderRowProps } from "./ui/reorder";
import type { EditorModalState } from "./EditorModal";
import { Empty } from "./TransactionList";
import { isHouseholdScope, type LedgerScope, type ScopeHousehold } from "./scope";
import type { OwnedHouseholdData } from "./householdWorkspaces";
import { WorkspaceItemEditor, type WorkspaceItemOperations } from "./WorkspaceItemEditor";
import { CATEGORY_GROUP_LABELS } from "./categoryOptions";

export function CategoriesPage({
  ledger,
  workspaceItemOperations,
  visibleCategories = ledger.categories,
  showScopeGroups = false,
  canAdd = true,
  scope = "all",
  households = [],
  ownedByHome = {},
  onSaveOwnedCategory,
  ownedCreateSignal = 0,
  density,
  busy,
  categoryCounts,
  selectedCategories,
  setSelectedCategories,
  toggleCategory,
  onDeleteCategories,
  onOpenModal,
  onSelectCategory,
  onOpenRules,
  onOpenRecommendedCategories,
  onBulkAdd,
}: {
  ledger: Ledger;
  workspaceItemOperations?: WorkspaceItemOperations;
  visibleCategories?: Category[];
  showScopeGroups?: boolean;
  canAdd?: boolean;
  scope?: LedgerScope;
  households?: ScopeHousehold[];
  ownedByHome?: Record<string, OwnedHouseholdData>;
  onSaveOwnedCategory?: (householdId: string, name: string, id?: string) => Promise<void>;
  ownedCreateSignal?: number;
  density: "compact" | "relaxed";
  busy: boolean;
  categoryCounts: Map<string, number>;
  selectedCategories: Set<string>;
  setSelectedCategories: (next: Set<string>) => void;
  toggleCategory: (id: string) => void;
  onDeleteCategories: (ids: string[]) => void;
  onOpenModal: (modal: EditorModalState) => void;
  /** Opens the transaction list filtered to this category. */
  onSelectCategory?: (categoryId: string) => void;
  onOpenRules?: () => void;
  onOpenRecommendedCategories?: () => void;
  onBulkAdd?: () => void;
}) {
  const { t, locale } = useLocale();
  const actions = useItemActions();
  const [sort, setSortState] = useState<CategorySort>(loadCategorySort);
  const setSort = (next: CategorySort) => {
    setSortState(next);
    saveCategorySort(next);
  };
  const customOrder = sort.key === "custom";
  const sortHead = (key: Exclude<CategorySortKey, "custom">, label: string, className?: string) => {
    const active = sort.key === key;
    return (
      <span className={className}>
        <button type="button" className={`sort-head ${active ? "is-active" : ""}`}
          title={uiText("Sort by this column")} aria-pressed={active}
          onClick={() => setSort(nextCategorySort(sort, key))}>
          {label}
          {active && (sort.dir === "asc" ? <ArrowUp size={12} aria-hidden /> : <ArrowDown size={12} aria-hidden />)}
        </button>
      </span>
    );
  };
  const [ownedTarget, setOwnedTarget] = useState<{
    householdId: string;
    category: Category | "new";
  } | null>(null);
  const [bulkEditing, setBulkEditing] = useState<Category[] | null>(null);
  const [ownedSaving, setOwnedSaving] = useState(false);
  const [ownedError, setOwnedError] = useState("");
  const inHouseholdWorkspace = isHouseholdScope(scope);
  const activeHomeOwned = inHouseholdWorkspace ? ownedByHome[scope] : undefined;
  const showActiveHomeOwned =
    inHouseholdWorkspace &&
    Boolean(activeHomeOwned?.enabled || activeHomeOwned?.categories.length);
  const canWriteActiveHomeOwned = Boolean(
    inHouseholdWorkspace &&
      activeHomeOwned?.enabled &&
      activeHomeOwned?.can_write &&
      onSaveOwnedCategory,
  );
  useEffect(() => {
    setOwnedTarget(null);
    setBulkEditing(null);
    setOwnedError("");
  }, [scope]);
  // Only a press of "Add category" made while this page shows this
  // workspace opens the form, never a press remembered from earlier.
  const handledCreateSignal = useRef(ownedCreateSignal);
  const signalScope = useRef(scope);
  useEffect(() => {
    if (signalScope.current !== scope) {
      signalScope.current = scope;
      handledCreateSignal.current = ownedCreateSignal;
      return;
    }
    if (ownedCreateSignal === handledCreateSignal.current) return;
    handledCreateSignal.current = ownedCreateSignal;
    if (inHouseholdWorkspace && canWriteActiveHomeOwned) {
      setOwnedTarget({ householdId: scope, category: "new" });
      setOwnedError("");
    }
  }, [ownedCreateSignal, inHouseholdWorkspace, canWriteActiveHomeOwned, scope]);
  const canEditPersonal = (c: Category) => !workspaceItemOperations || c.user_id === workspaceItemOperations.userId;
  const selected = visibleCategories.filter((c) => canEditPersonal(c) && selectedCategories.has(c.id));
  const editableCategories = [
    ...visibleCategories.filter(canEditPersonal),
    ...households.flatMap((home) => {
      const data = ownedByHome[home.id];
      return workspaceItemOperations && scope !== "me" &&
        (!inHouseholdWorkspace || scope === home.id) && data?.enabled && data.can_write
        ? data.categories : [];
    }),
  ];
  const batchSelection = editableCategories.filter((c) => selectedCategories.has(c.id));
  const includesOwnedSelection = batchSelection.some((c) => c.household_owned);
  // Moving up or down only means something in your own order, not in a sorted view.
  const rowProps = (c: Category, index: number, list: Category[], group: string) => ({
    ...(customOrder ? reorderRowProps(c.id, group) : {}),
    ...itemMenuProps(() =>
      standardItemMenu(actions, "category", c, c.name, customOrder ? stepMoves(actions, "category", list, index) : {}),
    ),
  });
  const handle = (c: Category, index: number, size: number, axis: "y" | "grid", list: Category[], group: string) =>
    actions.canReorder && customOrder && list.length > 1 ? (
      <button
        {...reorderHandleProps({
          id: c.id,
          group,
          axis,
          label: `${uiText("Drag to reorder")} ${c.name}`,
          disabled: busy,
          onDrop: (targetId, position) =>
            actions.reorder("category", list, c.id, targetId, position),
          onStep: (delta) => {
            const m = stepMoves(actions, "category", list, index);
            (delta < 0 ? m.moveUp : m.moveDown)?.();
          },
        })}
      >
        <GripVertical size={size} aria-hidden />
      </button>
    ) : null;
  type OwnedListOptions = {
    canSelect: boolean;
    onRename?: (c: Category) => void;
  };
  const nameLabel = (c: Category, heading: boolean) => {
    const text = heading ? c.name : <b>{c.name}</b>;
    const content = onSelectCategory ? (
      <button
        type="button"
        className="category-open"
        title={uiText("Show transactions")}
        onClick={() => onSelectCategory(c.id)}
      >
        {text}
      </button>
    ) : text;
    return heading ? <h3>{content}</h3> : content;
  };
  // The last category ticked by hand, where a Shift-click range starts.
  const selectAnchor = useRef<string | null>(null);
  // Checkboxes in the order they show, for Shift-click ranges.
  const checkboxOrder: string[] = [];
  const checkbox = (c: Category, owned?: OwnedListOptions) => {
    if (owned && !owned.canSelect) return null;
    const disabled = busy || ownedSaving || (!owned && !canEditPersonal(c));
    if (!disabled && !checkboxOrder.includes(c.id)) checkboxOrder.push(c.id);
    return (
      <input
        type="checkbox"
        className="transaction-select category-select"
        aria-label={`${uiText("Select")} ${c.name}`}
        disabled={disabled}
        checked={selectedCategories.has(c.id)}
        onChange={(event) => {
          const shift = shiftHeld(event);
          if (shift && selectAnchor.current)
            setSelectedCategories(
              toggleWithRange(selectedCategories, checkboxOrder, selectAnchor.current, c.id, true),
            );
          else toggleCategory(c.id);
          selectAnchor.current = c.id;
        }}
      />
    );
  };
  const editButton = (c: Category, _size: number, owned?: OwnedListOptions) =>
    owned ? (
      owned.onRename ? (
        <IconButton
          icon={Pencil}
          variant="ghost"
          size="sm"
          disabled={busy || ownedSaving}
          label={`${uiText("Rename household category")}: ${c.name}`}
          onClick={() => owned.onRename?.(c)}
        />
      ) : null
    ) : (
      <IconButton
        icon={Pencil}
        variant="ghost"
        size="sm"
        label={`Edit ${c.name}`}
        onClick={() => onOpenModal({ kind: "category", item: c })}
      />
    );
  const deleteButton = (c: Category, _size: number, owned?: OwnedListOptions) =>
    owned ? null : (
      <IconButton
        icon={Trash2}
        variant="ghost"
        size="sm"
        disabled={busy}
        label={`Delete ${c.name}`}
        onClick={() => onDeleteCategories([c.id])}
      />
    );
  const renderList = (unsorted: Category[], group: string, includeAddCard: boolean, owned?: OwnedListOptions) => {
    const list = sortCategories(unsorted, sort, categoryCounts, locale);
    return density === "compact" ? (
        <section className="panel compact-list">
          <div className="panel-bleed compact-head categories">
            {sortHead("name", uiText("Category"))}
            {sortHead("description", uiText("Description"))}
            {sortHead("count", uiText("Transactions"), "num")}
            <span aria-hidden />
          </div>
          {list.map((c, index) => (
            <div
              className={`panel-bleed compact-row categories ${selectedCategories.has(c.id) ? "is-selected" : ""}`}
              key={c.id}
              {...(owned ? {} : rowProps(c, index, list, group))}
            >
              <span className="compact-name">
                {!owned && handle(c, index, 14, "y", list, group)}
                {checkbox(c, owned)}
                <span
                  className="compact-symbol"
                  style={{ color: c.color, background: c.color + "18" }}
                >
                  {c.emoji || <Tags size={15} />}
                </span>
                {nameLabel(c, false)}
              </span>
              <span className="muted compact-text" title={c.description}>
                {c.description || "—"}
              </span>
              <span className="num muted">{categoryCounts.get(c.id) ?? 0}</span>
              <span className="compact-actions">
                {editButton(c, 14, owned)}
                {deleteButton(c, 14, owned)}
              </span>
            </div>
          ))}
        </section>
      ) : (
        <div className="account-grid full category-cards">
          {list.map((c, index) => (
            <article
              className={`account-card ${selectedCategories.has(c.id) ? "is-selected" : ""}`}
              key={c.id}
              {...(owned ? {} : rowProps(c, index, list, group))}
            >
              <div className="account-top">
                {!owned && handle(c, index, 16, "grid", list, group)}
                {checkbox(c, owned)}
                <span
                  className="account-symbol"
                  style={{ background: c.color + "18", color: c.color }}
                >
                  {c.emoji || <Tags size={20} />}
                </span>
                <div className="row-actions">
                  {editButton(c, 15, owned)}
                  {deleteButton(c, 15, owned)}
                </div>
              </div>
              {nameLabel(c, true)}
              <p className="muted small category-card-text">
                {c.description || "No description"}
              </p>
              <span className="account-kind">
                {plural(categoryCounts.get(c.id) ?? 0, "transaction")}
              </span>
            </article>
          ))}
          {includeAddCard && <button
            className="add-account-card"
            onClick={() => onOpenModal({ kind: "category" })}
          >
            <span>
              <Plus size={22} />
            </span>
            <b>{uiText("Add a category")}</b>
            <small>{uiText("Groceries, rent, salary, anything")}</small>
          </button>}
        </div>
      );
  };
  const ownedSections = households.flatMap((home) => {
    if (inHouseholdWorkspace && scope !== home.id) return [];
    if (scope === "me") return [];
    const data = ownedByHome[home.id];
    if (!data?.enabled && !data?.categories.length) return [];
    return [{ home, data }];
  });

  const renderOwnedSection = (home: ScopeHousehold, data: OwnedHouseholdData) => {
    const canWrite = Boolean(data.enabled && data.can_write && onSaveOwnedCategory);
    const sectionLabel = inHouseholdWorkspace
      ? uiText("Owned by this household")
      : `${home.name} · ${uiText("Owned by this household")}`;
    const editingThisHome = ownedTarget?.householdId === home.id ? ownedTarget.category : null;
    return (
      <section key={`owned-${home.id}`} aria-label={sectionLabel}>
        <div className="accounts-section-head">
          <h2>{sectionLabel}</h2>
          <span className="muted">
            {uiText("Categories belonging to this household workspace")}
          </span>
        </div>
        <div className="panel">
          <div className="panel-body">
            <div className="household-list">
              {canWrite && (
                <div className="household-card-actions">
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy || ownedSaving}
                    onClick={() => {
                      setOwnedTarget({ householdId: home.id, category: "new" });
                      setOwnedError("");
                    }}
                  >
                    <Plus size={15} /> {uiText("Add household category")}
                  </button>
                </div>
              )}
              {!data.enabled && data.categories.length > 0 && (
                <p className="muted small">
                  {uiText("Household category editing is currently paused. Existing categories remain read-only.")}
                </p>
              )}
              {data.enabled && !canWrite && (
                <p className="muted small">
                  {uiText("Only household owners and editors can create or rename household categories.")}
                </p>
              )}
              {data.categories.length === 0 && (
                <p className="muted small">
                  {uiText("No household categories yet. Create one to track shared spending separately from your personal categories.")}
                </p>
              )}
              {canWrite && editingThisHome && (
                <form
                  key={editingThisHome === "new" ? "new" : editingThisHome.id}
                  className="household-leave-panel"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const field = new FormData(event.currentTarget).get("name");
                    const name = String(field ?? "").trim().normalize("NFC");
                    const id = editingThisHome === "new" ? undefined : editingThisHome.id;
                    if (!name || name.length > 80) {
                      setOwnedError(uiText("Enter a category name up to 80 characters."));
                      return;
                    }
                    if (
                      data.categories.some(
                        (c) =>
                          c.id !== id &&
                          c.name.trim().normalize("NFC").toLowerCase() === name.toLowerCase(),
                      )
                    ) {
                      setOwnedError(uiText("A category in this household already has that name."));
                      return;
                    }
                    setOwnedSaving(true);
                    setOwnedError("");
                    try {
                      await onSaveOwnedCategory!(home.id, name, id);
                      setOwnedTarget(null);
                    } catch (err) {
                      setOwnedError(errorMessage(err));
                    } finally {
                      setOwnedSaving(false);
                    }
                  }}
                >
                  <label>
                    {uiText("Category name")}{" "}
                    <input
                      name="name"
                      autoFocus
                      maxLength={80}
                      required
                      defaultValue={editingThisHome === "new" ? "" : editingThisHome.name}
                    />
                  </label>
                  {ownedError && (
                    <p className="error-text small" role="alert">
                      {ownedError}
                    </p>
                  )}
                  <div className="household-card-actions">
                    <button
                      type="submit"
                      className="primary"
                      disabled={busy || ownedSaving}
                    >
                      {uiText("Save category")}
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      disabled={ownedSaving}
                      onClick={() => {
                        setOwnedTarget(null);
                        setOwnedError("");
                      }}
                    >
                      {uiText("Cancel")}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
        {data.categories.length > 0 &&
          renderList(data.categories, `owned-${home.id}`, false, {
            canSelect: canWrite && Boolean(workspaceItemOperations),
            onRename: canWrite
              ? (category) => {
                  setOwnedTarget({ householdId: home.id, category });
                  setOwnedError("");
                }
              : undefined,
          })}
      </section>
    );
  };

  const groups = inHouseholdWorkspace
    ? [
        {
          id: "shared",
          label: showActiveHomeOwned
            ? uiText("Shared from a personal workspace")
            : undefined,
          list: visibleCategories,
        },
      ]
    : showScopeGroups
      ? [
          { id: "personal", label: uiText(CATEGORY_GROUP_LABELS.personal), list: visibleCategories.filter((c) => !c.household_id) },
          { id: "shared", label: uiText(CATEGORY_GROUP_LABELS.sharedIn), list: visibleCategories.filter((c) => !!c.household_id) },
        ]
      : [{
          id: "categories",
          label: ownedSections.length ? uiText(CATEGORY_GROUP_LABELS.personal) : undefined,
          list: visibleCategories,
        }];

  const renderGroup = ({ id, label, list }: (typeof groups)[number]) => (
    <section key={id} aria-label={label}>
      {label && (
        <div className="accounts-section-head">
          <h2>{label}</h2>
        </div>
      )}
      {renderList(list, id, canAdd && id !== "shared")}
    </section>
  );

  return (
    <>
      {inHouseholdWorkspace && ownedSections.map(({ home, data }) => renderOwnedSection(home, data))}
      {(onOpenRules || onOpenRecommendedCategories || onBulkAdd) && (
        <div className="panel category-toolbar">
          <div className="panel-inset bulk-toolbar">
            <span className="muted small">
              {" "}
              {uiText(
                "Automate categorization & tagging with deterministic rules.",
              )}{" "}
            </span>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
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
              {onOpenRecommendedCategories && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leadingIcon={Sparkles}
                  data-tour="categories-recommended"
                  disabled={busy}
                  onClick={onOpenRecommendedCategories}
                >
                  {t("recCat.button")}
                </Button>
              )}
              {onOpenRules && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leadingIcon={Wand2}
                  data-tour="categories-rules"
                  disabled={busy}
                  onClick={onOpenRules}
                >
                  {uiText("Manage rules (")}
                  {ledger.rules?.length ?? 0})
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
      {(visibleCategories.length > 0 || editableCategories.length > 0) && (
        <div className="panel category-toolbar">
          <div className="panel-inset bulk-toolbar">
            <label className="selection-label">
              <input
                type="checkbox"
                disabled={busy}
                checked={
                  selected.length === visibleCategories.length
                }
                ref={(el) => {
                  if (el)
                    el.indeterminate =
                      batchSelection.length > 0 && batchSelection.length < editableCategories.length;
                }}
                onChange={(e) =>
                  setSelectedCategories(
                    e.target.checked
                      ? new Set(editableCategories.map((c) => c.id))
                      : new Set(),
                  )
                }
              />{" "}
              {uiText("Select all")}{" "}
            </label>
            <span className="muted small">
              {batchSelection.length} {uiText("selected")}
            </span>
            {workspaceItemOperations && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                leadingIcon={Pencil}
                disabled={busy || !batchSelection.length || batchSelection.length > 100}
                onClick={() => setBulkEditing(batchSelection)}
              >
                {uiText("Edit or move selected")}
              </Button>
            )}
            {batchSelection.length > 100 && <span className="muted small">{uiText("Select at most 100 categories to edit at once.")}</span>}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="danger-outline"
              leadingIcon={Trash2}
              disabled={busy || !selected.length || includesOwnedSelection}
              onClick={() =>
                onDeleteCategories(
                  selected.map((c) => c.id),
                )
              }
            >
              {uiText("Delete selected")}
            </Button>
            {(selected.length > 0 || batchSelection.length > 0) && (
              <Button
                type="button"
                variant="text"
                size="sm"
                disabled={busy}
                onClick={() => setSelectedCategories(new Set())}
              >
                {uiText("Clear selection")}
              </Button>
            )}
            <label className="category-sort">
              {uiText("Sort by")}{" "}
              <select
                value={`${sort.key}:${sort.dir}`}
                onChange={(e) => {
                  const [key, dir] = e.target.value.split(":") as [CategorySortKey, CategorySort["dir"]];
                  setSort({ key, dir });
                }}
              >
                <option value="name:asc">{uiText("Name, A to Z")}</option>
                <option value="name:desc">{uiText("Name, Z to A")}</option>
                <option value="description:asc">{uiText("Description, A to Z")}</option>
                <option value="description:desc">{uiText("Description, Z to A")}</option>
                <option value="count:desc">{uiText("Most transactions")}</option>
                <option value="count:asc">{uiText("Fewest transactions")}</option>
                <option value="custom:asc">{uiText("Your own order")}</option>
              </select>
            </label>
          </div>
        </div>
      )}
      {/* Same order as every category picker: personal, each home's own, then shared in. */}
      {groups
        .filter(({ id, list }) => list.length > 0 && (inHouseholdWorkspace || id !== "shared"))
        .map(renderGroup)}
      {!inHouseholdWorkspace && ownedSections.map(({ home, data }) => renderOwnedSection(home, data))}
      {!inHouseholdWorkspace &&
        groups.filter(({ id, list }) => list.length > 0 && id === "shared").map(renderGroup)}
      {bulkEditing && workspaceItemOperations && (
        <WorkspaceItemEditor kind="categories" categories={bulkEditing} operations={workspaceItemOperations}
          homes={households} onClose={() => setBulkEditing(null)} />
      )}
      {!visibleCategories.length && !ownedSections.length && (
        <div className="panel">
          <div className="panel-body">
            <Empty
              title={uiText("No categories in this view")}
              text={uiText(canAdd ? "Create categories that fit your life." : "Share an existing category from Household → Shared categories.")}
            />
          </div>
        </div>
      )}
    </>
  );
}
