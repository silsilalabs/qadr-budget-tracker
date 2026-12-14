import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ChevronRight,
  Compass,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import {
  getHelpArticleById,
  HELP_ARTICLES,
  HELP_SECTIONS,
  searchHelpArticles,
  type HelpArticle,
} from "./help/articles";
import { useLocale } from "./i18n";
import {
  countCompletedSetupChapters,
  type ChapterId,
  type OnboardingState,
} from "./onboarding/onboardingState";
import { TOUR_CHAPTERS } from "./onboarding/tours";
import type { ShortTourId } from "./onboarding/tourTypes";
import { RECOMMENDED_CANONICAL_CATEGORIES } from "./recommendedCategories";

function platformBadgeText(
  article: HelpArticle,
  t: ReturnType<typeof useLocale>["t"],
): string | null {
  if (!article.platforms || article.platforms.length === 0) return null;
  if (article.platforms.length === 1) {
    return article.platforms[0] === "apk"
      ? t("help.platform.apk")
      : t("help.platform.web");
  }
  return null;
}

export function HelpPage({
  onboardingState,
  initialArticleId,
  onClearInitialArticle,
  onContinueWalkthrough,
  onRestartWalkthrough,
  onStartChapter,
  onStartShortTour,
  onOpenRecommendedCategories,
}: {
  onboardingState: OnboardingState;
  initialArticleId?: string | null;
  onClearInitialArticle?: () => void;
  onContinueWalkthrough: () => void;
  onRestartWalkthrough: () => void;
  onStartChapter: (chapterId: ChapterId) => void;
  onStartShortTour: (tourId: ShortTourId) => void;
  onOpenRecommendedCategories?: () => void;
}) {
  const { locale, t } = useLocale();
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(
    initialArticleId ?? null,
  );
  const [chapterPickerOpen, setChapterPickerOpen] = useState(false);

  useEffect(() => {
    if (initialArticleId) {
      setSelectedId(initialArticleId);
      onClearInitialArticle?.();
    }
  }, [initialArticleId, onClearInitialArticle]);

  const selectedArticle = useMemo(
    () => getHelpArticleById(selectedId),
    [selectedId],
  );

  const filtered = useMemo(
    () => searchHelpArticles(query, locale, HELP_ARTICLES),
    [query, locale],
  );

  const grouped = useMemo(() => {
    const bySection = new Map<string, HelpArticle[]>();
    for (const art of filtered) {
      const list = bySection.get(art.section) ?? [];
      list.push(art);
      bySection.set(art.section, list);
    }
    return HELP_SECTIONS.map((sec) => ({
      ...sec,
      articles: bySection.get(sec.id) ?? [],
    })).filter((sec) => sec.articles.length > 0);
  }, [filtered]);

  const setupDone = countCompletedSetupChapters(onboardingState);
  const statusLabel = (() => {
    switch (onboardingState.status) {
      case "in_progress":
        return t("tour.statusInProgress");
      case "paused":
        return t("tour.statusPaused", { done: setupDone });
      case "skipped":
        return t("tour.statusSkipped");
      case "completed":
        return t("tour.statusCompleted");
      default:
        return t("tour.statusNotStarted");
    }
  })();

  const showContinue =
    onboardingState.status === "paused" ||
    onboardingState.status === "in_progress";

  return (
    <div className="help-page">
      {/* Walkthrough status & controls bar */}
      <section
        className="panel"
        aria-label={t("help.walkthroughCardTitle")}
      >
        <div className="panel-inset help-walkthrough-bar">
          <div className="help-walkthrough-info">
            <strong>{t("help.walkthroughCardTitle")}</strong>
            <span className="muted small">{statusLabel}</span>
          </div>
          <div className="help-walkthrough-actions">
            {showContinue && (
              <button
                type="button"
                className="primary"
                onClick={onContinueWalkthrough}
              >
                <Play size={14} aria-hidden /> {t("tour.continueWalkthrough")}
              </button>
            )}
            <button
              type="button"
              className={showContinue ? "secondary" : "primary"}
              onClick={onRestartWalkthrough}
            >
              <RotateCcw size={14} aria-hidden /> {t("tour.restart")}
            </button>
            <button
              type="button"
              className="secondary"
              aria-expanded={chapterPickerOpen}
              onClick={() => setChapterPickerOpen((v) => !v)}
            >
              <Compass size={14} aria-hidden /> {t("tour.pickChapter")}
            </button>
          </div>
          {chapterPickerOpen && (
            <div className="help-chapter-picker">
              {TOUR_CHAPTERS.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setChapterPickerOpen(false);
                    onStartChapter(ch.id);
                  }}
                >
                  {t(ch.titleKey)}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Search input */}
      <div className="help-search-wrap">
        <Search size={17} aria-hidden />
        <input
          type="search"
          aria-label={t("help.searchPlaceholder")}
          placeholder={t("help.searchPlaceholder")}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (selectedId && e.target.value.trim()) setSelectedId(null);
          }}
        />
        {query && (
          <button
            type="button"
            className="icon-button"
            aria-label={t("help.clearSearch")}
            onClick={() => setQuery("")}
          >
            <X size={15} />
          </button>
        )}
      </div>

      {/* Article detail view */}
      {selectedArticle ? (
        <article className="panel">
          <div className="panel-inset help-article-view">
            <div>
              <button
                type="button"
                className="text-button"
                onClick={() => setSelectedId(null)}
              >
                <ArrowLeft size={14} className="rtl-flip" aria-hidden />{" "}
                {t("help.backToList")}
              </button>
            </div>

            <div className="help-article-card-head">
              <h2>{t(selectedArticle.titleKey)}</h2>
              {platformBadgeText(selectedArticle, t) && (
                <span className="help-platform-badge">
                  {platformBadgeText(selectedArticle, t)}
                </span>
              )}
            </div>

            <p className="muted">{t(selectedArticle.summaryKey)}</p>

            <div className="help-article-body">
              {selectedArticle.bodyKeys.map((key) => (
                <p key={key}>{t(key)}</p>
              ))}
            </div>

            {selectedArticle.showRecommendedCategories && (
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
              {selectedArticle.tourId && (
                <button
                  type="button"
                  className="primary"
                  onClick={() => onStartShortTour(selectedArticle.tourId!)}
                >
                  <Play size={14} aria-hidden /> {t("tour.showMe")}
                </button>
              )}
              {selectedArticle.showRecommendedCategories &&
                onOpenRecommendedCategories && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={onOpenRecommendedCategories}
                  >
                    <Sparkles size={14} aria-hidden /> {t("recCat.button")}
                  </button>
                )}
            </div>

            {selectedArticle.related.length > 0 && (
              <div style={{ display: "grid", gap: "8px", paddingTop: "8px", borderTop: "1px solid var(--line)" }}>
                <strong className="small">{t("help.relatedTitle")}</strong>
                <div className="help-related-list">
                  {selectedArticle.related.map((relId) => {
                    const rel = getHelpArticleById(relId);
                    if (!rel) return null;
                    return (
                      <button
                        key={rel.id}
                        type="button"
                        className="secondary"
                        onClick={() => setSelectedId(rel.id)}
                      >
                        {t(rel.titleKey)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </article>
      ) : grouped.length === 0 ? (
        <div className="panel">
          <div className="panel-body help-no-results">
            <h3>{t("help.noResultsTitle")}</h3>
            <p className="muted" style={{ marginTop: "6px" }}>
              {t("help.noResultsBody")}
            </p>
          </div>
        </div>
      ) : (
        <div className="help-sections">
          {grouped.map((section) => (
            <section className="help-section" key={section.id}>
              <h2 className="help-section-title">{t(section.titleKey)}</h2>
              <div className="help-article-grid">
                {section.articles.map((article) => {
                  const badge = platformBadgeText(article, t);
                  return (
                    <div
                      key={article.id}
                      className="help-article-card"
                      data-help-article={article.id}
                    >
                      <div className="help-article-card-head">
                        <button
                          type="button"
                          className="text-button"
                          style={{
                            textAlign: "start",
                            padding: 0,
                            fontWeight: 700,
                            color: "var(--text)",
                          }}
                          onClick={() => setSelectedId(article.id)}
                        >
                          {t(article.titleKey)}
                        </button>
                        {badge && (
                          <span className="help-platform-badge">{badge}</span>
                        )}
                      </div>
                      <p className="muted small">{t(article.summaryKey)}</p>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "8px",
                          marginTop: "6px",
                        }}
                      >
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => setSelectedId(article.id)}
                        >
                          {t("nav.Help")}{" "}
                          <ChevronRight size={14} className="rtl-flip" aria-hidden />
                        </button>
                        {article.tourId && (
                          <button
                            type="button"
                            className="secondary"
                            style={{ minHeight: "34px", padding: "4px 10px", fontSize: "0.82rem" }}
                            onClick={() => onStartShortTour(article.tourId!)}
                          >
                            <Play size={12} aria-hidden /> {t("tour.showMe")}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
