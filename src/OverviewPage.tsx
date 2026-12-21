import { Alert, Button, IconButton } from "@silsilalabs/ui";
import { Panel, PanelBody, PanelHeading } from "./ui/Card";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Eye,
  EyeOff,
  Globe2,
  X,
  Plus,
  Pencil,
  Tags,
  Wallet,
} from "lucide-react";
import {
  accountCurrency,
  balance,
  reportingCurrency,
  uaeToday,
  type Account,
  type Kind,
  type Ledger,
  type SavingsGoal,
  type Transaction,
} from "./domain";
import { ACCOUNT_TYPES, type EditorModalState } from "./EditorModal";
import { DashboardGoals } from "./GoalsView";
import { DashboardNetWorth } from "./NetWorthView";
import { DashboardRecurring, type RecurringTab } from "./RecurringView";
import { Empty, TransactionList } from "./TransactionList";
import { HOME_ACCOUNT_LIMIT, HomeAccountPicker, useHomeAccountPicks } from "./HomeAccountPicker";
import {
  arrangeHomeItems,
  FitRow,
  HomeEditBar,
  useHomeEditing,
  useHomeLayout,
  type HomeItem,
} from "./HomeLayout";
import { HomeNetWorthChart } from "./HomeNetWorthChart";
import { homeNetWorthSeries } from "./homeNetWorth";
import { translateText as uiText, useLocale } from "./i18n";
import { WorkspacePlaceholder, type WorkspacePending } from "./WorkspacePlaceholder";
import { workspaceSectionPage, type WorkspaceSection } from "./workspaceData";

import { buildReviewNext, type ReviewNextItem } from "./reviewNext";

function ReviewNextCard({ ledger, scopeKey, unparsedCount, fxRevision, onNavigate }: {
  ledger: Ledger;
  scopeKey: string;
  unparsedCount: number;
  fxRevision: number;
  onNavigate: (target: ReviewNextItem["target"]) => void;
}) {
  const { locale } = useLocale();
  const todayIso = uaeToday();
  const storageKey = `qadr.reviewNext:${scopeKey}`;
  const [dismissed, setDismissed] = useState<string[]>(() => {
    try {
      const saved: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? "[]");
      return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string") : [];
    } catch { return []; }
  });
  const items = useMemo(
    () => buildReviewNext(ledger, todayIso, { unparsedCount, dismissedIds: dismissed, text: uiText }),
    [ledger, todayIso, unparsedCount, dismissed, locale, fxRevision],
  );
  if (!items.length) return null;
  return <Panel className="review-next" aria-labelledby="review-next-title">
    <PanelHeading><h2 id="review-next-title">{uiText("Review next")}</h2></PanelHeading>
    <PanelBody>
      {items.map((item) => <div className="review-next-row" key={item.id}>
        <div className="review-next-copy"><strong>{item.title}</strong><p className="muted">{item.detail}</p></div>
        <div className="review-next-actions">
          <Button variant="secondary" size="sm" onClick={() => onNavigate(item.target)}>{item.actionLabel}</Button>
          <IconButton
            icon={X}
            label={`${uiText("Dismiss for this session")}: ${item.title}`}
            variant="text"
            size="sm"
            className="icon-button"
            onClick={() => {
              const next = [...dismissed, item.id];
              setDismissed(next);
              try { sessionStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Memory-only if storage is unavailable. */ }
            }}
          />
        </div>
      </div>)}
    </PanelBody>
  </Panel>;
}

function DeferredDashboard({
  section,
  pending,
  request,
  children,
}: {
  section: WorkspaceSection;
  pending: WorkspacePending | null;
  request?: (section: WorkspaceSection) => void;
  children: ReactNode;
}) {
  const near = useRef<HTMLDivElement>(null);
  const [activated, setActivated] = useState(false);
  useEffect(() => {
    if (!near.current || !pending || activated) return;
    if (!("IntersectionObserver" in window)) {
      setActivated(true);
      return;
    }
    const observer = new IntersectionObserver(([item]) => {
      if (item.isIntersecting) {
        setActivated(true);
        observer.disconnect();
      }
    }, { rootMargin: "120px" });
    observer.observe(near.current);
    return () => observer.disconnect();
  }, [activated, Boolean(pending)]);
  useEffect(() => {
    if (activated && pending?.kind === "loading") request?.(section);
  }, [activated, pending?.kind, request, section]);
  if (!pending) return children;
  return (
    <div ref={near}>
      <WorkspacePlaceholder
        page={workspaceSectionPage[section]}
        state={pending}
        announceLoading={activated}
        onRetry={() => request?.(section)}
      />
    </div>
  );
}

