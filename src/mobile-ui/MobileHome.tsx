import { Alert, Button, IconButton } from "@silsilalabs/ui";
import { capturedAlertQueueDetail, capturedAlertQueueLabel, type CapturedAlertQueueSummary } from "../triageInbox";
import { compareTxNewestFirst } from "../ordering";
import { sortByBudget } from "../offBudget";
import { useMemo, useState, type ReactNode } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  LayoutGrid,
  MessageSquareText,
  Plus,
  Pencil,
  WifiOff,
} from "lucide-react";
import { budgetReport } from "../budgets";
import {
  accountCurrency,
  balance,
  money,
  reportingCurrency,
  shiftMonth,
  today,
  type Category,
  type Ledger,
  type Transaction,
} from "../domain";
import { translateText as uiText, useLocale } from "../i18n";
import { HomeNetWorthChart } from "../HomeNetWorthChart";
import { homeNetWorthSeries, netWorthGap, netWorthGapText } from "../homeNetWorth";
import { computeNetWorthSummary } from "../netWorth";
import { HomeAccountPicker, useHomeAccountPicks } from "../HomeAccountPicker";
import {
  arrangeHomeItems,
  HomeEditBar,
  useHomeEditing,
  useHomeLayout,
  type HomeItem,
} from "../HomeLayout";
import type { SpendingItem } from "../OverviewPage";
import { buildDailyCumulativeSeries } from "./mobileAnalytics";
import { formatMonthShort, MobileTxCard } from "./MobileTxRow";

