import { Badge, Button } from "@silsilalabs/ui";
import { capturedAlertQueueLabel, type CapturedAlertQueueSummary } from "../triageInbox";
import { BRAND } from "../brand.ts";
import { useState } from "react";
import {
  AlertCircle,
  BarChart3,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  Compass,
  Fingerprint,
  Globe,
  Globe2,
  Landmark,
  LogOut,
  MessageSquareText,
  Moon,
  PiggyBank,
  Play,
  Repeat,
  RotateCcw,
  Settings as SettingsIcon,
  Sun,
  Tags,
  Users,
  Target,
  Upload,
  Wallet,
  Wand2,
} from "lucide-react";
import type { AppLockConfig } from "../appLockState";
import type { Session } from "../client";
import { money, reportingCurrency, type Ledger } from "../domain";
import { translateText as uiText, useLocale } from "../i18n";
import type { SmsAccountLink } from "../mobile/smsLinks";
import type { ChapterId, OnboardingState } from "../onboarding/onboardingState";
import { TOUR_CHAPTERS } from "../onboarding/tours";
import { UserAvatar } from "../UserAvatar";
import { resolveProfileDisplay, type UserProfile } from "../userProfile";
import { useThemeMode } from "./useThemeMode";

export function MobileMore({
  ledger,
  session,
  userProfile,
  demo,
  online,
  hidden,
  lockConfig,
  queueSummary,
  unparsedSmsCount = 0,
  estimatedCount = 0,
  smsLinks,
  onboardingState,
  onContinueWalkthrough,
  onRestartWalkthrough,
  onStartChapter,
  onNavigate,
  onOpenSmsReview,
  onOpenUnparsedSms,
  onOpenConfirmAmounts,
  onOpenRules,
  onOpenImport,
  onOpenSettings,
  onSignOut,
}: {
  ledger: Ledger;
  session: Session | null;
  userProfile?: UserProfile | null;
  demo: boolean;
  online: boolean;
  hidden: boolean;
  lockConfig: AppLockConfig | null;
  queueSummary: CapturedAlertQueueSummary;
  unparsedSmsCount?: number;
  estimatedCount?: number;
  smsLinks: SmsAccountLink[];
  onboardingState?: OnboardingState;
  onContinueWalkthrough?: () => void;
  onRestartWalkthrough?: () => void;
  onStartChapter?: (chapterId: ChapterId) => void;
  onNavigate: (page: string) => void;
  onOpenSmsReview: () => void;
  onOpenUnparsedSms?: () => void;
  onOpenConfirmAmounts?: (txId?: string) => void;
  onOpenRules: () => void;
  onOpenImport: () => void;
  onOpenSettings: () => void;
  onSignOut: () => void;
}) {
  const { locale, toggleLocale, t } = useLocale();
  const { theme, toggleTheme } = useThemeMode();
  const [chapterPickerOpen, setChapterPickerOpen] = useState(false);
  const repCurr = reportingCurrency(ledger);

  const email = demo ? uiText("Demo workspace") : session?.user.email ?? BRAND.name;
  const profileDisplay = resolveProfileDisplay({
    profile: userProfile,
    sessionUser: session?.user,
    demo,
    demoLabel: uiText("Demo Account"),
    demoSubtitle: email,
    personalLabel: email,
  });

  const activeSmsLinks = smsLinks.filter((l) => l.enabled).length;
  const budgetsCount = (ledger.budgets ?? []).length;
  const recurringCount = (ledger.recurring ?? []).filter(
    (r) => r.status === "active",
  ).length;
  const goalsSaved = (ledger.goals ?? []).reduce(
    (s, g) => s + g.current_amount,
    0,
  );
  const showContinue =
    onboardingState &&
    (onboardingState.status === "paused" ||
      onboardingState.status === "in_progress");

  return (
    <div className="m-page">
      <div className="m-page-head">
        <Badge
          tone={!demo && !online ? "danger" : demo ? "info" : "success"}
          size="sm"
          className="m-mini-tag"
        >
          {demo ? uiText("Demo") : online ? uiText("Synced") : uiText("Offline")}
        </Badge>
      </div>

      {/* Profile Header Card */}
      <button
        type="button"
        className="m-card m-profile-card-btn"
        onClick={() => onNavigate("Profile")}
      >
        <UserAvatar
          avatarUrl={profileDisplay.avatarUrl}
          initials={profileDisplay.initials}
          accent={profileDisplay.accent}
          size={44}
          alt={profileDisplay.displayName}
          className="m-avatar"
        />
        <div style={{ flex: 1, minWidth: 0, textAlign: "start" }}>
          <div style={{ fontSize: 15, fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {profileDisplay.displayName}
          </div>
          <div style={{ fontSize: 11.5, color: "var(--m-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {profileDisplay.subtitle}
          </div>
        </div>
        <span className="m-pref-right" style={{ flexShrink: 0 }}>
          <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--m-accent)" }}>
            {uiText("Edit")}
          </span>
          <ChevronRight size={15} className="rtl-flip" />
        </span>
      </button>

      {/* Help & Guided Walkthrough near the top of More */}
      <div className="m-list-card" style={{ marginTop: 12 }}>
        <button
          type="button"
          className="m-pref-row"
          data-tour="apk-more-help"
          onClick={() => onNavigate("Help")}
        >
          <span className="m-pref-left">
            <CircleHelp size={16} style={{ color: "var(--m-accent)" }} />
            <span>{t("nav.Help")}</span>
          </span>
          <span className="m-pref-right">
            <ChevronRight size={15} className="rtl-flip" />
          </span>
        </button>

        {showContinue && onContinueWalkthrough && (
          <button
            type="button"
            className="m-pref-row"
            onClick={onContinueWalkthrough}
          >
            <span className="m-pref-left">
              <Play size={16} style={{ color: "var(--m-accent)" }} />
              <span>{t("tour.continueWalkthrough")}</span>
            </span>
            <ChevronRight size={15} className="rtl-flip" />
          </button>
        )}

        {onRestartWalkthrough && (
          <button
            type="button"
            className="m-pref-row"
            onClick={onRestartWalkthrough}
          >
            <span className="m-pref-left">
              <RotateCcw size={16} />
              <span>{t("tour.restart")}</span>
            </span>
            <ChevronRight size={15} className="rtl-flip" />
          </button>
        )}

        {onStartChapter && (
          <>
            <button
              type="button"
              className="m-pref-row"
              aria-expanded={chapterPickerOpen}
              onClick={() => setChapterPickerOpen((v) => !v)}
            >
              <span className="m-pref-left">
                <Compass size={16} />
                <span>{t("tour.pickChapter")}</span>
              </span>
              <ChevronRight size={15} className="rtl-flip" />
            </button>
            {chapterPickerOpen && (
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 6,
                  padding: "8px 12px 12px",
                  borderTop: "1px solid var(--m-border)",
                }}
              >
                {TOUR_CHAPTERS.map((ch) => (
                  <Button
                    key={ch.id}
                    variant="secondary"
                    size="sm"
                    className="m-pill-btn is-soft"
                    onClick={() => {
                      setChapterPickerOpen(false);
                      onStartChapter(ch.id);
                    }}
                  >
                    {t(ch.titleKey)}
                  </Button>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <h2 className="m-section-title">{uiText("Workspace")}</h2>
      <div className="m-list-card">
        <button
          type="button"
          className="m-pref-row"
          onClick={() => onNavigate("Plan")}
        >
          <span className="m-pref-left">
            <ClipboardList size={16} style={{ color: "var(--m-accent)" }} />
            <span>{uiText("Plan")}</span>
          </span>
          <ChevronRight size={15} className="rtl-flip" />
        </button>

        <button
          type="button"
          className="m-pref-row"
          data-tour="apk-more-sms"
          onClick={onOpenSmsReview}
        >
          <span className="m-pref-left">
            <MessageSquareText size={16} style={{ color: "var(--m-accent)" }} />
            <span>{uiText("SMS Inbox & Auto-Capture")}</span>
          </span>
          <span className="m-pref-right">
            {queueSummary.totalNeedsReview > 0 ? (
              <span
                className="m-mini-tag"
                style={{ background: "var(--m-warn-soft)", color: "var(--m-warn)" }}
              >
                {capturedAlertQueueLabel(queueSummary.totalNeedsReview, uiText)}
              </span>
            ) : (
              <span>
                {activeSmsLinks > 0 ? `${activeSmsLinks} ${uiText("linked")}` : uiText("Set up")}
              </span>
            )}
            <ChevronRight size={15} className="rtl-flip" />
          </span>
        </button>

        {onOpenUnparsedSms && (
          <button
            type="button"
            className="m-pref-row"
            onClick={onOpenUnparsedSms}
          >
            <span className="m-pref-left">
              <AlertCircle size={16} />
              <span>{uiText("Unparsed SMS")}</span>
            </span>
            <span className="m-pref-right">
              {unparsedSmsCount > 0 ? (
                <span
                  className="m-mini-tag"
                  style={{ background: "var(--m-warn-soft)", color: "var(--m-warn)" }}
                >
                  {unparsedSmsCount}
                </span>
              ) : (
                <span>0</span>
              )}
              <ChevronRight size={15} className="rtl-flip" />
            </span>
          </button>
        )}

        {onOpenConfirmAmounts && (
          <button
            type="button"
            className="m-pref-row"
            onClick={() => onOpenConfirmAmounts()}
          >
            <span className="m-pref-left">
              <Globe2 size={16} />
              <span>{uiText("Confirm Foreign Amounts")}</span>
            </span>
            <span className="m-pref-right">
              {estimatedCount > 0 ? (
                <span
                  className="m-mini-tag"
                  style={{ background: "var(--m-trf-soft)", color: "var(--m-trf)" }}
                >
                  {estimatedCount} {uiText("pending")}
                </span>
              ) : (
                <span>{uiText("All set")}</span>
              )}
              <ChevronRight size={15} className="rtl-flip" />
            </span>
          </button>
        )}

        <button
          type="button"
          className="m-pref-row"
          onClick={() => onNavigate("FX review")}
        >
          <span className="m-pref-left">
            <Globe2 size={16} />
            <span>{uiText("FX review")}</span>
          </span>
          <span className="m-pref-right">
            <ChevronRight size={15} className="rtl-flip" />
          </span>
        </button>

        <button
          type="button"
          className="m-pref-row"
          onClick={() => onNavigate("Accounts")}
        >
          <span className="m-pref-left">
            <Wallet size={16} />
            <span>{uiText("Accounts & Cards")}</span>
          </span>
          <span className="m-pref-right m-num">
            <span>{ledger.accounts.length}</span>
            <ChevronRight size={15} className="rtl-flip" />
          </span>
        </button>

        <button
          type="button"
          className="m-pref-row"
          data-tour="apk-more-budgets"
          onClick={() => onNavigate("Budgets")}
        >
          <span className="m-pref-left">
            <PiggyBank size={16} />
            <span>{uiText("Budgets")}</span>
          </span>
          <span className="m-pref-right m-num">
            <span>{budgetsCount}</span>
            <ChevronRight size={15} className="rtl-flip" />
          </span>
        </button>

        <button type="button" className="m-pref-row" onClick={() => onNavigate("Reports")}>
          <span className="m-pref-left"><BarChart3 size={16} />{uiText("Reports")}</span>
          <ChevronRight size={15} className="rtl-flip" />
        </button>

        <button
          type="button"
          className="m-pref-row"
          data-tour="apk-more-recurring"
          onClick={() => onNavigate("Recurring")}
        >
          <span className="m-pref-left">
            <Repeat size={16} />
            <span>{uiText("Recurring & Bills")}</span>
          </span>
          <span className="m-pref-right m-num">
            <span>{recurringCount}</span>
            <ChevronRight size={15} className="rtl-flip" />
          </span>
        </button>

        <button
          type="button"
          className="m-pref-row"
          onClick={() => onNavigate("Goals")}
        >
          <span className="m-pref-left">
            <Target size={16} />
            <span>{uiText("Savings Goals")}</span>
          </span>
          <span className="m-pref-right m-num">
            <span>
              {goalsSaved > 0 ? (hidden ? "••••" : money(goalsSaved, repCurr)) : "—"}
            </span>
            <ChevronRight size={15} className="rtl-flip" />
          </span>
        </button>

        <button
          type="button"
          className="m-pref-row"
          onClick={() => onNavigate("Net Worth")}
        >
          <span className="m-pref-left">
            <Landmark size={16} />
            <span>{uiText("Net Worth & Assets")}</span>
          </span>
          <span className="m-pref-right">
            <ChevronRight size={15} className="rtl-flip" />
          </span>
        </button>

        <button
          type="button"
          className="m-pref-row"
          onClick={() => onNavigate("Categories")}
        >
          <span className="m-pref-left">
            <Tags size={16} />
            <span>{uiText("Categories")}</span>
          </span>
          <span className="m-pref-right m-num">
            <span>{ledger.categories.length}</span>
            <ChevronRight size={15} className="rtl-flip" />
          </span>
        </button>

        <button
          type="button"
          className="m-pref-row"
          onClick={() => onNavigate("Household")}
        >
          <span className="m-pref-left">
            <Users size={16} />
            <span>{uiText("Household")}</span>
          </span>
          <span className="m-pref-right">
            <ChevronRight size={15} className="rtl-flip" />
          </span>
        </button>

        <button type="button" className="m-pref-row" onClick={onOpenRules}>
          <span className="m-pref-left">
            <Wand2 size={16} />
            <span>{uiText("Auto-Categorisation Rules")}</span>
          </span>
          <span className="m-pref-right">
            <ChevronRight size={15} className="rtl-flip" />
          </span>
        </button>
      </div>

      <h2 className="m-section-title">{uiText("Settings")}</h2>
      <div className="m-list-card">
        <button type="button" className="m-pref-row" onClick={toggleTheme}>
          <span className="m-pref-left">
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            <span>{uiText("OLED Dark Appearance")}</span>
          </span>
          <span className={`m-switch ${theme === "dark" ? "is-on" : ""}`}>
            <span className="m-switch-knob" />
          </span>
        </button>

        <button type="button" className="m-pref-row" onClick={toggleLocale}>
          <span className="m-pref-left">
            <Globe size={16} />
            <span>{uiText("Language")}</span>
          </span>
          <span style={{ color: "var(--m-accent)", fontWeight: 800, fontSize: 12.5 }}>
            {locale === "ar" ? "العربية" : "English"}
          </span>
        </button>

        <button type="button" className="m-pref-row" onClick={onOpenSettings}>
          <span className="m-pref-left">
            <Fingerprint size={16} />
            <span>{uiText("App Lock & Security")}</span>
          </span>
          <span className="m-pref-right">
            <span>{lockConfig ? uiText("On") : uiText("Off")}</span>
            <ChevronRight size={15} className="rtl-flip" />
          </span>
        </button>

        <button
          type="button"
          className="m-pref-row"
          data-tour="apk-more-import"
          onClick={onOpenImport}
        >
          <span className="m-pref-left">
            <Upload size={16} />
            <span>{uiText("Import CSV Statement")}</span>
          </span>
          <span className="m-pref-right">
            <ChevronRight size={15} className="rtl-flip" />
          </span>
        </button>

        <button type="button" className="m-pref-row" onClick={onOpenSettings}>
          <span className="m-pref-left">
            <SettingsIcon size={16} />
            <span>{uiText("Settings & Backup")}</span>
          </span>
          <span className="m-pref-right">
            <ChevronRight size={15} className="rtl-flip" />
          </span>
        </button>

        <button
          type="button"
          className="m-pref-row is-danger"
          onClick={onSignOut}
        >
          <span className="m-pref-left">
            <LogOut size={16} />
            <span>{uiText("Sign Out")}</span>
          </span>
        </button>
      </div>
    </div>
  );
}
