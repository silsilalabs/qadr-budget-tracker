import { useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";
import {
  categoriesWithCopies,
  clearedSummary,
  mergingCategories,
  moveNeedsConfirmation,
  type ClearedPart,
  stayingSummary,
  type CategoryMovePreview,
  type StayingPart,
} from "./categoryMovePreview";
import { errorMessage, money, type Budget, type Category } from "./domain";
import { formatLocalizedDate, formatLocalizedNumber, translateText as uiText } from "./i18n";
import type { ScopeHousehold } from "./scope";

export type CategoryBatchEdit = {
  id: string;
  name?: string;
  description?: string;
  color?: string;
};

export interface WorkspaceItemOperations {
  userId: string;
  categoryBatch: (
    edits: CategoryBatchEdit[],
    move?: { destination: string | null; takeLinked?: boolean },
  ) => Promise<void>;
  /** What a move into a household takes along. Null: the server can't tell. */
  previewCategoryMove?: (
    ids: string[],
    destination: string,
  ) => Promise<CategoryMovePreview | null>;
  formatAmount?: (amount: number, currency: string) => string;
  moveBudget: (
    budgetId: string,
    destination: string | null,
    categoryId: string,
  ) => Promise<void>;
  destinationCategories: (householdId: string | null) => Promise<Category[]>;
}

const PERSONAL = "personal";
const LIST_STEP = 20;

const STAYING_LABELS: Record<StayingPart, string> = {
  transactions: "{count} transactions",
  "split lines": "{count} split lines",
  budgets: "{count} budgets",
  "recurring items": "{count} recurring items",
  rules: "{count} rules",
  "message suggestions": "{count} message suggestions",
  "learning examples": "{count} learning examples",
  "shared expenses in other households": "{count} shared expenses in other households",
  "sharing setting": "the sharing setting",
};

const CLEARED_LABELS: Record<ClearedPart, string> = {
  "recurring items": "{count} recurring items",
  rules: "{count} rules",
  "message suggestions": "{count} message suggestions",
  "learning examples": "{count} learning examples",
};

const quoted = (names: string[]) => names.map((name) => `“${name}”`).join(", ");

const withCount = (text: string, count: number) =>
  uiText(text).replace("{count}", formatLocalizedNumber(count));

export function WorkspaceItemEditor(
  props: {
    operations: WorkspaceItemOperations;
    homes: ScopeHousehold[];
    onClose: () => void;
  } & (
    | {
        kind: "categories";
        categories: Category[];
      }
    | {
        kind: "budget";
        budget: Budget;
        categoryName: string;
      }
  ),
) {
  const { operations, homes, onClose, kind } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [destination, setDestination] = useState("");
  const [replaceDescription, setReplaceDescription] = useState(false);
  const [replaceColor, setReplaceColor] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState("");
  const [budgetCategories, setBudgetCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // The caller rebuilds these functions on every render, so keep the latest
  // in refs: otherwise each re-render would fetch again, and after a save the
  // dialog would keep asking about categories that no longer exist.
  const categoryLoaderRef = useRef(operations.destinationCategories);
  categoryLoaderRef.current = operations.destinationCategories;
  const previewLoaderRef = useRef(operations.previewCategoryMove);
  previewLoaderRef.current = operations.previewCategoryMove;
  const previewLoader = operations.previewCategoryMove;
  const hasPreview = Boolean(previewLoader);
  const [preview, setPreview] = useState<CategoryMovePreview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [confirmLinked, setConfirmLinked] = useState(false);
  const [shownRows, setShownRows] = useState(LIST_STEP);
  const movingCategoryIds =
    props.kind === "categories" ? props.categories.map((c) => c.id) : [];
  const movingKey = movingCategoryIds.join(",");
  const allPersonal =
    props.kind === "categories" &&
    props.categories.every((c) => !c.household_owned);
  const homeName = homes.find((home) => home.id === destination)?.name ?? "";
  // The preview is worked out from the current names, so names stay as they are during a checked move.
  const namesLocked =
    kind === "categories" &&
    Boolean(destination) &&
    destination !== PERSONAL &&
    allPersonal &&
    Boolean(previewLoader);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  useEffect(() => {
    if (kind !== "budget" || !destination) return;
    let current = true;
    void categoryLoaderRef.current(destination === PERSONAL ? null : destination)
      .then((rows) => {
        if (current) setBudgetCategories(rows);
      })
      .catch((cause: unknown) => {
        if (current) setError(errorMessage(cause));
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [kind, destination]);

  useEffect(() => {
    if (
      kind !== "categories" ||
      !destination ||
      destination === PERSONAL ||
      !allPersonal ||
      !hasPreview
    ) {
      return;
    }
    let current = true;
    void previewLoaderRef.current!(movingKey.split(","), destination)
      .then((result) => {
        if (current) setPreview(result);
      })
      .catch((cause: unknown) => {
        if (current) setPreviewError(errorMessage(cause));
      })
      .finally(() => {
        if (current) setPreviewing(false);
      });
    return () => {
      current = false;
    };
  }, [kind, destination, allPersonal, movingKey, hasPreview]);

  const needsConfirmation = Boolean(
    preview && moveNeedsConfirmation(preview),
  );
  const formatAmount = operations.formatAmount ?? money;

  const possibleHomes =
    kind === "budget"
      ? homes.filter(
          (home) =>
            !props.budget.household_owned ||
            props.budget.household_id !== home.id,
        )
      : homes;
  const canMoveToPersonal =
    kind !== "budget" || Boolean(props.budget.household_id);
  const destinations = (
    <>
      {canMoveToPersonal && (
        <option value={PERSONAL}>{uiText("Personal workspace")}</option>
      )}
      {possibleHomes.map((home) => (
        <option key={home.id} value={home.id}>
          {home.name}
        </option>
      ))}
    </>
  );

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || loading) return;
    const values = new FormData(event.currentTarget);
    setError("");
    setSaving(true);
    try {
      const target = destination === PERSONAL ? null : destination;
      if (props.kind === "budget") {
        await operations.moveBudget(props.budget.id, target, selectedCategory);
      } else {
        const color = String(values.get("color") ?? "").trim();
        const description = String(values.get("description") ?? "").trim();
        const edits = props.categories.map((category) => {
          const rawName = String(values.get(`name-${category.id}`) ?? "");
          return {
            id: category.id,
            ...(rawName !== category.name ? { name: rawName.trim() } : {}),
            ...(values.has("apply-description") ? { description } : {}),
            ...(values.has("apply-color") ? { color } : {}),
          };
        });
        if (
          !destination &&
          edits.every((item) => Object.keys(item).length === 1)
        ) {
          throw new Error(uiText("Change a category or select a destination."));
        }
        await operations.categoryBatch(
          edits,
          destination
            ? {
                destination: target,
                ...(needsConfirmation && confirmLinked
                  ? { takeLinked: true }
                  : {}),
              }
            : undefined,
        );
      }
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="modal"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onClose();
      }}
    >
      <div className="modal-head">
        <h2 id={titleId}>
          {uiText(
            kind === "budget" ? "Move budget" : "Edit selected categories",
          )}
        </h2>
        <button
          type="button"
          className="icon-button"
          aria-label={uiText("Close dialog")}
          disabled={saving}
          onClick={onClose}
        >
          <X size={21} />
        </button>
      </div>
      <form onSubmit={submit}>
        <label>
          {uiText("Destination workspace")}
          <select
            disabled={saving}
            required={kind === "budget"}
            value={destination}
            onChange={(event) => {
              setDestination(event.target.value);
              setSelectedCategory("");
              setBudgetCategories([]);
              setLoading(kind === "budget" && !!event.target.value);
              setError("");
              setPreview(null);
              setPreviewError("");
              setConfirmLinked(false);
              setShownRows(LIST_STEP);
              setPreviewing(
                kind === "categories" &&
                  !!event.target.value &&
                  event.target.value !== PERSONAL &&
                  allPersonal &&
                  !!previewLoader,
              );
            }}
          >
            <option value="">
              {uiText(
                kind === "budget"
                  ? "Choose a workspace"
                  : "Keep current workspace",
              )}
            </option>
            {destinations}
          </select>
        </label>
        {props.kind === "budget" ? (
          <>
            <p className="form-hint">
              {props.categoryName} ·{" "}
              {uiText(
                "The limit and dates move. Transactions stay in their original categories.",
              )}
            </p>
            {destination && (
              <label>
                {uiText("Destination category")}
                <select
                  required
                  disabled={saving || loading || !budgetCategories.length}
                  value={selectedCategory}
                  onChange={(event) => setSelectedCategory(event.target.value)}
                >
                  <option value="">
                    {uiText(loading ? "Loading…" : "Choose a category")}
                  </option>
                  {budgetCategories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {destination && !loading && !error && !budgetCategories.length && (
              <p className="form-hint">
                {uiText(
                  "Create a category in that workspace before moving this budget.",
                )}
              </p>
            )}
          </>
        ) : (
          <>
            {destination && previewing && (
              <p className="form-hint" role="status">
                {uiText("Checking what goes with these categories…")}
              </p>
            )}
            {destination && !previewing && previewError && (
              <p className="error-text small" role="alert">
                {previewError}
              </p>
            )}
            {destination && !previewing && !preview && !previewError && (
              <p className="form-hint">
                {uiText(
                  "Only unused categories can move. Existing transactions and rules will not be shared.",
                )}
              </p>
            )}
            {destination && preview && needsConfirmation && (
              <MovePreviewNotice
                preview={preview}
                homeName={homeName}
                shownRows={shownRows}
                onShowMore={() => setShownRows((n) => n + 100)}
                formatAmount={formatAmount}
                confirmed={confirmLinked}
                disabled={saving}
                onConfirm={setConfirmLinked}
              />
            )}
            {namesLocked && (
              <p className="form-hint">
                {uiText("Rename categories after the move, so the check above stays accurate.")}
              </p>
            )}
            {props.categories.map((category) => (
              <label key={`${category.id}-${namesLocked ? "locked" : "open"}`}>
                {uiText("Category name")}: {category.name}
                <input
                  name={`name-${category.id}`}
                  required
                  maxLength={80}
                  defaultValue={category.name}
                  readOnly={namesLocked}
                  disabled={saving}
                />
              </label>
            ))}
            <label className="selection-label">
              <input
                type="checkbox"
                name="apply-description"
                disabled={saving}
                checked={replaceDescription}
                onChange={(e) => setReplaceDescription(e.target.checked)}
              />
              {uiText("Replace description for all selected")}
            </label>
            <label>
              {uiText("Description")}
              <input
                name="description"
                disabled={saving || !replaceDescription}
                maxLength={500}
              />
            </label>
            <label className="selection-label">
              <input
                type="checkbox"
                name="apply-color"
                disabled={saving}
                checked={replaceColor}
                onChange={(e) => setReplaceColor(e.target.checked)}
              />
              {uiText("Set one color for all selected")}
            </label>
            <label>
              {uiText("Color")}
              <input
                type="color"
                name="color"
                disabled={saving || !replaceColor}
                defaultValue="#54245f"
              />
            </label>
          </>
        )}
        {error && (
          <p className="error-text small" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button
            type="button"
            className="secondary"
            disabled={saving}
            onClick={onClose}
          >
            {uiText("Cancel")}
          </button>
          <button
            type="submit"
            className="primary"
            disabled={
              saving ||
              loading ||
              previewing ||
              (kind === "budget" && !selectedCategory) ||
              (needsConfirmation && !confirmLinked)
            }
          >
            {saving
              ? uiText("Saving…")
              : destination && needsConfirmation && preview?.moving_transactions
                ? withCount(
                    preview.moving_transactions === 1
                      ? "Move with 1 transaction"
                      : "Move with {count} transactions",
                    preview.moving_transactions,
                  )
                : uiText(destination ? "Move to workspace" : "Save changes")}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function MovePreviewNotice({
  preview,
  homeName,
  shownRows,
  onShowMore,
  formatAmount,
  confirmed,
  disabled,
  onConfirm,
}: {
  preview: CategoryMovePreview;
  homeName: string;
  shownRows: number;
  onShowMore: () => void;
  formatAmount: (amount: number, currency: string) => string;
  confirmed: boolean;
  disabled: boolean;
  onConfirm: (value: boolean) => void;
}) {
  const moving = preview.moving_transactions;
  const copies = categoriesWithCopies(preview);
  const staying = stayingSummary(preview);
  const merges = mergingCategories(preview);
  const cleared = clearedSummary(preview);
  const rows = preview.transactions.slice(0, shownRows);
  const listed = preview.transactions.length;
  return (
    <div className="notice move-preview">
      <p className="move-preview-lead">
        {moving
          ? withCount(
              moving === 1
                ? "1 transaction will move to {home} with these categories."
                : "{count} transactions will move to {home} with these categories.",
              moving,
            ).replace("{home}", homeName)
          : uiText("No transactions will move to {home}.").replace(
              "{home}",
              homeName,
            )}
      </p>
      {moving > 0 && (
        <p>
          {uiText(
            "They are expenses and refunds on {home}'s accounts, or expenses you already share with it. Everyone in {home} will see them under the household category. Amounts, dates and accounts stay the same.",
          ).replaceAll("{home}", homeName)}
        </p>
      )}
      {merges.length > 0 && (
        <p>
          {uiText(
            "{home} already has {names}, so these join the existing categories instead of making a second one.",
          )
            .replace("{home}", homeName)
            .replace("{names}", quoted(merges.map((c) => c.merge_into!.name)))}
        </p>
      )}
      {copies.length > 0 && (
        <p>
          {uiText(
            "{names} stays in your personal categories too, for what is only yours: {parts}.",
          )
            .replace("{names}", quoted(copies.map((c) => c.name)))
            .replace(
              "{parts}",
              staying
                .map(({ part, count }) => withCount(STAYING_LABELS[part], count))
                .join(", "),
            )}
        </p>
      )}
      {cleared.length > 0 && (
        <p>
          {uiText(
            "Household categories can't be used for these, so they will have no category: {parts}.",
          ).replace(
            "{parts}",
            cleared
              .map(({ part, count }) => withCount(CLEARED_LABELS[part], count))
              .join(", "),
          )}
        </p>
      )}
      {rows.length > 0 && (
        <ul
          className="move-preview-list"
          aria-label={uiText("Transactions that will move")}
        >
          {rows.map((t) => (
            <li key={t.id} className="move-preview-row">
              <span className="move-preview-date">
                {formatLocalizedDate(t.date)}
              </span>
              <span className="move-preview-main">
                <b>{t.payee || uiText("No payee")}</b>
                <span className="muted small">
                  {t.account_name} · {t.category_name}
                </span>
              </span>
              <span className="move-preview-amount">
                {t.type === "income" ? "+" : ""}
                {formatAmount(t.amount, t.currency)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {listed > rows.length && (
        <button type="button" className="text-button" onClick={onShowMore}>
          {withCount("Show more ({count} left)", listed - rows.length)}
        </button>
      )}
      {moving > listed && (
        <p className="muted small">
          {withCount("Showing the newest {count}.", listed)}
        </p>
      )}
      <label className="selection-label">
        <input
          type="checkbox"
          checked={confirmed}
          disabled={disabled}
          onChange={(event) => onConfirm(event.target.checked)}
        />
        {uiText(
          moving
            ? "Move these transactions with the categories"
            : "Move the categories as described",
        )}
      </label>
    </div>
  );
}