export function MobileHome({
  ledger,
  displayCategories,
  statsLedger,
  demo,
  online,
  month,
  homeScopeKey,
  fxRevision,
  summary,
  monthly,
  spending,
  hidden,
  queueSummary,
  pendingAlertPreview,
  error,
  topBanner,
  onToggleHidden,
  onChangeMonth,
  onOpenActivity,
  onOpenActivityKind,
  onOpenInsights,
  onOpenAccounts,
  onOpenNetWorth,
  householdScope = false,
  onAddAccount,
  onOpenSmsReview,
  onSelectTransaction,
  onExitDemo,
  onRetry,
}: {
  ledger: Ledger;
  /** Your categories plus household ones, so expenses filed under a household category show its name. */
  displayCategories?: readonly Category[];
  /** Ledger without off-budget accounts, for budgets and charts. */
  statsLedger?: Ledger;
  demo: boolean;
  online: boolean;
  month: string;
  homeScopeKey: string;
  fxRevision: number;
  summary: { income: number; expense: number };
  monthly: Transaction[];
  spending: SpendingItem[];
  hidden: boolean;
  queueSummary: CapturedAlertQueueSummary;
  pendingAlertPreview: string;
  error: string;
  topBanner?: ReactNode;
  onToggleHidden: () => void;
  onChangeMonth: (nextMonth: string) => void;
  onOpenActivity: () => void;
  /** Opens Activity for this month, showing only income or only expenses. */
  onOpenActivityKind: (kind: "income" | "expense") => void;
  onOpenInsights: () => void;
  onOpenAccounts: () => void;
  onOpenNetWorth?: () => void;
  /** A household workspace: its Net Worth page leaves out personal tracked items, so this does too. */
  householdScope?: boolean;
  onAddAccount?: () => void;
  onOpenSmsReview: () => void;
  onSelectTransaction: (tx: Transaction) => void;
  onExitDemo: () => void;
  onRetry: () => void;
}) {
  const [heroTab, setHeroTab] = useState<"spend" | "balance">("balance");
  const { t } = useLocale();
  const [editingAccountsFor, setEditingAccountsFor] = useState<string | null>(null);
  const editingAccounts = editingAccountsFor === homeScopeKey;
  const accountPicks = useHomeAccountPicks(sortByBudget(ledger.accounts), homeScopeKey);
  const repCurr = reportingCurrency(ledger);
  const homeEdit = useHomeEditing(homeScopeKey);
  const editing = homeEdit.editing;
  const homeLayout = useHomeLayout("mobile", homeScopeKey);
  const accountsById = useMemo(
    () => new Map(ledger.accounts.map((a) => [a.id, a])),
    [ledger.accounts],
  );
  const categoriesById = useMemo(
    () => new Map((displayCategories ?? ledger.categories).map((c) => [c.id, c])),
    [displayCategories, ledger.categories],
  );

  const stats = statsLedger ?? ledger;
  const budgets = useMemo(
    () => budgetReport(stats, month, month),
    [stats, month],
  );
  const series = useMemo(
    () =>
      buildDailyCumulativeSeries(
        stats.transactions,
        month,
        budgets.totalBudget,
      ),
    [stats.transactions, month, budgets.totalBudget],
  );
  const balanceSeries = useMemo(
    () => hidden ? [] : homeNetWorthSeries(stats, month, month, repCurr),
    [hidden, stats, month, repCurr, fxRevision],
  );
  const latestBalance = balanceSeries.at(-1);
  // Say why this differs from the Net Worth page, which adds tracked assets and off-budget accounts.
  const worthGap = useMemo(() => {
    if (hidden || !latestBalance || latestBalance.unavailable || !ledger.net_worth_items) return null;
    const items = householdScope ? [] : ledger.net_worth_items;
    const full = computeNetWorthSummary(ledger.accounts, ledger.transactions, items, today(), {
      reportingCurrency: repCurr,
      inclusions: ledger.net_worth_account_inclusions ?? [],
    });
    return netWorthGap(latestBalance.amount, full.netWorth, items.length,
      Math.max(0, ledger.accounts.length - stats.accounts.length));
  }, [hidden, latestBalance, ledger, householdScope, stats.accounts.length, repCurr]);

  const netDelta = summary.income - summary.expense;
  const savingsRatePct =
    summary.income > 0
      ? Math.max(-99, Math.min(100, Math.round((netDelta / summary.income) * 100)))
      : 0;

  const recentTx = useMemo(
    () => [...monthly].sort(compareTxNewestFirst).slice(0, 5),
    [monthly],
  );

  const totalSpending = spending.reduce((s, item) => s + item.total, 0);
  const fmt = (minorVal: number, curr = repCurr) =>
    hidden ? "••••••" : money(minorVal, curr);

  const W = 320;
  const H = 84;
  const maxSpendY = Math.max(series.totalSpent, series.budgetTarget, 10000) * 1.12;
  const spendCoords = series.points.map((pt) => {
    const x =
      series.daysInMonth > 1
        ? ((pt.day - 1) / (series.daysInMonth - 1)) * W
        : 0;
    const y = H - (pt.amount / maxSpendY) * (H - 12) - 4;
    return { x, y };
  });
  const spendLinePath = spendCoords
    .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");
  const lastSpendPt = spendCoords[spendCoords.length - 1] ?? { x: 0, y: H - 4 };
  const spendAreaPath =
    spendCoords.length > 0
      ? `${spendLinePath} L ${lastSpendPt.x.toFixed(1)} ${H} L ${spendCoords[0].x.toFixed(1)} ${H} Z`
      : "";
  const budgetEndY =
    series.budgetTarget > 0
      ? H - (series.budgetTarget / maxSpendY) * (H - 12) - 4
      : null;

  const isOverPace = series.budgetTarget > 0 && series.deltaVsPace < 0;

  const sectionItems: HomeItem[] = [
    {
      id: "overview",
      label: t("home.overviewCard"),
      node: (
        <section
          className="m-card m-arc-hero"
          data-tour="apk-home-hero"
          aria-label={uiText("Spending and balance overview")}
        >
          <div className="m-arc-hero-head" style={{ alignItems: "center" }}>
            <div className="m-arc-hero-eyebrow" style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {heroTab === "spend"
                ? `${uiText("Spent in")} ${formatMonthShort(month).split(" ")[0]} (${repCurr})`
                : t("home.budgetNetWorth")}
            </div>

            <div className="m-seg-pill" role="tablist" style={{ flexShrink: 0 }}>
              <button
                type="button"
                role="tab"
                aria-selected={heroTab === "spend"}
                className={heroTab === "spend" ? "is-active" : ""}
                onClick={() => setHeroTab("spend")}
              >
                {uiText("Spend")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={heroTab === "balance"}
                className={heroTab === "balance" ? "is-active" : ""}
                onClick={() => setHeroTab("balance")}
              >
                {uiText("Balance")}
              </button>
            </div>
          </div>

          <div key={heroTab} className="m-view-stage" style={{ marginTop: 2 }}>
            <div className="m-arc-hero-amt m-num">
              {heroTab === "spend" ? fmt(summary.expense) : hidden
                ? fmt(0)
                : latestBalance ? `${latestBalance.estimated && !latestBalance.unavailable ? "≈ " : ""}${fmt(latestBalance.amount)}` : "—"}
            </div>
            <div
              className={`m-arc-hero-delta m-num ${
                heroTab === "spend" && isOverPace ? "is-over" : ""
              }`}
            >
              {heroTab === "spend" ? (
                series.budgetTarget > 0 ? (
                  isOverPace ? (
                    `${fmt(Math.abs(series.deltaVsPace))} ${uiText("over budget pace")}`
                  ) : (
                    `${fmt(series.deltaVsPace)} ${uiText("under budget pace")}`
                  )
                ) : (
                  `${ledger.accounts.length} ${ledger.accounts.length === 1 ? uiText("account") : uiText("accounts")}`
                )
              ) : (
                latestBalance?.unavailable ? t("home.partialFx") : formatMonthShort(month)
              )}
            </div>
          </div>

          {heroTab === "balance" && worthGap && onOpenNetWorth && (
            <button type="button" className="m-worth-gap" onClick={onOpenNetWorth}>
              {netWorthGapText(worthGap, uiText)}{" "}
              <b className="m-num"><bdi>{fmt(worthGap.fullAmount)}</bdi></b>
            </button>
          )}
          {!hidden && (heroTab === "balance" ? (
            latestBalance ? <HomeNetWorthChart key={`${homeScopeKey}|${month}`} points={balanceSeries} formatAmount={fmt} />
              : <p>{t("home.noWorthHistory")}</p>
          ) : (
            <div key={`${heroTab}-${month}`} className="m-arc-graph-wrap m-chart-reveal">
              <svg
                viewBox={`0 0 ${W} ${H + 14}`}
                style={{ width: "100%", height: 92, display: "block", overflow: "visible" }}
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="mHeroGradSpend" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--m-accent)" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="var(--m-accent)" stopOpacity="0" />
                  </linearGradient>
                </defs>

                <line x1="0" y1="18" x2={W} y2="18" stroke="var(--m-grid-line)" strokeWidth="1" />
                <line x1="0" y1="50" x2={W} y2="50" stroke="var(--m-grid-line)" strokeWidth="1" />
                <line x1="0" y1={H} x2={W} y2={H} stroke="var(--m-grid-line)" strokeWidth="1" />

                {budgetEndY !== null && (
                  <>
                    <line
                      x1="0"
                      y1={H - 4}
                      x2={W}
                      y2={budgetEndY}
                      stroke="var(--m-muted)"
                      strokeWidth="1.2"
                      strokeDasharray="4 4"
                      opacity="0.55"
                    />
                    <text
                      x={W}
                      y={Math.max(10, budgetEndY - 4)}
                      textAnchor="end"
                      fill="var(--m-muted)"
                      fontSize="9.5"
                      fontWeight="600"
                    >
                      {uiText("Budget")} {hidden ? "••" : money(series.budgetTarget, repCurr)}
                    </text>
                  </>
                )}
                {spendAreaPath && (
                  <path d={spendAreaPath} fill="url(#mHeroGradSpend)" />
                )}
                {spendLinePath && (
                  <path
                    d={spendLinePath}
                    fill="none"
                    stroke={isOverPace ? "var(--m-exp)" : "var(--m-accent)"}
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                <circle
                  cx={lastSpendPt.x}
                  cy={lastSpendPt.y}
                  r="4.2"
                  fill={isOverPace ? "var(--m-exp)" : "var(--m-accent)"}
                  stroke="var(--m-surface)"
                  strokeWidth="2"
                />
                <text x="0" y={H + 12} fill="var(--m-muted)" fontSize="9.5">
                  1
                </text>
                <text x={W / 2} y={H + 12} textAnchor="middle" fill="var(--m-muted)" fontSize="9.5">
                  15
                </text>
                <text x={W} y={H + 12} textAnchor="end" fill="var(--m-muted)" fontSize="9.5">
                  {series.daysInMonth}
                </text>
              </svg>
            </div>
          ))}

          <div className="m-cashflow-strip">
            <button type="button" className="m-cf-open" title={t("home.openIncome")}
              onClick={() => onOpenActivityKind("income")}>
              <div className="m-cf-label">{uiText("Income")}</div>
              <div className="m-cf-val m-num" style={{ color: "var(--m-accent)" }}>
                {hidden ? "••••" : `+${money(summary.income, repCurr)}`}
              </div>
            </button>
            <button type="button" className="m-cf-open" title={t("home.openExpenses")}
              onClick={() => onOpenActivityKind("expense")}>
              <div className="m-cf-label">{uiText("Spent")}</div>
              <div className="m-cf-val m-num" style={{ color: "var(--m-exp)" }}>
                {hidden ? "••••" : `−${money(summary.expense, repCurr)}`}
              </div>
            </button>
            <div style={{ textAlign: "end" }}>
              <div className="m-cf-label">{uiText("Saved")}</div>
              <div className="m-cf-val m-num">
                {summary.income > 0 ? `${savingsRatePct}%` : "—"}
              </div>
            </div>
          </div>
        </section>
      ),
    },
    {
      id: "accounts",
      label: t("overview.yourAccounts"),
      node: (
        <section className="home-accounts" aria-label={uiText("Accounts")}>
            <div className="m-section-head">
              <span className="m-section-title">{uiText("Accounts")}</span>
              <div className="home-account-actions">
                <Button variant="text" size="sm" type="button" onClick={onOpenAccounts}>{uiText("Manage")}</Button>
                {onAddAccount && <Button
                  variant="secondary"
                  size="sm"
                  type="button"
                  aria-label={t("home.addAccount")}
                  onClick={onAddAccount}
                >
                  <Plus size={14} aria-hidden /> {t("home.add")}
                </Button>}
                <Button
                  variant="secondary"
                  size="sm"
                  type="button"
                  aria-label={t("home.editAccounts")}
                  aria-expanded={editingAccounts}
                  disabled={!ledger.accounts.length}
                  onClick={() => setEditingAccountsFor(editingAccounts ? null : homeScopeKey)}
                >
                  <Pencil size={14} aria-hidden /> {t("home.edit")}
                </Button>
              </div>
            </div>
            {editingAccounts && <HomeAccountPicker key={homeScopeKey} accounts={sortByBudget(ledger.accounts)}
              initial={accountPicks.ids} onCancel={() => setEditingAccountsFor(null)}
              onSave={(ids) => { accountPicks.save(ids); setEditingAccountsFor(null); }} />}
            {!accountPicks.picked.length && <p>{t("home.noPinnedAccounts")}</p>}
            <div className="m-hscroll">
              {accountPicks.picked.map((acc) => {
                const bal = balance(acc, ledger.transactions);
                const accCurr = accountCurrency(acc);
                return (
                  <button
                    key={acc.id}
                    type="button"
                    className="m-card m-mini-acc-card"
                    onClick={onOpenAccounts}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: 999,
                          background: acc.color || "var(--m-accent)",
                          flexShrink: 0,
                        }}
                      />
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: "var(--m-text-2)",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {acc.name}
                      </span>
                    </div>
                    <div className="m-num" style={{ fontSize: 14, fontWeight: 800 }}>
                      {fmt(bal, accCurr)}
                    </div>
                  </button>
                );
              })}
            </div>
        </section>
      ),
    },
    {
      id: "bankMessages",
      label: t("home.bankMessages"),
      node: (
        <button type="button" className="m-sms-strip" onClick={onOpenSmsReview}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
              <div className="m-sms-strip-icon" aria-hidden>
                <MessageSquareText size={16} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12.5, fontWeight: 800, color: "var(--m-text)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {queueSummary.totalNeedsReview > 0 ? capturedAlertQueueLabel(queueSummary.totalNeedsReview, uiText) : uiText("Bank messages")}
                </div>
                {(queueSummary.totalNeedsReview > 0 || pendingAlertPreview) && (
                  <div style={{ fontSize: 11, color: "var(--m-text-2)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {queueSummary.totalNeedsReview > 0 ? capturedAlertQueueDetail(queueSummary, uiText) : pendingAlertPreview}
                  </div>
                )}
              </div>
            </div>
            <span style={{ fontSize: 12, fontWeight: 800, color: "var(--m-warn)", flexShrink: 0 }}>
              {uiText("Review")} →
            </span>
          </button>
      ),
    },
    {
      id: "recent",
      label: t("overview.recentActivity"),
      node: (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="m-section-head">
            <span className="m-section-title">{uiText("Recent Activity")}</span>
            <Button variant="text" size="sm" type="button" onClick={onOpenActivity}>
              {uiText("See all")}
            </Button>
          </div>

          {recentTx.length === 0 ? (
            <div className="m-empty">
              <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--m-text)" }}>
                {uiText("No activity this month yet")}
              </div>
              <div style={{ fontSize: 12 }}>
                {uiText("Tap the + button to log an expense or income.")}
              </div>
            </div>
          ) : (
            <div className="m-list-card">
              {recentTx.map((tx) => (
                <MobileTxCard
                  key={tx.id}
                  tx={tx}
                  category={
                    tx.category_id ? categoriesById.get(tx.category_id) : undefined
                  }
                  account={accountsById.get(tx.account_id)}
                  toAccount={
                    tx.to_account_id
                      ? accountsById.get(tx.to_account_id)
                      : undefined
                  }
                  hidden={hidden}
                  onSelect={onSelectTransaction}
                />
              ))}
            </div>
          )}
        </div>
      ),
    },
    {
      id: "categories",
      label: t("home.topCategories"),
      node: totalSpending > 0 ? (
        <button
          type="button"
          className="m-card"
          style={{ width: "100%", textAlign: "start", padding: 14, display: "flex", flexDirection: "column", gap: 10 }}
          onClick={onOpenInsights}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: 12.5, fontWeight: 800 }}>
              {uiText("Top Categories")}
            </span>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--m-accent)" }}>
              {uiText("All graphs")} →
            </span>
          </div>
          <div className="m-seg-bar">
            {spending.slice(0, 5).map((item) => (
              <div
                key={item.id}
                style={{
                  width: `${Math.max(4, (item.total / totalSpending) * 100)}%`,
                  background: item.color || "var(--m-accent)",
                }}
              />
            ))}
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
              gap: 8,
              fontSize: 11,
            }}
          >
            {spending.slice(0, 3).map((item) => (
              <div key={item.id} style={{ display: "flex", alignItems: "center", gap: 5, minWidth: 0 }}>
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: 999,
                    background: item.color || "var(--m-accent)",
                    flexShrink: 0,
                  }}
                />
                <span style={{ color: "var(--m-text-2)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {item.name}
                </span>
              </div>
            ))}
          </div>
        </button>
      ) : null,
    },
  ];
  const sectionList = homeLayout.list("sections", sectionItems.map((item) => item.id));

  return (
    <div className="m-page">
      <div className="m-period-tools">
        <div
          className="m-month-pill"
          data-tour="apk-period-picker"
          role="group"
          aria-label={uiText("Month")}
        >
          <button
            type="button"
            aria-label={uiText("Previous month")}
            onClick={() => onChangeMonth(shiftMonth(month, -1))}
          >
            <ChevronLeft size={14} className="rtl-flip" />
          </button>
          <span className="m-num">{formatMonthShort(month)}</span>
          <button
            type="button"
            aria-label={uiText("Next month")}
            onClick={() => onChangeMonth(shiftMonth(month, 1))}
          >
            <ChevronRight size={14} className="rtl-flip" />
          </button>
        </div>

          <IconButton
            icon={hidden ? EyeOff : Eye}
            label={hidden ? uiText("Show balances") : uiText("Hide balances")}
            variant="ghost"
            size="sm"
            onClick={onToggleHidden}
          />
          {!editing && (
            <IconButton
              icon={LayoutGrid}
              label={t("home.customize")}
              variant="ghost"
              size="sm"
              onClick={homeEdit.start}
            />
          )}
        {demo && (
          <Button variant="secondary" size="sm" onClick={onExitDemo}>
            {uiText("Demo · Sign in")}
          </Button>
        )}
      </div>

      {topBanner}

      {!online && !demo && (
        <Alert tone="warning" icon={WifiOff}>
          {uiText("Offline — viewing cached ledger")}
        </Alert>
      )}

      {error && (
        <Alert
          tone="danger"
          action={
            <Button variant="text" size="sm" onClick={onRetry}>
              {uiText("Retry")}
            </Button>
          }
        >
          {error}
        </Alert>
      )}

      <HomeEditBar
        editing={editing}
        customized={homeLayout.customized}
        onStart={homeEdit.start}
        onDone={homeEdit.stop}
        onReset={homeLayout.reset}
        compact
      />

      {arrangeHomeItems({
        items: sectionItems,
        list: sectionList,
        editing,
        group: "m-home-sections",
        wrap: false,
        onChange: (next) => homeLayout.saveList("sections", next),
        t,
      })}




    </div>
  );
}
