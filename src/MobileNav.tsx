import { Badge, IconButton } from "@silsilalabs/ui";
import { useLayoutEffect, useRef, useState } from "react";
import {
  BarChart3,
  CircleHelp,
  House,
  Inbox,
  Landmark,
  LogOut,
  Menu,
  MessageSquareText,
  PiggyBank,
  ReceiptText,
  Repeat,
  Settings as SettingsIcon,
  Tags,
  Target,
  User,
  Users,
  Wallet,
  Wand2,
  X,
} from "lucide-react";
import { backend, type Session } from "./client";
import { emptyLedger, type Ledger } from "./domain";
import { useLocale, translateText } from "./i18n";
import { webPageLabelKey } from "./AppHeader";

const PRIMARY_TABS = [
  { name: "Overview", icon: House },
  { name: "Transactions", icon: ReceiptText },
  { name: "Accounts", icon: Wallet },
  { name: "Reports", icon: BarChart3 },
] as const;

const MORE_PAGES = [
  { name: "Inbox", icon: Inbox },
  { name: "Recurring", icon: Repeat },
  { name: "Goals", icon: Target },
  { name: "Net Worth", icon: Landmark },
  { name: "Budgets", icon: PiggyBank },
  { name: "Categories", icon: Tags },
  { name: "Household", icon: Users },
] as const;

const MORE_PAGE_SET = new Set<string>(MORE_PAGES.map((p) => p.name));

export function MobileNav({
  page,
  demo,
  session,
  reviewCount,
  linkedSmsCount,
  onNavigate,
  onOpenSettings,
  onOpenRules,
  onOpenSmsAutoCapture,
  onSignOutDemo,
}: {
  page: string;
  demo: boolean;
  session: Session | null;
  reviewCount: number;
  linkedSmsCount: number;
  onNavigate: (page: string) => void;
  onOpenSettings: () => void;
  onOpenRules: () => void;
  onOpenSmsAutoCapture: () => void;
  onSignOutDemo: (empty: Ledger) => void;
}) {
  const { t } = useLocale();
  const [moreOpen, setMoreOpen] = useState(false);

  const moreDialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = moreDialog.current;
    if (!moreOpen || !dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [moreOpen]);

  const isMoreActive = MORE_PAGE_SET.has(page);

  function go(next: string) {
    setMoreOpen(false);
    onNavigate(next);
  }

  return (
    <>
      <nav className="mobile-bottom-nav" aria-label={t("workspace.label")}>
        {PRIMARY_TABS.map(({ name, icon: Icon }) => {
          const active = page === name;
          return (
            <button
              key={name}
              type="button"
              className={`mobile-nav-btn ${active ? "is-active" : ""}`}
              aria-current={active ? "page" : undefined}
              onClick={() => go(name)}
            >
              <span className="mobile-nav-icon-wrap">
                <Icon size={20} />
              </span>
              <span>{t(webPageLabelKey(name))}</span>
            </button>
          );
        })}
        <button
          type="button"
          className={`mobile-nav-btn ${isMoreActive || moreOpen ? "is-active" : ""}`}
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen((v) => !v)}
        >
          <span className="mobile-nav-icon-wrap">
            <Menu size={20} />
            {reviewCount > 0 && (
              <span className="mobile-nav-dot" aria-hidden />
            )}
          </span>
          <span>{translateText("More")}</span>
        </button>
      </nav>

      {moreOpen && (
        <dialog
          ref={moreDialog}
          className="mobile-sheet-backdrop"
          aria-label={translateText("More workspace sections")}
          onCancel={() => setMoreOpen(false)}
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="mobile-sheet"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mobile-sheet-handle" aria-hidden />
            <div className="mobile-sheet-head">
              <div>
                <span className="eyebrow">{t("workspace.label")}</span>
                <h3>
                  {demo
                    ? t("workspace.demo")
                    : session?.user.email?.split("@")[0] || t("brand.name")}
                </h3>
              </div>
              <IconButton
                icon={X}
                label={t("common.close")}
                variant="text"
                size="sm"
                onClick={() => setMoreOpen(false)}
              />
            </div>

            <div className="mobile-sheet-grid">
              {MORE_PAGES.map(({ name, icon: Icon }) => (
                <button
                  key={name}
                  type="button"
                  className={`mobile-sheet-tile ${page === name ? "is-active" : ""}`}
                  onClick={() => go(name)}
                >
                  <Icon size={19} />
                  <span>{t(webPageLabelKey(name))}</span>
                  {name === "Inbox" && reviewCount > 0 && (
                    <Badge tone="primary" variant="solid" size="sm" className="mobile-sheet-pill">
                      {reviewCount}
                    </Badge>
                  )}
                </button>
              ))}
            </div>

            <div className="mobile-sheet-list">
              <button
                type="button"
                className="mobile-sheet-row"
                onClick={() => go("Profile")}
              >
                <User size={18} />
                <span>{t("nav.Profile")}</span>
              </button>

              <button
                type="button"
                className="mobile-sheet-row"
                onClick={() => {
                  setMoreOpen(false);
                  onOpenSmsAutoCapture();
                }}
              >
                <MessageSquareText size={18} />
                <span>SMS Auto-Capture</span>
                <small className="muted">
                  {linkedSmsCount > 0 ? `${linkedSmsCount} linked` : "Set up"}
                </small>
              </button>

              <button
                type="button"
                className="mobile-sheet-row"
                onClick={() => {
                  setMoreOpen(false);
                  onOpenRules();
                }}
              >
                <Wand2 size={18} />
                <span>{t("common.manageRules")}</span>
              </button>

              <button
                type="button"
                className="mobile-sheet-row"
                onClick={() => go("Help")}
              >
                <CircleHelp size={18} />
                <span>{t("nav.Help")}</span>
              </button>

              <button
                type="button"
                className="mobile-sheet-row"
                onClick={() => {
                  setMoreOpen(false);
                  onOpenSettings();
                }}
              >
                <SettingsIcon size={18} />
                <span>{t("common.settings")}</span>
              </button>

              <button
                type="button"
                className="mobile-sheet-row is-danger"
                onClick={() => {
                  setMoreOpen(false);
                  if (demo) {
                    onSignOutDemo(emptyLedger);
                  } else {
                    backend?.signOut();
                  }
                }}
              >
                <LogOut size={18} />
                <span>{t("common.signOut")}</span>
              </button>
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
