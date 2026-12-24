import { Alert, Button, Icon as UiIcon, IconButton, Spinner } from "@silsilalabs/ui";
import { mainCurrency } from "./currency";
import { ArrowRight, Eye, EyeOff, Plus, Settings as SettingsIcon } from "lucide-react";
import type { Session } from "./client";
import { LedgerScopeSwitch } from "./LedgerScopeSwitch";
import { today } from "./domain";
import { useLocale, type TranslationKey } from "./i18n";
import { LanguageToggle } from "./LanguageToggle";
import { PeriodPicker } from "./PeriodPicker";
import { periodDates, type PeriodSpan } from "./period";
import type { LedgerScope, ScopeHousehold } from "./scope";
import { ThemeToggle } from "./ThemeToggle";
import { UserAvatar } from "./UserAvatar";
import { resolveProfileDisplay, type UserProfile } from "./userProfile";

/** Pages whose own controls are the work, so the header offers no add button. */
const PAGES_WITHOUT_PRIMARY_ACTION = new Set(["Profile", "Help", "Inbox", "FX review", "Settings"]);

export function webPageLabelKey(page: string): TranslationKey {
  if (page === "Overview") return "web.home";
  if (page === "Transactions") return "web.activity";
  if (page === "Reports") return "web.insights";
  return `nav.${page}` as TranslationKey;
}

export function AppTopbar({
  page,
  demo,
  session,
  userProfile,
  currency = mainCurrency(),
  hidden = false,
  onToggleHidden,
  onOpenProfile,
  onOpenSettings,
}: {
  page: string;
  demo: boolean;
  session: Session | null;
  userProfile?: UserProfile | null;
  currency?: string;
  /** Whether amounts are hidden across the app. */
  hidden?: boolean;
  onToggleHidden?: () => void;
  onOpenProfile?: () => void;
  onOpenSettings: () => void;
}) {
  const { t } = useLocale();
  const display = resolveProfileDisplay({
    profile: userProfile,
    sessionUser: session?.user,
    demo,
    demoLabel: t("workspace.demo"),
  });
  return (
    <header className="topbar">
      <span>
        {t("topbar.breadcrumb")} <span className="slash">/</span>{" "}
        <b>{t(webPageLabelKey(page))}</b>
      </span>
      <div className="topbar-right">
        {onToggleHidden && (
          <IconButton
            icon={hidden ? EyeOff : Eye}
            label={hidden ? t("overview.showBalances") : t("overview.hideBalances")}
            title={hidden ? t("overview.showBalances") : t("overview.hideBalances")}
            variant="ghost"
            size="sm"
            className="topbar-amounts-toggle"
            aria-pressed={hidden}
            onClick={onToggleHidden}
          />
        )}
        <LanguageToggle />
        <ThemeToggle />
        <span className="currency-pill">
          {currency} <span>{t("topbar.country")}</span>
        </span>
        <IconButton
          icon={SettingsIcon}
          label={t("common.settings")}
          variant="text"
          size="sm"
          title={t("common.settings")}
          onClick={onOpenSettings}
        />
        <button
          type="button"
          className="small-avatar-btn"
          aria-label={onOpenProfile ? t("nav.Profile") : t("common.settings")}
          title={display.displayName}
          onClick={onOpenProfile ?? onOpenSettings}
        >
          <UserAvatar
            avatarUrl={display.avatarUrl}
            initials={display.initials}
            accent={display.accent}
            size={32}
            alt={display.displayName}
            className="small-avatar"
          />
        </button>
      </div>
    </header>
  );
}

export function AppPageHeader({
  page,
  demo,
  loading,
  busy,
  error,
  month,
  rangeFrom,
  span,
  activeMonths,
  scopes = [],
  scope = "all",
  onScopeChange,
  onExitDemo,
  onPrimaryAction,
  showPrimaryAction = true,
  onRetry,
  onPeriodChange,
}: {
  page: string;
  demo: boolean;
  loading: boolean;
  busy: boolean;
  error: string;
  month: string;
  rangeFrom: string;
  span: PeriodSpan;
  activeMonths: Set<string>;
  /** Households you belong to; the scope switch shows only when there is one. */
  scopes?: ScopeHousehold[];
  scope?: LedgerScope;
  onScopeChange?: (next: LedgerScope) => void;
  onExitDemo: () => void;
  onPrimaryAction: () => void;
  showPrimaryAction?: boolean;
  onRetry: () => void;
  onPeriodChange: (next: {
    span: PeriodSpan;
    month: string;
    from?: string;
  }) => void;
}) {
  const { t } = useLocale();
  const title = t(webPageLabelKey(page));
  const subtitle = t(
    page === "Overview" ? "web.homeDescription"
      : page === "Transactions" ? "web.activityDescription"
      : page === "Reports" ? "web.insightsDescription"
      : `header.subtitle.${page}` as TranslationKey,
  );
  const primaryActionLabel =
    page === "Accounts"
      ? t("action.addAccount")
      : page === "Categories"
        ? t("action.addCategory")
        : page === "Recurring"
          ? t("action.addRecurring")
          : page === "Budgets"
            ? t("action.addBudget")
            : page === "Goals"
              ? t("action.addGoal")
              : page === "Net Worth"
                ? t("action.addItem")
                : t("action.addTransaction");
  return (
    <>
      {demo && (
        <div className="demo-banner">
          <span>{t("demo.banner")}</span>
          <Button
            variant="text"
            size="sm"
            onClick={onExitDemo}
          >
            {t("demo.signInToSave")}{" "}
            <UiIcon icon={ArrowRight} size="sm" flipInRtl />
          </Button>
        </div>
      )}
      <div className="page-heading" id="workspace-heading">
        <div>
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
        {showPrimaryAction && !PAGES_WITHOUT_PRIMARY_ACTION.has(page) && !page.startsWith("Household") && (
          <Button
            variant="primary"
            leadingIcon={Plus}
            data-tour={page === "Accounts" ? "accounts-add" : undefined}
            disabled={loading || busy}
            onClick={onPrimaryAction}
          >
            {primaryActionLabel}
          </Button>
        )}
      </div>
      {error && (
        <Alert
          tone="danger"
          className="error"
          action={
            <Button variant="text" size="sm" onClick={onRetry}>
              {t("common.retry")}
            </Button>
          }
        >
          {error}
        </Alert>
      )}
      {loading && (
        <div className="loading-inline" role="status">
          <Spinner size="sm" /> {t("common.refreshingWorkspace")}
        </div>
      )}
      <LedgerScopeSwitch page={page} households={scopes} scope={scope} onChange={onScopeChange} />
      {(page === "Overview" ||
        page === "Transactions" ||
        page === "Reports") && (
        <div className="period-row">
          <PeriodPicker
            label={t("common.dateRange")}
            month={month}
            from={rangeFrom}
            span={span}
            spans={["month", "custom", "ytd", "12", "all"]}
            currentMonth={today().slice(0, 7)}
            activeMonths={activeMonths}
            onChange={onPeriodChange}
          />
          <span className="muted">{periodDates(span, month, rangeFrom)}</span>
        </div>
      )}
    </>
  );
}
