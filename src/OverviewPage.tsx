import { Button, IconButton } from "@silsilalabs/ui";
import { Panel, PanelBody, PanelHeading } from "./ui/Card";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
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
  type Category,
  type Kind,
  type Ledger,
  type SavingsGoal,
  type Transaction,
} from "./domain";
import { ACCOUNT_TYPES } from "./accountTypes";
import type { EditorModalState } from "./EditorModal";
import type { RecurringTab } from "./RecurringView";
import { lazyComponent } from "./lazyComponent";
const DashboardGoals = lazyComponent(() => import("./GoalsView").then((m) => m.DashboardGoals));
const DashboardNetWorth = lazyComponent(() => import("./NetWorthView").then((m) => m.DashboardNetWorth));
const DashboardRecurring = lazyComponent(() => import("./RecurringView").then((m) => m.DashboardRecurring));
import { Empty, TransactionList } from "./TransactionList";
import { compareTxNewestFirst } from "./ordering";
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
import { homeNetWorthSeries, netWorthGap, netWorthGapText } from "./homeNetWorth";
import { computeNetWorthSummary } from "./netWorth";
import { translateText as uiText, useLocale } from "./i18n";
import { WorkspacePlaceholder, type WorkspacePending } from "./WorkspacePlaceholder";
import { workspaceSectionPage, type WorkspaceSection } from "./workspaceData";

import { buildReviewNext, type ReviewNextItem } from "./reviewNext";

function ReviewNextCard({ ledger, scopeKey, unparsedCount, foreignCount, fxRevision, onNavigate }: {
  ledger: Ledger;
  scopeKey: string;
  unparsedCount: number;
  foreignCount: number;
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
    () => buildReviewNext(ledger, todayIso, { unparsedCount, foreignCount, dismissedIds: dismissed, text: uiText }),
    [ledger, todayIso, unparsedCount, foreignCount, dismissed, locale, fxRevision],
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

const HOME_HIDDEN_BY_DEFAULT = ["recurring", "netWorthSnapshot"];
const SPENDING_LEGEND_LIMIT = 6;

export interface SpendingItem {
  id: string;
  name: string;
  description: string;
  color: string;
  total: number;
}

export function OverviewPage({
  ledger,
  displayCategories,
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
  concealed,
  spending,
  monthly,
  month,
  busy,
  estimatedCount = 0,
  unparsedSmsCount = 0,
  topBanner,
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
  /** Your categories plus household ones, so expenses filed under a household category show its name. */
  displayCategories?: readonly Category[];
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
  concealed: (v: number, currency?: string) => string;
  spending: SpendingItem[];
  monthly: Transaction[];
  month: string;
  busy: boolean;
  estimatedCount?: number;
  unparsedSmsCount?: number;
  topBanner?: ReactNode;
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
        // Same order as the running balances: newest first, then by position within the day.
        .sort(compareTxNewestFirst)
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

  // The full net worth (tracked assets, debts, off-budget accounts) differs from
  // the budget-only figure above; say how and by what instead of showing both bare.
  // Net worth items load on demand, so until they have, only say what this figure covers.
  const netWorthPending = sectionPending?.("netWorth") ?? null;
  const worthGap = useMemo(() => {
    if (hidden || netWorthPending || !latest || latest.unavailable) return null;
    const full = computeNetWorthSummary(ledger.accounts, ledger.transactions, ledger.net_worth_items ?? [], uaeToday(), {
      reportingCurrency: repCurr,
      inclusions: ledger.net_worth_account_inclusions ?? [],
    });
    return netWorthGap(
      latest.amount,
      full.netWorth,
      (ledger.net_worth_items ?? []).length,
      Math.max(0, ledger.accounts.length - stats.accounts.length),
    );
  }, [hidden, netWorthPending, latest, ledger, stats.accounts.length, repCurr, fxRevision]);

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
            {t("overview.totalNetBalance")} ({repCurr})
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
  // The budget net worth card at the top already shows the net balance.
  const statList = homeLayout.list("stats", statItems.map((item) => item.id), ["net"]);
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
              {worthGap ? (
                <p className="web-net-worth-gap">
                  {netWorthGapText(worthGap, uiText)}{" "}
                  <Button variant="text" size="sm" trailingIcon={ArrowRight} onClick={() => onNavigate("Net Worth")}>
                    <bdi>{concealed(worthGap.fullAmount, repCurr)}</bdi>
                  </Button>
                </p>
              ) : netWorthPending && latest ? (
                <p className="web-net-worth-gap">
                  {uiText("Only budget accounts count here.")}{" "}
                  <Button variant="text" size="sm" trailingIcon={ArrowRight} onClick={() => onNavigate("Net Worth")}>
                    {uiText("See full net worth")}
                  </Button>
                </p>
              ) : null}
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
        <ReviewNextCard key={homeScopeKey} ledger={ledger} scopeKey={homeScopeKey} unparsedCount={unparsedSmsCount} foreignCount={estimatedCount} fxRevision={fxRevision}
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
            <FitRow className="account-grid" minItem={150} cap={HOME_ACCOUNT_LIMIT}>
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
            displayCategories={displayCategories}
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
              <Button variant="text" onClick={() => onNavigate("Reports")}>
                <h2>{t("overview.whereItWent")}</h2>
                <ArrowRight size={16} className="rtl-flip" />
              </Button>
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
                {spending.slice(0, SPENDING_LEGEND_LIMIT).map((c) => (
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
              {spending.length > SPENDING_LEGEND_LIMIT && (
                <div className="panel-footer">
                  <Button variant="text" size="sm" trailingIcon={ArrowRight} onClick={() => onNavigate("Reports")}>
                    {uiText("{count} more categories in Insights").replace("{count}", String(spending.length - SPENDING_LEGEND_LIMIT))}
                  </Button>
                </div>
              )}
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
  // A short Home by default: Review next already lists bills due this week, and
  // the net worth card links to the full figure. Both can be shown again from Customize.
  const sectionList = homeLayout.list("sections", sectionItems.map((item) => item.id), HOME_HIDDEN_BY_DEFAULT);

  return (
    <>
      {topBanner}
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
