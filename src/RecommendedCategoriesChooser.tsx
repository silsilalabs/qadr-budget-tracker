import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Sparkles, X } from "lucide-react";
import { errorMessage, type Category } from "./domain";
import { useLocale } from "./i18n";
import {
  defaultRecommendedSelection,
  finalizeRecommendedCategoriesMap,
  findExistingRecommendedMatch,
  planRecommendedCategories,
  RECOMMENDED_CANONICAL_CATEGORIES,
  SALARY_INCOME_CATEGORY,
  type RecommendedCategoryId,
} from "./recommendedCategories";
import { Button, IconButton } from "@silsilalabs/ui";
import { isBackdropClick } from "./ui/backdropClick";

export function RecommendedCategoriesChooser({
  existingCategories,
  owner,
  busy = false,
  onCreateCategories,
  onDone,
  compact = false,
  submitLabelOverride,
}: {
  existingCategories: readonly Category[];
  owner: string;
  busy?: boolean;
  onCreateCategories: (
    rows: Omit<Category, "id">[],
    label: string,
  ) => Promise<Category[]>;
  onDone?: (result: { createdCount: number; reusedCount: number }) => void;
  compact?: boolean;
  submitLabelOverride?: string;
}) {
  const { locale, t } = useLocale();
  const [selected, setSelected] = useState<Set<RecommendedCategoryId>>(() =>
    defaultRecommendedSelection(),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [doneMsg, setDoneMsg] = useState("");

  const existingMatches = useMemo(() => {
    const map = new Map<RecommendedCategoryId, Category>();
    for (const spec of [
      ...RECOMMENDED_CANONICAL_CATEGORIES,
      SALARY_INCOME_CATEGORY,
    ]) {
      const m = findExistingRecommendedMatch(spec, existingCategories);
      if (m) map.set(spec.id, m);
    }
    return map;
  }, [existingCategories]);

  const plan = useMemo(
    () => planRecommendedCategories(selected, existingCategories, locale),
    [selected, existingCategories, locale],
  );

  function toggle(id: RecommendedCategoryId) {
    setDoneMsg("");
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAllCanonical() {
    setDoneMsg("");
    setSelected((prev) => {
      const next = new Set(prev);
      for (const spec of RECOMMENDED_CANONICAL_CATEGORIES) next.add(spec.id);
      return next;
    });
  }

  function clearAll() {
    setDoneMsg("");
    setSelected(new Set());
  }

  async function handleApply() {
    if (saving || busy || selected.size === 0) return;
    setSaving(true);
    setError("");
    setDoneMsg("");
    try {
      const created = plan.toCreate.length
        ? await onCreateCategories(
            plan.toCreate.map((item) => item.draft),
            t("recCat.queueLabel", { count: plan.toCreate.length }),
          )
        : [];
      finalizeRecommendedCategoriesMap({
        owner,
        selectedIds: selected,
        plan,
        created,
        existing: existingCategories,
      });
      setDoneMsg(t("recCat.applyDone"));
      onDone?.({
        createdCount: created.length,
        reusedCount: plan.reused.length,
      });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  const submitLabel = (() => {
    if (saving) return t("recCat.creating");
    if (submitLabelOverride) return submitLabelOverride;
    if (plan.toCreate.length === 1) return t("recCat.applyCreateOne");
    if (plan.toCreate.length > 1) {
      return t("recCat.applyCreate", { count: plan.toCreate.length });
    }
    return t("recCat.applyLinkOnly", { count: plan.reused.length });
  })();

  const salaryMatch = existingMatches.get(SALARY_INCOME_CATEGORY.id);

  return (
    <div className={`rec-cat-chooser ${compact ? "is-compact" : ""}`}>
      <div className="rec-cat-toolbar">
        <span className="muted small">
          {t("recCat.subtitle")}
        </span>
        <div className="rec-cat-toolbar-actions">
          <Button
            variant="text"
            type="button"
            disabled={saving || busy}
            onClick={selectAllCanonical}
          >
            {t("recCat.selectAll")}
          </Button>
          <Button variant="text" type="button" disabled={saving || busy} onClick={clearAll}>
            {t("recCat.clearAll")}
          </Button>
        </div>
      </div>

      <div className="rec-cat-grid" role="group" aria-label={t("recCat.title")}>
        {RECOMMENDED_CANONICAL_CATEGORIES.map((spec) => {
          const checked = selected.has(spec.id);
          const match = existingMatches.get(spec.id);
          return (
            <label
              key={spec.id}
              className={`rec-cat-item ${checked ? "is-selected" : ""}`}
            >
              <input
                type="checkbox"
                checked={checked}
                disabled={saving || busy}
                onChange={() => toggle(spec.id)}
              />
              <span
                className="rec-cat-emoji"
                style={{
                  background: `${spec.color}1f`,
                  color: spec.color,
                }}
                aria-hidden
              >
                {spec.emoji}
              </span>
              <span className="rec-cat-info">
                <span className="rec-cat-name-row">
                  <strong>{spec.name[locale]}</strong>
                  {match && (
                    <span className="rec-cat-badge">
                      <Check size={11} aria-hidden /> {t("recCat.alreadyHave")}
                    </span>
                  )}
                </span>
                <small className="muted">{spec.description[locale]}</small>
              </span>
            </label>
          );
        })}
      </div>

      <div className="rec-cat-extra">
        <div className="rec-cat-extra-head">
          <strong>{t("recCat.incomeExtraTitle")}</strong>
          <small className="muted">{t("recCat.incomeExtraHint")}</small>
        </div>
        <label
          className={`rec-cat-item ${selected.has(SALARY_INCOME_CATEGORY.id) ? "is-selected" : ""}`}
        >
          <input
            type="checkbox"
            checked={selected.has(SALARY_INCOME_CATEGORY.id)}
            disabled={saving || busy}
            onChange={() => toggle(SALARY_INCOME_CATEGORY.id)}
          />
          <span
            className="rec-cat-emoji"
            style={{
              background: `${SALARY_INCOME_CATEGORY.color}1f`,
              color: SALARY_INCOME_CATEGORY.color,
            }}
            aria-hidden
          >
            {SALARY_INCOME_CATEGORY.emoji}
          </span>
          <span className="rec-cat-info">
            <span className="rec-cat-name-row">
              <strong>{SALARY_INCOME_CATEGORY.name[locale]}</strong>
              {salaryMatch && (
                <span className="rec-cat-badge">
                  <Check size={11} aria-hidden /> {t("recCat.alreadyHave")}
                </span>
              )}
            </span>
            <small className="muted">
              {SALARY_INCOME_CATEGORY.description[locale]}
            </small>
          </span>
        </label>
      </div>

      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {doneMsg && (
        <div className="rec-cat-success" role="status">
          <Check size={15} aria-hidden /> {doneMsg}
        </div>
      )}

      <div className="rec-cat-actions">
        <Button
          variant="primary"
          type="button"
          disabled={saving || busy || selected.size === 0}
          onClick={() => void handleApply()}
        >
          <Sparkles size={15} aria-hidden /> {submitLabel}
        </Button>
      </div>
    </div>
  );
}

export function RecommendedCategoriesModal({
  existingCategories,
  owner,
  busy = false,
  onCreateCategories,
  onClose,
}: {
  existingCategories: readonly Category[];
  owner: string;
  busy?: boolean;
  onCreateCategories: (
    rows: Omit<Category, "id">[],
    label: string,
  ) => Promise<Category[]>;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="modal rec-cat-modal"
      aria-labelledby="rec-cat-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (isBackdropClick(e)) onClose();
      }}
    >
      <div className="modal-head">
        <div>
          <span className="eyebrow">{t("nav.Categories")}</span>
          <h2 id="rec-cat-modal-title">{t("recCat.title")}</h2>
        </div>
        <IconButton
          icon={X}
          label={t("common.close")}
          variant="text"
          size="sm"
          type="button"
          onClick={onClose}
        />
      </div>
      <RecommendedCategoriesChooser
        existingCategories={existingCategories}
        owner={owner}
        busy={busy}
        onCreateCategories={onCreateCategories}
        onDone={() => {
          onClose();
        }}
      />
    </dialog>
  );
}