export interface SpendingItem {
  id: string;
  name: string;
  description: string;
  color: string;
  total: number;
}

export function OverviewPage({
  ledger,
  net,
  statsLedger,
  firstMonth,
  homeScopeKey,
  sectionPending,
  onRequestSection,
  fxRevision,
  summary,
  rangeLabel,
  hidden,
  setHidden,
  concealed,
  spending,
  monthly,
  month,
  busy,
  estimatedCount = 0,
  unparsedSmsCount = 0,
  topBanner,
  onOpenConfirmAmounts,
  onNavigate,
  onOpenActivity,
  onAddAccount,
  onOpenModal,
  onOpenRecurring,
  onConfirmOccurrence,
  onAddGoal,
  onContributeGoal,
}: {
  ledger: Ledger;
  net: number;
  /** The ledger without off-budget accounts, for totals and charts. */
  statsLedger?: Ledger;
  firstMonth: string | null;
  homeScopeKey: string;
  sectionPending?: (part: WorkspaceSection) => WorkspacePending | null;
  onRequestSection?: (part: WorkspaceSection) => void;
  fxRevision: number;
  summary: { income: number; expense: number; estimatedCount?: number };
  rangeLabel: string;
  hidden: boolean;
  setHidden: (v: boolean) => void;
  concealed: (v: number, currency?: string) => string;
  spending: SpendingItem[];
  monthly: Transaction[];
  month: string;
  busy: boolean;
  estimatedCount?: number;
  unparsedSmsCount?: number;
  topBanner?: ReactNode;
  onOpenConfirmAmounts?: (txId?: string) => void;
  onNavigate: (
    page:
      | "Overview"
      | "Transactions"
      | "Accounts"
      | "Reports"
      | "Budgets"
      | "Inbox"
      | "Recurring"
      | "Goals"
      | "Net Worth",
  ) => void;
  /** Opens Activity for this period, filtered to a type or an account. */
  onOpenActivity: (filter: { kind?: Kind; accountId?: string }) => void;
  onAddAccount?: () => void;
  onOpenModal: (modal: EditorModalState) => void;
  onOpenRecurring: (
    tab?: RecurringTab,
    filter?: "all" | "active" | "overdue" | "paused",
  ) => void;
  onConfirmOccurrence: (
    schedule: NonNullable<Ledger["recurring"]>[number],
    occurrenceDate: string,
  ) => void;
  onAddGoal: () => void;
  onContributeGoal: (goal: SavingsGoal) => void;
}) {
  const donutGradient = useMemo(() => {
    if (summary.expense <= 0 || !spending.length) return "";
    let acc = 0;
    const stops = spending.map((c) => {
      const startPct = (acc / summary.expense) * 100;
      acc += c.total;
      const endPct = (acc / summary.expense) * 100;
      return `${c.color} ${startPct}% ${endPct}%`;
    });
    return `conic-gradient(${stops.join(",")})`;
  }, [spending, summary.expense]);

  const recentItems = useMemo(
    () =>
      monthly
        .slice()
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 5),
    [monthly],
  );

  const { t } = useLocale();
  const repCurr = reportingCurrency(ledger);
  const periodEstCount = summary.estimatedCount ?? 0;
  const [editingAccountsFor, setEditingAccountsFor] = useState<string | null>(null);
  const editingAccounts = editingAccountsFor === homeScopeKey;
  const accountPicks = useHomeAccountPicks(ledger.accounts, homeScopeKey);
  const stats = statsLedger ?? ledger;
  // A new rate revision can replace estimates without changing ledger data.
  const trend = useMemo(
    () => hidden ? [] : homeNetWorthSeries(stats, firstMonth, month, repCurr),
    [hidden, stats, firstMonth, month, repCurr, fxRevision],
  );
  const latest = trend.at(-1);

  const homeEdit = useHomeEditing(homeScopeKey);
  const editing = homeEdit.editing;
  const homeLayout = useHomeLayout("web", homeScopeKey);

  const statItems: HomeItem[] = [
    {
      id: "net",
      label: t("overview.totalNetBalance"),
      node: (
        <article className="stat net is-openable">
          <button type="button" className="stat-open" aria-label={t("home.openAll")}
            onClick={() => onOpenActivity({})} />
          <div className="stat-label">
            {t("overview.totalNetBalance")} ({repCurr}){" "}
            <IconButton
              icon={hidden ? EyeOff : Eye}
              variant="ghost"
              size="sm"
              label={
                hidden ? t("overview.showBalances") : t("overview.hideBalances")
              }
              onClick={() => setHidden(!hidden)}
            />
          </div>
          <h2>{concealed(net, repCurr)}</h2>
          <small>
            {t("overview.acrossAccounts", {
              count: (statsLedger ?? ledger).accounts.length,
            })}{" "}
            <span>{t("overview.includingCredit")}</span>
          </small>
        </article>
      ),
    },
    {
      id: "income",
      label: t("overview.income"),
      node: (
        <article className="stat is-openable">
          <button type="button" className="stat-open" aria-label={t("home.openIncome")}
            onClick={() => onOpenActivity({ kind: "income" })} />
          <div className="stat-label">
            {t("overview.income")}{" "}
            <span className="round-icon green">
              <ArrowDownLeft size={19} />
            </span>
          </div>
          <h2>{concealed(summary.income, repCurr)}</h2>
          <small>
            {t("overview.moneyComingIn")}{" "}
            <span className="green-text">{rangeLabel}</span>
          </small>
        </article>
      ),
    },
    {
      id: "expenses",
      label: t("overview.expenses"),
      node: (
        <article className="stat is-openable">
          <button type="button" className="stat-open" aria-label={t("home.openExpenses")}
            onClick={() => onOpenActivity({ kind: "expense" })} />
          <div className="stat-label">
            {t("overview.expenses")}{" "}
            <span className="round-icon terracotta">
              <ArrowUpRight size={19} />
            </span>
          </div>
          <h2>{concealed(summary.expense, repCurr)}</h2>
          <small>
            {t("overview.moneyGoingOut")} <span>{rangeLabel}</span>
            {periodEstCount > 0 && (
              <>
                {" · "}
                <span title="Includes estimated FX conversions">
                  ≈{" "}
                  {periodEstCount === 1
                    ? t("fx.includesEstimatedOne")
                    : t("fx.includesEstimated", { count: periodEstCount })}
                </span>
              </>
            )}
          </small>
        </article>
      ),
    },
  ];
  const statList = homeLayout.list("stats", statItems.map((item) => item.id));
  const statCards = arrangeHomeItems({
    items: statItems,
    list: statList,
    editing,
    group: "home-stats",
    axis: "grid",
    variant: "card",
    wrap: false,
    onChange: (next) => homeLayout.saveList("stats", next),
    t,
  });

  const accountCards = arrangeHomeItems({
    items: accountPicks.picked.map((a: Account) => {
      const accCurr = accountCurrency(a);
      return {
        id: a.id,
        label: a.name,
        node: (
          <button
            type="button"
            className="account-card"
            onClick={() => onOpenActivity({ accountId: a.id })}
          >
            <div className="account-top">
              <span
                className="account-symbol"
                style={{ background: a.color + "18", color: a.color }}
              >
                {a.emoji || <Wallet size={20} />}
              </span>
              <span className="account-kind">{ACCOUNT_TYPES[a.type]}</span>
            </div>
            <h3>{a.name}</h3>
            <div className="account-bottom">
              <strong>
                {concealed(balance(a, ledger.transactions), accCurr)}
              </strong>
              <span>{accCurr}</span>
            </div>
          </button>
        ),
      };
    }),
    list: { order: accountPicks.ids, hidden: [] },
    editing,
    group: "home-accounts",
    axis: "grid",
    variant: "card",
    wrap: false,
    canHide: false,
    onChange: (next) => accountPicks.save(next.order),
    t,
  });

  const sectionItems: HomeItem[] = [
    {
      id: "netWorth",
      label: t("home.budgetNetWorth"),
      node: (
        <div className="web-home-first" data-tour="overview-summary">
          <section className="web-net-worth-card" aria-labelledby="home-net-worth-title">
            <div>
              <h2 id="home-net-worth-title">{t("home.budgetNetWorth")}</h2>
              <strong className="web-net-worth-amount"><bdi>{hidden
                ? concealed(0, repCurr)
                : latest ? `${latest.estimated && !latest.unavailable ? "≈ " : ""}${concealed(latest.amount, repCurr)}` : "—"}</bdi></strong>
              <p>{rangeLabel}{latest?.unavailable ? ` · ${t("home.partialFx")}` : ""}</p>
            </div>
            {!hidden && (latest ? (
              <HomeNetWorthChart
                key={`${homeScopeKey}|${firstMonth}|${month}`}
                points={trend}
                formatAmount={(v) => concealed(v, repCurr)}
              />
            ) : <p>{t("home.noWorthHistory")}</p>)}
          </section>
        </div>
      ),
    },
    {
      id: "reviewNext",
      label: uiText("Review next"),
      node: (
        <ReviewNextCard key={homeScopeKey} ledger={ledger} scopeKey={homeScopeKey} unparsedCount={unparsedSmsCount} fxRevision={fxRevision}
          onNavigate={(target) => target === "Recurring" ? onOpenRecurring("upcoming") : onNavigate(target)} />
      ),
    },
    {
      id: "accounts",
      label: t("overview.yourAccounts"),
      liveWhileEditing: true,
      node: (
        <section className="section home-accounts" aria-labelledby="home-accounts-title">
          <div className="section-title">
            <h2 id="home-accounts-title">
              {t("overview.yourAccounts")}{" "}
              <span className="count">{ledger.accounts.length}</span>
            </h2>
            <div className="home-account-actions">
              <Button
                type="button"
                variant="text"
                size="sm"
                trailingIcon={ArrowRight}
                onClick={() => onNavigate("Accounts")}
              >
                {t("overview.viewAllAccounts")}
              </Button>
              {onAddAccount && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leadingIcon={Plus}
                  aria-label={t("home.addAccount")}
                  onClick={onAddAccount}
                >
                  {t("home.add")}
                </Button>
              )}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                leadingIcon={Pencil}
                aria-label={t("home.editAccounts")}
                aria-expanded={editingAccounts}
                disabled={!ledger.accounts.length}
                onClick={() => setEditingAccountsFor(editingAccounts ? null : homeScopeKey)}
              >
                {t("home.edit")}
              </Button>
            </div>
          </div>
          {editingAccounts && (
            <HomeAccountPicker key={homeScopeKey} accounts={ledger.accounts} initial={accountPicks.ids}
              onCancel={() => setEditingAccountsFor(null)} onSave={(ids) => {
                accountPicks.save(ids);
                setEditingAccountsFor(null);
              }} />
          )}
          {!accountPicks.picked.length && <p className="muted">{t("home.noPinnedAccounts")}</p>}
          {accountCards.length > 0 && (
            <FitRow className="account-grid" minItem={200} cap={HOME_ACCOUNT_LIMIT}>
              {accountCards}
            </FitRow>
          )}
        </section>
      ),
    },
    {
      id: "stats",
      label: t("home.summaryCards"),
      liveWhileEditing: true,
      node: statCards.length ? (
        <FitRow className="stats" minItem={220} cap={3} shortFirst>
          {statCards}
        </FitRow>
      ) : null,
    },
    {
      id: "recent",
      label: t("overview.recentActivity"),
      className: "is-half-wide",
      node: (
        <section className="panel recent">
          <div className="panel-heading">
            <div>
              <h2>{t("overview.recentActivity")}</h2>
              <p>{t("overview.recentSubtitle")}</p>
            </div>
            <Button
              type="button"
              variant="text"
              size="sm"
              trailingIcon={ArrowRight}
              onClick={() => onNavigate("Transactions")}
            >
              {t("overview.viewAll")}
            </Button>
          </div>
          <TransactionList
            items={recentItems}
            ledger={ledger}
            concealed={concealed}
            onEdit={(t) => onOpenModal({ kind: "transaction", item: t })}
          />
        </section>
      ),
    },
    {
      id: "spending",
      label: t("overview.whereItWent"),
      className: "is-half-narrow",
      node: (
        <section className="panel spending">
          <div className="panel-heading">
            <div>
              <button
                className="text-button"
                onClick={() => onNavigate("Reports")}
              >
                <h2>{t("overview.whereItWent")}</h2>
                <ArrowRight size={16} className="rtl-flip" />
              </button>
              <p>{t("overview.spendingByCategory")}</p>
            </div>
            <Tags size={18} className="muted" />
          </div>
          {summary.expense > 0 ? (
            <>
              <div className="donut" style={{ background: donutGradient }}>
                <div>
                  <small>{t("overview.totalSpent")}</small>
                  <b>{concealed(summary.expense)}</b>
                </div>
              </div>
              <div className="category-legend">
                {spending.map((c) => (
                  <div key={c.id}>
                    <span
                      className="color-dot"
                      style={{ background: c.color }}
                    />
                    <span>{c.name}</span>
                    <b>{concealed(c.total)}</b>
                    <small>
                      {Math.round((c.total / summary.expense) * 100)}%
                    </small>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <Empty
              title={t("overview.noSpendingTitle")}
              text={t("overview.noSpendingText")}
            />
          )}
        </section>
      ),
    },
    {
      id: "recurring",
      label: t("recurring.title"),
      node: (
        <DeferredDashboard section="recurring" pending={sectionPending?.("recurring") ?? null} request={onRequestSection}>
          <DashboardRecurring
            ledger={ledger}
            month={month}
            concealed={concealed}
            busy={busy}
            onOpenRecurring={onOpenRecurring}
            onConfirm={onConfirmOccurrence}
          />
        </DeferredDashboard>
      ),
    },
    {
      id: "goals",
      label: t("goals.title"),
      node: (
        <DeferredDashboard section="goals" pending={sectionPending?.("goals") ?? null} request={onRequestSection}>
          <DashboardGoals
            ledger={ledger}
            concealed={concealed}
            onOpenGoals={() => onNavigate("Goals")}
            onAddGoal={onAddGoal}
            onContributeGoal={onContributeGoal}
          />
        </DeferredDashboard>
      ),
    },
    {
      id: "netWorthSnapshot",
      label: t("nav.Net Worth"),
      node: (
        <DeferredDashboard section="netWorth" pending={sectionPending?.("netWorth") ?? null} request={onRequestSection}>
          <DashboardNetWorth
            ledger={statsLedger ?? ledger}
            accountLedger={ledger}
            concealed={concealed}
            onOpenNetWorth={() => onNavigate("Net Worth")}
          />
        </DeferredDashboard>
      ),
    },
  ];
  const sectionList = homeLayout.list("sections", sectionItems.map((item) => item.id));

  return (
    <>
      {topBanner}
      {estimatedCount > 0 && onOpenConfirmAmounts && (
        <Alert
          tone="info"
          icon={Globe2}
          style={{ marginBottom: "16px" }}
          action={
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => onOpenConfirmAmounts()}
            >
              {t("fx.confirmAmounts")} ({estimatedCount})
            </Button>
          }
        >
          {estimatedCount === 1
            ? "1 foreign-currency transaction is using an estimated exchange rate."
            : `${estimatedCount} foreign-currency transactions are using estimated exchange rates.`}
        </Alert>
      )}
      <HomeEditBar
        editing={editing}
        customized={homeLayout.customized}
        onStart={homeEdit.start}
        onDone={homeEdit.stop}
        onReset={homeLayout.reset}
      />
      <div className={`home-layout${editing ? " is-editing" : ""}`}>
        {arrangeHomeItems({
          items: sectionItems,
          list: sectionList,
          editing,
          group: "home-sections",
          onChange: (next) => homeLayout.saveList("sections", next),
          t,
        })}
      </div>
    </>
  );
}
