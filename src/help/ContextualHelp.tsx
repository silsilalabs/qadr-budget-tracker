import { useEffect, useRef } from "react";
import { CircleHelp, ExternalLink, Play, Sparkles, X } from "lucide-react";
import { getHelpArticleById } from "./articles";
import { useLocale } from "../i18n";
import type { ShortTourId } from "../onboarding/tourTypes";
import { RECOMMENDED_CANONICAL_CATEGORIES } from "../recommendedCategories";

/** Small contextual "?" button that opens a Help article without leaving the screen. */
export function HelpContextButton({
  articleId,
  topicLabel,
  onOpenHelpArticle,
}: {
  articleId: string;
  topicLabel: string;
  onOpenHelpArticle: (articleId: string) => void;
}) {
  const { t } = useLocale();
  const label = t("help.contextButton", { topic: topicLabel });
  return (
    <button
      type="button"
      className="help-context-btn"
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        onOpenHelpArticle(articleId);
      }}
    >
      <CircleHelp size={16} aria-hidden />
    </button>
  );
}

/** Side sheet (web) / bottom sheet (APK & phone) for contextual Help articles. */
export function ContextualHelpSheet({
  articleId,
  onClose,
  onOpenFullHelp,
  onSelectArticle,
  onStartShortTour,
  onOpenRecommendedCategories,
}: {
  articleId: string | null;
  onClose: () => void;
  onOpenFullHelp: (articleId: string) => void;
  onSelectArticle: (articleId: string) => void;
  onStartShortTour: (tourId: ShortTourId) => void;
  onOpenRecommendedCategories?: () => void;
}) {
  const { locale, t } = useLocale();
  const sheetRef = useRef<HTMLDivElement>(null);
  const article = getHelpArticleById(articleId);

  useEffect(() => {
    if (!article) return;
    const prev = document.activeElement as HTMLElement | null;
    sheetRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (prev?.isConnected) {
        try {
          prev.focus();
        } catch {
          // Ignore focus restore error.
        }
      }
    };
  }, [article?.id, onClose]);

  if (!article) return null;

  return (
    <div
      className="help-sheet-backdrop"
      onClick={onClose}
      role="presentation"
    >
      <div
        ref={sheetRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-sheet-title"
        className="help-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="help-sheet-head">
          <div>
            <span className="eyebrow">{t("nav.Help")}</span>
            <h2 id="help-sheet-title">{t(article.titleKey)}</h2>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label={t("common.close")}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <p className="muted">{t(article.summaryKey)}</p>

        <div className="help-article-body">
          {article.bodyKeys.map((key) => (
            <p key={key}>{t(key)}</p>
          ))}
        </div>

        {article.showRecommendedCategories && (
          <div className="help-cat-table">
            {RECOMMENDED_CANONICAL_CATEGORIES.map((cat) => (
              <div className="help-cat-pill" key={cat.id}>
                <span aria-hidden>{cat.emoji}</span>
                <span>{cat.name[locale]}</span>
              </div>
            ))}
          </div>
        )}

        <div className="help-article-cta-row">
          {article.tourId && (
            <button
              type="button"
              className="primary"
              onClick={() => {
                onClose();
                onStartShortTour(article.tourId!);
              }}
            >
              <Play size={14} aria-hidden /> {t("tour.showMe")}
            </button>
          )}
          {article.showRecommendedCategories && onOpenRecommendedCategories && (
            <button
              type="button"
              className="secondary"
              onClick={() => {
                onClose();
                onOpenRecommendedCategories();
              }}
            >
              <Sparkles size={14} aria-hidden /> {t("recCat.button")}
            </button>
          )}
          <button
            type="button"
            className="secondary"
            onClick={() => {
              onClose();
              onOpenFullHelp(article.id);
            }}
          >
            <ExternalLink size={14} aria-hidden /> {t("help.openFullPage")}
          </button>
        </div>

        {article.related.length > 0 && (
          <div style={{ display: "grid", gap: "8px", paddingTop: "8px", borderTop: "1px solid var(--line)" }}>
            <strong className="small">{t("help.relatedTitle")}</strong>
            <div className="help-related-list">
              {article.related.map((relId) => {
                const rel = getHelpArticleById(relId);
                if (!rel) return null;
                return (
                  <button
                    key={rel.id}
                    type="button"
                    className="secondary"
                    onClick={() => onSelectArticle(rel.id)}
                  >
                    {t(rel.titleKey)}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
