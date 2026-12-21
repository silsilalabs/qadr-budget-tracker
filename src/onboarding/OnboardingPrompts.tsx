import { ArrowRight, CircleHelp, Play, Plus, Sparkles, X } from "lucide-react";
import { useLocale } from "../i18n";
import {
  countCompletedSetupChapters,
  EXISTING_USER_BANNER_TIP,
  isTipDismissed,
  PAUSE_CHIP_DISMISSED_TIP,
  type OnboardingState,
} from "./onboardingState";
import { Button, IconButton } from "@silsilalabs/ui";

/** Small, dismissible "Continue setup (X of 3 done)" chip shown when paused. */
export function OnboardingPauseChip({
  state,
  onResume,
  onDismiss,
}: {
  state: OnboardingState;
  onResume: () => void;
  onDismiss: () => void;
}) {
  const { t } = useLocale();
  if (state.status !== "paused" || isTipDismissed(state, PAUSE_CHIP_DISMISSED_TIP)) {
    return null;
  }
  const done = countCompletedSetupChapters(state);
  return (
    <div className="tour-pause-chip" role="region" aria-label={t("tour.continueWalkthrough")}>
      <button type="button" className="tour-pause-chip-main" onClick={onResume}>
        <Play size={14} aria-hidden />
        <span>{t("tour.pauseChip", { done })}</span>
        <ArrowRight size={14} className="rtl-flip" aria-hidden />
      </button>
      <IconButton
        icon={X}
        label={t("tour.dismiss")}
        variant="text"
        size="sm"
        className="tour-pause-chip-close"
        type="button"
        onClick={onDismiss}
      />
    </div>
  );
}

/** One-time dismissible banner shown to existing users auto-marked as completed. */
export function ExistingUserTourBanner({
  visible,
  onOpenHelp,
  onDismiss,
}: {
  visible: boolean;
  onOpenHelp: () => void;
  onDismiss: () => void;
}) {
  const { t } = useLocale();
  if (!visible) return null;
  return (
    <div className="tour-existing-banner" role="region" aria-label={t("nav.Help")}>
      <div className="tour-existing-banner-copy">
        <Sparkles size={16} aria-hidden />
        <span>{t("tour.existingBannerText")}</span>
      </div>
      <div className="tour-existing-banner-actions">
        <Button variant="secondary" type="button" onClick={onOpenHelp}>
          <CircleHelp size={14} aria-hidden /> {t("tour.existingBannerCta")}
        </Button>
        <IconButton
          icon={X}
          label={t("tour.dismiss")}
          variant="text"
          size="sm"
          type="button"
          onClick={onDismiss}
        />
      </div>
    </div>
  );
}

/** Single empty-state card on Overview/Home when setup was skipped and user has zero accounts. */
export function SkippedEmptyAccountsCard({
  state,
  accountsCount,
  onAddAccount,
  onStartWalkthrough,
}: {
  state: OnboardingState;
  accountsCount: number;
  onAddAccount: () => void;
  onStartWalkthrough: () => void;
}) {
  const { t } = useLocale();
  if (state.status !== "skipped" || accountsCount > 0) return null;
  return (
    <section className="panel tour-skipped-empty" aria-labelledby="tour-empty-title">
      <div>
        <h3 id="tour-empty-title">{t("tour.emptyTitle")}</h3>
        <p className="muted">{t("tour.emptyBody")}</p>
      </div>
      <div className="tour-skipped-empty-actions">
        <Button variant="primary" type="button" onClick={onAddAccount}>
          <Plus size={15} aria-hidden /> {t("tour.emptyAddAccount")}
        </Button>
        <Button variant="secondary" type="button" onClick={onStartWalkthrough}>
          {t("tour.emptyStartTour")}
        </Button>
      </div>
    </section>
  );
}

export { EXISTING_USER_BANNER_TIP, PAUSE_CHIP_DISMISSED_TIP };
