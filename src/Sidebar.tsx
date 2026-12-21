import { Badge, IconButton } from "@silsilalabs/ui";
import { capturedAlertQueueLabel, summarizeCapturedAlertQueue } from "./triageInbox";
import type { CapturedAlert } from "./domain";
import {
  BarChart3,
  CircleHelp,
  Globe2,
  Inbox,
  Landmark,
  LayoutDashboard,
  LogOut,
  PiggyBank,
  ReceiptText,
  Repeat,
  Settings as SettingsIcon,
  Tags,
  Target,
  Wallet,
  HandCoins,
} from "lucide-react";
import { backend, type Session } from "./client";
import { emptyLedger, type Ledger } from "./domain";
import { translateText as uiText, useLocale } from "./i18n";
import { webPageLabelKey } from "./AppHeader";
import { isHouseholdPage } from "./householdPages";
import { UserAvatar } from "./UserAvatar";
import { resolveProfileDisplay, type UserProfile } from "./userProfile";

const NAV_GROUPS = [
  { label: "workspace.label", items: [
    { name: "Overview", icon: LayoutDashboard, tourId: "nav-overview" },
    { name: "Transactions", icon: ReceiptText, tourId: "nav-transactions" },
    { name: "Accounts", icon: Wallet, tourId: "nav-accounts" },
    { name: "Reports", icon: BarChart3, tourId: "nav-reports" },
    { name: "Inbox", icon: Inbox, tourId: "nav-inbox" },
    { name: "FX review", icon: Globe2, tourId: "nav-fx-review" },
  ] },
  { label: "web.planning", items: [
    { name: "Budgets", icon: PiggyBank, tourId: "nav-budgets" },
    { name: "Recurring", icon: Repeat, tourId: "nav-recurring" },
    { name: "Goals", icon: Target, tourId: "nav-goals" },
    { name: "Net Worth", icon: Landmark, tourId: "nav-net-worth" },
    { name: "Categories", icon: Tags, tourId: "nav-categories" },
  ] },
  { label: "web.household", items: [
    { name: "Household", icon: HandCoins, tourId: "nav-household" },
  ] },
] as const;

export function Sidebar({
  page,
  demo,
  session,
  userProfile,
  capturedAlerts,
  unparsedSmsCount = 0,
  onNavigate,
  onOpenSettings,
  onSignOutDemo,
}: {
  page: string;
  demo: boolean;
  session: Session | null;
  userProfile?: UserProfile | null;
  capturedAlerts?: readonly CapturedAlert[];
  unparsedSmsCount?: number;
  onNavigate: (page: string) => void;
  onOpenSettings: () => void;
  onSignOutDemo: (empty: Ledger) => void;
}) {
  const { t } = useLocale();
  const inboxCount = summarizeCapturedAlertQueue(capturedAlerts, unparsedSmsCount).totalNeedsReview;
  const display = resolveProfileDisplay({
    profile: userProfile,
    sessionUser: session?.user,
    demo,
    demoLabel: t("workspace.demo"),
    demoSubtitle: t("workspace.demoSubtitle"),
    personalLabel: t("workspace.personal"),
  });
  return (
    <aside className="sidebar">
      <a
        className="brand"
        href="#"
        onClick={(e) => {
          e.preventDefault();
          onNavigate("Overview");
        }}
      >
        <span className="brand-icon">
          <img src="/icons/icon.svg" alt="" width={23} height={23} />
        </span>
        {t("brand.name")}
      </a>
      <nav aria-label={t("web.navigation")}>
        {NAV_GROUPS.map(({ label, items }) => (
          <div className="web-sidebar-group" key={label}>
            {/* A one-entry group names itself: "Household" over "Household" reads twice. */}
            {items.length > 1 && <div className="workspace-label">{t(label)}</div>}
            {items.map(({ name, icon: Icon, tourId }) => {
              // Household's tabs each have a page name, and all of them light up the one entry.
              const active = page === name || (name === "Household" && isHouseholdPage(page));
              return (
              <button
                type="button"
                className={`nav-item ${active ? "active" : ""}`}
                aria-current={active ? "page" : undefined}
                aria-label={name === "Inbox" ? `${t("nav.Inbox")}: ${capturedAlertQueueLabel(inboxCount, uiText)}` : undefined}
                data-tour={tourId}
                key={name}
                onClick={() => onNavigate(name)}
              >
                <Icon size={18} aria-hidden />
                {t(webPageLabelKey(name))}
                {name === "Inbox" && inboxCount > 0 && (
                  <Badge tone="primary" size="sm" className="web-nav-badge">
                    {inboxCount}
                  </Badge>
                )}
              </button>
              );
            })}
          </div>
        ))}
      </nav>
      <div className={`profile ${page === "Profile" ? "is-active" : ""}`}>
        <button
          type="button"
          className="profile-trigger"
          aria-label={t("nav.Profile")}
          title={t("nav.Profile")}
          onClick={() => onNavigate("Profile")}
        >
          <UserAvatar
            avatarUrl={display.avatarUrl}
            initials={display.initials}
            accent={display.accent}
            size={36}
            alt={display.displayName}
            className="avatar"
          />
          <div className="profile-meta">
            <b>{display.displayName}</b>
            <small>{display.subtitle}</small>
          </div>
        </button>
        <IconButton
          icon={SettingsIcon}
          label={t("common.settings")}
          variant="text"
          size="sm"
          className="icon-button"
          data-tour="nav-settings"
          title={t("common.settings")}
          onClick={onOpenSettings}
        />
        <IconButton
          icon={LogOut}
          label={t("common.signOut")}
          variant="text"
          size="sm"
          className="icon-button"
          title={t("common.signOut")}
          onClick={async () => {
            if (demo) {
              onSignOutDemo(emptyLedger);
            } else {
              backend?.signOut();
            }
          }}
        />
      </div>
      <button
        type="button"
        className={`nav-item ${page === "Help" ? "active" : ""}`}
        aria-current={page === "Help" ? "page" : undefined}
        data-tour="nav-help"
        onClick={() => onNavigate("Help")}
      >
        <CircleHelp size={18} aria-hidden />
        {t("nav.Help")}
      </button>
    </aside>
  );
}
