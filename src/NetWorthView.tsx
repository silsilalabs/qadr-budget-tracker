import { translateText as uiText } from "./i18n";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  History,
  Info,
  Landmark,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import { confirmDialog } from "./dialogStore";
import {
  mainCurrency,
  formatCurrencyInput,
  parseCurrencyMinor,
} from "./currency";
import { isOffBudget } from "./offBudget";
import {
  accountCurrency,
  errorMessage,
  reportingCurrency,
  today,
  type Account,
  type Ledger,
  type Transaction,
} from "./domain";
import {
  DEFAULT_STALE_VALUATION_DAYS,
  STALE_VALUATION_DAY_PRESETS,
  staleManualValuations,
  type StaleValuationDays,
  NET_WORTH_ASSET_CATEGORIES,
  NET_WORTH_CATEGORIES,
  NET_WORTH_LIABILITY_CATEGORIES,
  accountBalanceAsOf,
  accountLastActivityDate,
  buildNetWorthSeries,
  computeNetWorthBreakdown,
  computeNetWorthSummary,
  countsInNetWorth,
  findDuplicateLinkedAccount,
  validateNetWorthItem,
  validateNetWorthItemLink,
  validateNetWorthSnapshot,
  type NetWorthAccountInclusion,
  type NetWorthCategory,
  type NetWorthItem,
  type NetWorthKind,
  type NetWorthSnapshot,
} from "./netWorth";
import {
  computeLoanPayoffEstimate,
  type LoanPayoffPlan,
} from "./loanPayoff";
import { LoanAccountCard } from "./LoanPayoffSection";
import {
  METAL_NAMES,
  METAL_STANDARDS,
  METALS,
  defaultFineness,
  formatGrams,
  holdingGain,
  holdingValueIn,
  isMetal,
  parseGrams,
  purityLabel,
  type Metal,
  type MetalHolding,
  type MetalHoldingInput,
  type MetalPrices,
} from "./metalHoldings";
import { zewarPieceCount, type ZewarHolding } from "./zewarLink";
import {
  readZewarFolded,
  writeZewarFolded,
  zewarLineState,
  type ZewarLinkView,
} from "./zewarInvestments";
import { formatShortDate } from "./dates";
import { buildIntelligentForecast } from "./recurringForecast";
import { buildCashFlowCommitments } from "./cashFlowCommitments";
import {
  Button,
  ColorInput,
  IconButton,
  SegmentedControl,
  Chip,
  TextArea,
  TextField,
  Checkbox,
} from "@silsilalabs/ui";
import { SelectField } from "./ui/SelectField";

export type NetWorthItemDraft = Omit<NetWorthItem, "id">;

const NW_COLORS = [
  "#1d5b48",
  "#b08448",
  "#619a92",
  "#696198",
  "#3f7d8b",
  "#b3543b",
  "#c06c4c",
];

const VALUATION_REMINDER_KEY = "qadr.netWorth.staleValuationDays.v1";

function readValuationReminderDays(): StaleValuationDays {
  try {
    const saved = Number(localStorage.getItem(VALUATION_REMINDER_KEY));
    return (
      STALE_VALUATION_DAY_PRESETS.find((days) => days === saved) ??
      DEFAULT_STALE_VALUATION_DAYS
    );
  } catch {
    return DEFAULT_STALE_VALUATION_DAYS;
  }
}

function formatDateShort(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Dubai",
  });
}

function formatMonthShort(month: string): string {
  return new Date(`${month}-15T12:00:00Z`).toLocaleDateString("en-GB", {
    month: "short",
    year: "2-digit",
    timeZone: "Asia/Dubai",
  });
}

function NetWorthTrendChart({
  series,
  concealed,
}: {
  series: ReturnType<typeof buildNetWorthSeries>;
  concealed: (v: number) => string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const width = 760;
  const height = 210;
  const padLeft = 18;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 32;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const values = series.map((p) => p.netWorth);
  const minVal = Math.min(0, ...values);
  const maxVal = Math.max(100, ...values);
  const span = Math.max(1, maxVal - minVal);

  const coords = series.map((p, idx) => {
    const x =
      series.length === 1
        ? padLeft + plotW / 2
        : padLeft + (idx / (series.length - 1)) * plotW;
    const y = padTop + (1 - (p.netWorth - minVal) / span) * plotH;
    return { x, y, point: p };
  });

  const linePath = coords
    .map(
      (c, idx) => `${idx === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`,
    )
    .join(" ");
  const areaPath =
    coords.length > 0
      ? `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${(padTop + plotH).toFixed(1)} L${coords[0].x.toFixed(1)},${(padTop + plotH).toFixed(1)} Z`
      : "";

  const zeroY = padTop + (1 - (0 - minVal) / span) * plotH;
  const active =
    hoverIdx !== null && coords[hoverIdx]
      ? coords[hoverIdx]
      : coords[coords.length - 1];

  const labelStep = series.length > 14 ? 3 : series.length > 8 ? 2 : 1;

  return (
    <div className="nw-chart-panel">
      {active && (
        <div className="nw-chart-legend">
          <span className="nw-chart-legend-item">
            <span
              className="nw-legend-swatch"
              style={{ background: "var(--accent)" }}
            />
            <strong>{formatMonthShort(active.point.month)}:</strong>{" "}
            {concealed(active.point.netWorth)}
          </span>
          <span className="nw-chart-legend-item">
            {" "}
            {uiText("Assets:")} <b>{concealed(active.point.totalAssets)}</b>
          </span>
          <span className="nw-chart-legend-item">
            {" "}
            {uiText("Liabilities:")}{" "}
            <b>{concealed(active.point.totalLiabilities)}</b>
          </span>
        </div>
      )}
      <div className="nw-svg-wrap">
        <svg
          className="nw-svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={uiText("Net worth trend over time")}
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="nwAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.24" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.01" />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75].map((frac) => {
            const y = padTop + frac * plotH;
            return (
              <line
                key={frac}
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                className="nw-chart-grid-line"
              />
            );
          })}
          {minVal < 0 && maxVal > 0 && (
            <line
              x1={padLeft}
              x2={width - padRight}
              y1={zeroY}
              y2={zeroY}
              stroke="#b5524a"
              strokeDasharray="4 4"
              strokeOpacity="0.5"
            />
          )}
          {areaPath && <path d={areaPath} fill="url(#nwAreaGrad)" />}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}
          {coords.map((c, idx) => {
            const isSelected = active?.point.month === c.point.month;
            return (
              <g
                key={c.point.month}
                onMouseEnter={() => setHoverIdx(idx)}
                style={{ cursor: "pointer" }}
              >
                <circle
                  cx={c.x}
                  cy={c.y}
                  r={isSelected ? 5.5 : 3.5}
                  fill={isSelected ? "var(--accent)" : "var(--surface, #fff)"}
                  stroke="var(--accent)"
                  strokeWidth="2"
                />
                {(idx % labelStep === 0 || idx === coords.length - 1) && (
                  <text
                    x={c.x}
                    y={height - 8}
                    textAnchor="middle"
                    className="nw-chart-axis-text"
                  >
                    {formatMonthShort(c.point.month)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export function NetWorthPage({
  ledger,
  accountLedger,
  concealed,
  busy,
  onAddItem,
  onEditItem,
  onDeleteItem,
  onUpdateValuation,
  onToggleItemInclusion,
  onDeleteSnapshot,
  onNavigateAccounts,
  onToggleAccountInclusion,
  onEditLoanPlan,
  onDeleteLoanPlan,
  onNavigateCashFlow,
  metalHoldings = [],
  zewar = null,
  zewarLink = null,
  zewarToReview = 0,
  zewarUnpriced = 0,
  onReviewZewar,
}: {
  ledger: Ledger;
  accountLedger: Pick<Ledger, "accounts" | "transactions">;
  concealed: (v: number, currency?: string) => string;
  busy: boolean;
  onAddItem?: () => void;
  onEditItem: (item: NetWorthItem) => void;
  onDeleteItem: (item: NetWorthItem) => void;
  onUpdateValuation: (item: NetWorthItem) => void;
  /** Keeps an item tracked but out of Net Worth totals, or counts it again. */
  onToggleItemInclusion?: (item: NetWorthItem, include: boolean) => void;
  onDeleteSnapshot: (snapshot: NetWorthSnapshot) => void;
  onNavigateAccounts: () => void;
  onToggleAccountInclusion?: (account: Account, include: boolean) => void;
  onEditLoanPlan?: (account: Account, existing?: LoanPayoffPlan | null) => void;
  onDeleteLoanPlan?: (account: Account) => void;
  onNavigateCashFlow?: () => void;
  /** Items valued from a metal's weight. */
  metalHoldings?: readonly MetalHolding[];
  /** The item that shows a connected Zewar portfolio. It is valued from Zewar, not edited here. */
  zewar?: { itemId: string; holdings: readonly ZewarHolding[] } | null;
  /** What Zewar shares now, for the items made for its investments and property. Null when not connected. */
  zewarLink?: ZewarLinkView | null;
  /** New Zewar lines waiting to be looked at before they count. */
  zewarToReview?: number;
  /** Shared Zewar lines with no price yet, so not counted. */
  zewarUnpriced?: number;
  onReviewZewar?: () => void;
}) {
  const [months, setMonths] = useState<6 | 12 | 24>(12);
  const [kindFilter, setKindFilter] = useState<"all" | NetWorthKind>("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [staleDays, setStaleDays] = useState(readValuationReminderDays);
  const [zewarFolded, setZewarFolded] = useState(readZewarFolded);
  const foldZewar = (folded: boolean) => {
    setZewarFolded(folded);
    writeZewarFolded(folded);
  };

  const items = ledger.net_worth_items ?? [];
  const snapshots = ledger.net_worth_snapshots ?? [];
  const inclusions = ledger.net_worth_account_inclusions ?? [];
  const loanPlans = ledger.loan_payoff_plans ?? [];
  const todayIso = today();
  const holdingByItem = useMemo(
    () => new Map(metalHoldings.map((h) => [h.item_id, h])),
    [metalHoldings],
  );
  // Items valued by weight follow the live price, so they never need a valuation reminder.
  const staleItems = staleManualValuations(
    items.filter((i) => !holdingByItem.has(i.id) && i.id !== zewar?.itemId && !i.zewar_id),
    todayIso,
    staleDays,
  );
  const staleAgeById = new Map(
    staleItems.map((item) => [item.id, item.ageDays]),
  );
  const repCurr = reportingCurrency(ledger);

  const accountById = useMemo(
    () => new Map(accountLedger.accounts.map((a) => [a.id, a])),
    [accountLedger.accounts],
  );
  const loanPlanByAccountId = useMemo(
    () => new Map(loanPlans.map((p) => [p.account_id, p])),
    [loanPlans],
  );

  const breakdown = useMemo(
    () =>
      computeNetWorthBreakdown(
        accountLedger.accounts,
        accountLedger.transactions,
        items,
        todayIso,
        { reportingCurrency: repCurr, inclusions },
      ),
    [accountLedger.accounts, accountLedger.transactions, items, todayIso, repCurr, inclusions],
  );
  const summary = breakdown.summary;

  const includedTrackingSet = useMemo(
    () => new Set(breakdown.includedTrackingAccountIds),
    [breakdown.includedTrackingAccountIds],
  );
  const supersededSet = useMemo(
    () => new Set(breakdown.supersededAccountIds),
    [breakdown.supersededAccountIds],
  );

  const loanAccounts = useMemo(
    () => accountLedger.accounts.filter((account) => account.is_loan),
    [accountLedger.accounts],
  );
  const includedNonLoanAccounts = useMemo(
    () =>
      accountLedger.accounts.filter(
        (account) =>
          !account.is_loan &&
          !supersededSet.has(account.id) &&
          (!isOffBudget(account) || includedTrackingSet.has(account.id)),
      ),
    [accountLedger.accounts, supersededSet, includedTrackingSet],
  );
  const showLoanAccounts = kindFilter !== "asset" && loanAccounts.length > 0;

  const series = useMemo(
    () =>
      buildNetWorthSeries(
        accountLedger.accounts,
        accountLedger.transactions,
        items,
        snapshots,
        months,
        todayIso,
        { reportingCurrency: repCurr, inclusions },
      ),
    [
      accountLedger.accounts,
      accountLedger.transactions,
      items,
      snapshots,
      months,
      todayIso,
      repCurr,
      inclusions,
    ],
  );

  const loanEstimates = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeLoanPayoffEstimate>>();
    for (const acc of loanAccounts) {
      const bal = accountBalanceAsOf(acc, accountLedger.transactions, todayIso);
      map.set(
        acc.id,
        computeLoanPayoffEstimate({
          loanAccount: acc,
          currentBalanceFils: bal,
          plan: loanPlanByAccountId.get(acc.id) ?? null,
          accounts: accountLedger.accounts,
          schedules: ledger.recurring ?? [],
          asOfDate: todayIso,
        }),
      );
    }
    return map;
  }, [
    loanAccounts,
    accountLedger.accounts,
    accountLedger.transactions,
    loanPlanByAccountId,
    ledger.recurring,
    todayIso,
  ]);

  const cashFlowCommitments = useMemo(() => {
    if (!(ledger.recurring ?? []).length) return null;
    const forecastLedger: Ledger = {
      ...ledger,
      accounts: accountLedger.accounts,
      transactions: accountLedger.transactions,
    };
    const forecast = buildIntelligentForecast(forecastLedger, todayIso, {
      reportingCurrency: repCurr,
    });
    const summaryCommitments = buildCashFlowCommitments(
      forecastLedger,
      forecast,
      todayIso,
      { reportingCurrency: repCurr, loanPlans },
    );
    if (
      summaryCommitments.housingRent.schedules.length === 0 &&
      summaryCommitments.debtPayments.schedules.length === 0
    ) {
      return null;
    }
    return summaryCommitments;
  }, [ledger, accountLedger.accounts, accountLedger.transactions, todayIso, repCurr, loanPlans]);

  const filteredItems = useMemo(() => {
    const list =
      kindFilter === "all" ? items : items.filter((i) => i.kind === kindFilter);
    return list.slice().sort((a, b) => b.current_value - a.current_value);
  }, [items, kindFilter]);

  // Zewar's stocks and ETFs can show as one Investments line; each property stays its own row.
  // Totals and the chart don't change.
  const isZewarInvestment = (i: NetWorthItem) => Boolean(i.zewar_id) && i.category === "investment";
  const zewarLines = useMemo(() => filteredItems.filter(isZewarInvestment), [filteredItems]);
  const zewarFoldedNow = zewarFolded && zewarLines.length > 1;
  const shownItems = useMemo(
    () => (zewarFoldedNow ? filteredItems.filter((i) => !isZewarInvestment(i)) : filteredItems),
    [filteredItems, zewarFoldedNow],
  );
  const zewarLinesTotal = zewarLines.reduce((sum, i) => sum + (countsInNetWorth(i) ? i.current_value : 0), 0);

  const snapshotsByItem = useMemo(() => {
    const map = new Map<string, NetWorthSnapshot[]>();
    for (const s of snapshots) {
      const list = map.get(s.item_id) ?? [];
      list.push(s);
      map.set(s.item_id, list);
    }
    for (const list of map.values()) {
      list.sort(
        (a, b) =>
          b.date.localeCompare(a.date) || (b.revision ?? 0) - (a.revision ?? 0),
      );
    }
    return map;
  }, [snapshots]);

  const accountAssetCount = breakdown.assets.filter(
    (e) => e.bucket === "account_asset",
  ).length;
  const trackedAssetCount = breakdown.assets.filter(
    (e) => e.bucket === "tracked_asset",
  ).length;
  const excludedCount = breakdown.excludedAccounts.length;
  const leftOutItemCount = breakdown.excludedItems.length;

  return (
    <div className="nw-page">
      <section className="stats nw-stats">
        <article className="stat net">
          <div className="stat-label">
            {" "}
            {uiText("Net Worth")}{" "}
            <span className="round-icon green">
              <TrendingUp size={18} />
            </span>
          </div>
          <h2>{concealed(summary.netWorth)}</h2>
          <small>
            {" "}
            {uiText("Assets minus liabilities")}{" "}
            <span>
              {summary.includedAccountCount ?? includedNonLoanAccounts.length}{" "}
              {uiText("accounts ·")} {items.length} {uiText("tracked items")}
              {excludedCount + leftOutItemCount > 0
                ? ` · ${excludedCount + leftOutItemCount} ${uiText("excluded")}`
                : ""}
            </span>
          </small>
          <div className="stat-decoration" />
        </article>
        <article className="stat">
          <div className="stat-label">
            {" "}
            {uiText("Total Assets")}{" "}
            <span className="round-icon green">
              <ArrowDownLeft size={18} />
            </span>
          </div>
          <h2>{concealed(summary.totalAssets)}</h2>
          <small>
            {" "}
            {uiText("Account-backed")} {concealed(summary.cashAssets)}{" "}
            {uiText("· Separately valued")} {concealed(summary.trackedAssets)}
          </small>
        </article>
        <article className="stat">
          <div className="stat-label">
            {" "}
            {uiText("Total Liabilities")}{" "}
            <span className="round-icon terracotta">
              <ArrowUpRight size={18} />
            </span>
          </div>
          <h2>{concealed(summary.totalLiabilities)}</h2>
          <small>
            {" "}
            {uiText("Other account debt")}{" "}
            {concealed(summary.accountLiabilities - summary.loanAccountLiabilities)}{" "}
            {uiText("· Loan accounts")} {concealed(summary.loanAccountLiabilities)}{" "}
            {uiText("· Tracked liabilities")} {concealed(summary.trackedLiabilities)}
          </small>
        </article>
      </section>

      <section
        className="panel nw-explain-panel"
        aria-label={uiText("How Net Worth is calculated")}
      >
        <div className="panel-heading">
          <div>
            <h2>{uiText("How Net Worth is calculated")}</h2>
            <p className="muted">
              {uiText(
                "On-budget accounts count once by live balance. Tracking accounts stay excluded unless you opt them in, and linked valuations replace their account balance.",
              )}
            </p>
          </div>
          <Button
            variant="text"
            type="button"
            aria-expanded={showBreakdown}
            onClick={() => setShowBreakdown((prev) => !prev)}
          >
            {showBreakdown ? (
              <>
                <ChevronUp size={15} /> {uiText("Hide breakdown")}
              </>
            ) : (
              <>
                <ChevronDown size={15} /> {uiText("Line-by-line breakdown")}
              </>
            )}
          </Button>
        </div>
        <div className="panel-body nw-formula-grid">
          <div className="nw-formula-box">
            <span className="muted">{uiText("Assets")}</span>
            <strong>{concealed(summary.totalAssets)}</strong>
            <small className="muted">
              {accountAssetCount} {uiText("account-backed")} (
              {concealed(summary.cashAssets)}) · {trackedAssetCount}{" "}
              {uiText("separately valued")} ({concealed(summary.trackedAssets)})
            </small>
          </div>
          <div className="nw-formula-box">
            <span className="muted">{uiText("Liabilities")}</span>
            <strong className="terracotta-text">
              {concealed(summary.totalLiabilities)}
            </strong>
            <small className="muted">
              {uiText("Loans")} {concealed(summary.loanAccountLiabilities)} ·{" "}
              {uiText("Other debt")}{" "}
              {concealed(
                summary.accountLiabilities - summary.loanAccountLiabilities,
              )}{" "}
              · {uiText("Tracked")} {concealed(summary.trackedLiabilities)}
            </small>
          </div>
          <div className="nw-formula-box">
            <span className="muted">{uiText("Excluded accounts")}</span>
            <strong>{excludedCount}</strong>
            <small className="muted">
              {excludedCount === 0
                ? uiText("All accounts in scope are currently included")
                : `${breakdown.excludedAccounts.filter((e) => e.reason === "off_budget_tracking").length} ${uiText("tracking only")} · ${breakdown.supersededAccountIds.length} ${uiText("linked to separate valuation")}`}
            </small>
          </div>
        </div>

        {showBreakdown && (
          <div className="panel-body nw-breakdown-detail">
            <div className="nw-breakdown-group">
              <h3>
                {uiText("Assets")} ({breakdown.assets.length})
              </h3>
              {breakdown.assets.length === 0 ? (
                <small className="muted">{uiText("No assets included.")}</small>
              ) : (
                <div className="nw-breakdown-rows">
                  {breakdown.assets.map((entry) => (
                    <div key={entry.id} className="nw-breakdown-row">
                      <div>
                        <strong>
                          {entry.emoji ? `${entry.emoji} ` : ""}
                          {entry.label}
                        </strong>
                        <small className="muted">
                          {uiText(entry.sourceLabel)} · {uiText("As of")}{" "}
                          {formatDateShort(entry.asOfDate)}
                          {entry.positiveLoanNote
                            ? ` · ${uiText("Positive loan balance — counted as asset, not debt")}`
                            : ""}
                        </small>
                      </div>
                      <strong className="nw-breakdown-amount">
                        {concealed(entry.amount)}
                      </strong>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="nw-breakdown-group">
              <h3>
                {uiText("Liabilities")} ({breakdown.liabilities.length})
              </h3>
              {breakdown.liabilities.length === 0 ? (
                <small className="muted">
                  {uiText("No liabilities included.")}
                </small>
              ) : (
                <div className="nw-breakdown-rows">
                  {breakdown.liabilities.map((entry) => (
                    <div key={entry.id} className="nw-breakdown-row">
                      <div>
                        <strong>
                          {entry.emoji ? `${entry.emoji} ` : ""}
                          {entry.label}
                        </strong>
                        <small className="muted">
                          {uiText(entry.sourceLabel)} · {uiText("As of")}{" "}
                          {formatDateShort(entry.asOfDate)}
                        </small>
                      </div>
                      <strong className="nw-breakdown-amount terracotta-text">
                        −{concealed(entry.amount)}
                      </strong>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="nw-breakdown-group">
              <h3>
                {uiText("Excluded from Net Worth")} (
                {breakdown.excludedAccounts.length + leftOutItemCount})
              </h3>
              {breakdown.excludedAccounts.length + leftOutItemCount === 0 ? (
                <small className="muted">
                  {uiText("No excluded accounts.")}
                </small>
              ) : (
                <div className="nw-breakdown-rows">
                  {breakdown.excludedItems.map((entry) => (
                    <div key={entry.id} className="nw-breakdown-row">
                      <div>
                        <strong>
                          {entry.emoji ? `${entry.emoji} ` : ""}
                          {entry.label}
                        </strong>
                        <small className="muted">
                          {uiText(entry.sourceLabel)} · {uiText("As of")}{" "}
                          {formatDateShort(entry.asOfDate)}
                        </small>
                      </div>
                      <strong className="nw-breakdown-amount muted">
                        {concealed(entry.amount)}
                      </strong>
                    </div>
                  ))}
                  {breakdown.excludedAccounts.map((ex) => (
                    <div key={ex.account.id} className="nw-breakdown-row">
                      <div>
                        <strong>
                          {ex.account.emoji ? `${ex.account.emoji} ` : ""}
                          {ex.account.name}
                        </strong>
                        <small className="muted">
                          {uiText(ex.reasonLabel)} · {uiText("As of")}{" "}
                          {formatDateShort(ex.asOfDate)}
                        </small>
                      </div>
                      <strong className="nw-breakdown-amount muted">
                        {concealed(ex.balance, ex.currency)}
                      </strong>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      <section className="panel card">
        <div className="nw-chart-head">
          <div>
            <h2>{uiText("Net Worth trend")}</h2>
            <p className="muted">
              {" "}
              {uiText(
                "Monthly snapshot combining account balances and valuation history",
              )}{" "}
            </p>
          </div>
          <SegmentedControl
            aria-label={uiText("Trend range")}
            value={String(months)}
            onChange={(m) => setMonths(Number(m) as 6 | 12 | 24)}
            options={([6, 12, 24] as const).map((m) => ({ value: String(m), label: `${m}M` }))}
          />
        </div>
        <NetWorthTrendChart series={series} concealed={concealed} />
      </section>

      <div className="nw-toolbar">
        <div className="nw-filter-pills" role="group" aria-label={uiText("Filter items")}>
          <Chip selected={kindFilter === "all"} onPress={() => setKindFilter("all")}>
            {uiText("All (")}
            {items.length + loanAccounts.length})
          </Chip>
          <Chip selected={kindFilter === "asset"} onPress={() => setKindFilter("asset")}>
            {uiText("Assets (")}
            {items.filter((i) => i.kind === "asset").length})
          </Chip>
          <Chip selected={kindFilter === "liability"} onPress={() => setKindFilter("liability")}>
            {uiText("Liabilities (")}
            {items.filter((i) => i.kind === "liability").length + loanAccounts.length})
          </Chip>
        </div>
        {onAddItem && (
          <Button variant="primary" type="button" disabled={busy} onClick={onAddItem}>
            <Plus size={16} /> {uiText("Add asset or liability")}{" "}
          </Button>
        )}
      </div>

      {showLoanAccounts && (
        <section
          className="panel nw-accounts-strip"
          aria-label={uiText("Loan accounts")}
        >
          <div className="panel-heading">
            <div>
              <h2>{uiText("Loan accounts")}</h2>
              <p className="muted">
                {uiText(
                  "Negative balances on budget or opted into Net Worth count toward total liabilities. Payoff plans forecast without posting transactions.",
                )}
              </p>
            </div>
            <Button variant="text" type="button" onClick={onNavigateAccounts}>
              {uiText("Manage accounts")} <ArrowRight size={15} />
            </Button>
          </div>
          <div className="panel-body nw-loan-list">
            {loanAccounts.map((account) => {
              const est = loanEstimates.get(account.id)!;
              const lastDate = accountLastActivityDate(
                account,
                accountLedger.transactions,
                todayIso,
              );
              const included =
                !supersededSet.has(account.id) &&
                (!isOffBudget(account) || includedTrackingSet.has(account.id));
              return (
                <LoanAccountCard
                  key={account.id}
                  account={account}
                  estimate={est}
                  lastActivityDate={lastDate}
                  includedInNetWorth={included}
                  concealed={concealed}
                  busy={busy}
                  onEditPlan={(acc, plan) => onEditLoanPlan?.(acc, plan)}
                  onDeletePlan={async (acc) => {
                    const ok = await confirmDialog({
                      title: `Remove payoff plan for "${acc.name}"?`,
                      message:
                        "This removes the payoff forecast only. Your loan account, balance, and transaction history remain unchanged.",
                      confirmLabel: "Remove plan",
                      tone: "danger",
                    });
                    if (ok) onDeleteLoanPlan?.(acc);
                  }}
                  onToggleInclusion={onToggleAccountInclusion}
                />
              );
            })}
          </div>
        </section>
      )}

      <section className="panel" aria-label={uiText("Valuation reminders")}>
        <div className="panel-heading nw-reminder-controls">
          <div>
            <h2>{uiText("Valuation reminders")}</h2>
            <p>
              {uiText(
                "A friendly reminder to review manual valuations. Age does not mean a valuation is inaccurate.",
              )}
            </p>
          </div>
          <SelectField
            label={uiText("Remind me after")}
            value={staleDays}
            onChange={(event) => {
              const days = Number(event.target.value) as StaleValuationDays;
              setStaleDays(days);
              try {
                localStorage.setItem(VALUATION_REMINDER_KEY, String(days));
              } catch {
                /* Device storage may be unavailable. */
              }
            }}
          >
            {STALE_VALUATION_DAY_PRESETS.map((days) => (
              <option key={days} value={days}>
                {days} {uiText("days")}
              </option>
            ))}
          </SelectField>
        </div>
        {staleItems.length > 0 && (
          <div className="panel-body" role="status">
            <strong>
              {staleItems.length}{" "}
              {uiText("manual valuations are ready for a review.")}
            </strong>
          </div>
        )}
      </section>

      {filteredItems.length === 0 && !showLoanAccounts && (
        <section className="panel">
          <div className="empty">
            <Landmark size={26} />
            <h3>{uiText("No tracked assets or liabilities yet")}</h3>
            {onAddItem && (
              <p>
                {uiText(
                  "Add investments, gold, property, crypto, or loans to track your full Net Worth beyond everyday cash accounts.",
                )}
              </p>
            )}
            {onAddItem && (
              <Button variant="primary" type="button" disabled={busy} onClick={onAddItem}>
                <Plus size={16} /> {uiText("Add asset or liability")}{" "}
              </Button>
            )}
          </div>
        </section>
      )}
      {(zewarToReview > 0 || (zewarLink && (zewarLines.length > 1 || zewarUnpriced > 0))) && (
        <section className="panel" aria-label={uiText("From Zewar")}>
          <div className="panel-heading">
            <div>
              <h2>{uiText("From Zewar")}</h2>
              {zewarToReview > 0 ? (
                <p className="muted">
                  {zewarToReview === 1
                    ? uiText("1 new line from Zewar may already be here. It isn't counted until you look.")
                    : uiText("{count} new lines from Zewar may already be here. They aren't counted until you look.").replace(
                        "{count}",
                        String(zewarToReview),
                      )}
                </p>
              ) : (
                <p className="muted">{uiText("Add and edit them in Zewar.")}</p>
              )}
              {zewarUnpriced > 0 && (
                <p className="muted small">
                  {zewarUnpriced === 1
                    ? uiText("1 has no price in Zewar yet, so it isn't counted.")
                    : uiText("{count} have no price in Zewar yet, so they aren't counted.").replace(
                        "{count}",
                        String(zewarUnpriced),
                      )}
                </p>
              )}
            </div>
            <div className="data-backup-actions">
              {zewarLines.length > 1 && (
                <Button
                  variant="text"
                  type="button"
                  aria-pressed={zewarFoldedNow}
                  onClick={() => foldZewar(!zewarFoldedNow)}
                >
                  {zewarFoldedNow ? uiText("Show each one") : uiText("Show as one line")}
                </Button>
              )}
              {zewarToReview > 0 && onReviewZewar && (
                <Button variant="primary" type="button" disabled={busy} onClick={onReviewZewar}>
                  {uiText("Review")}
                </Button>
              )}
            </div>
          </div>
        </section>
      )}
      {filteredItems.length > 0 && (
        <section className="nw-grid">
          {zewarFoldedNow && (
            <article className="panel card nw-card">
              <div className="nw-card-head">
                <div className="nw-title-wrap">
                  <span
                    className="nw-symbol"
                    style={{
                      background: `${NET_WORTH_CATEGORIES.investment.color}1a`,
                      color: NET_WORTH_CATEGORIES.investment.color,
                    }}
                  >
                    {NET_WORTH_CATEGORIES.investment.emoji}
                  </span>
                  <div>
                    <div className="nw-badges">
                      <span className="nw-kind-pill asset">{uiText("Asset")}</span>
                      <span className="nw-kind-pill">{uiText("From Zewar")}</span>
                    </div>
                    <h3>{uiText("Investments")}</h3>
                  </div>
                </div>
              </div>
              <div className="nw-value-row">
                <span className="nw-value asset">{concealed(zewarLinesTotal)}</span>
                <small className="muted">
                  {" "}
                  {zewarLines.length} {uiText("items from Zewar")}
                </small>
              </div>
              <div className="nw-card-footer">
                <Button variant="text" type="button" aria-pressed onClick={() => foldZewar(false)}>
                  {uiText("Show each one")}
                </Button>
              </div>
            </article>
          )}
          {shownItems.map((item) => {
            const cat = NET_WORTH_CATEGORIES[item.category];
            const history = snapshotsByItem.get(item.id) ?? [];
            const isExpanded = expandedId === item.id;
            const linkedAccount = item.linked_account_id
              ? accountById.get(item.linked_account_id)
              : undefined;
            const holding = holdingByItem.get(item.id);
            const fromZewar = zewar?.itemId === item.id ? zewar : null;
            const zewarLine = item.zewar_id ? zewarLineState(item, zewarLink) : null;
            const zewarEntry = item.zewar_id ? zewarLink?.investments.find((e) => e.id === item.zewar_id) : undefined;
            const readOnly = Boolean(fromZewar || zewarLine);
            const counted = countsInNetWorth(item);
            // Totals use the stored valuation, which takes today's price once a day; the card matches it.
            const shownValue = item.current_value;
            const pricedToday = Boolean(holding || fromZewar) && item.as_of_date === todayIso;
            const gain = holding ? holdingGain(shownValue, holding.cost) : null;
            return (
              <article key={item.id} className="panel card nw-card">
                <div className="nw-card-head">
                  <div className="nw-title-wrap">
                    <span
                      className="nw-symbol"
                      style={{
                        background: `${item.color}1a`,
                        color: item.color,
                      }}
                    >
                      {item.emoji || cat?.emoji || "💎"}
                    </span>
                    <div>
                      <div className="nw-badges">
                        <span className={`nw-kind-pill ${item.kind}`}>
                          {item.kind === "asset"
                            ? uiText("Asset")
                            : uiText("Liability")}
                        </span>
                        <span className="nw-kind-pill">
                          {cat?.label ?? item.category}
                        </span>
                        <span className="nw-kind-pill">
                          {linkedAccount ? (
                            <>
                              <Link2 size={11} />{" "}
                              {uiText("Valued separately")}
                            </>
                          ) : readOnly ? (
                            uiText("From Zewar")
                          ) : holding ? (
                            uiText("Valued by weight")
                          ) : (
                            uiText("Manual valuation")
                          )}
                        </span>
                        {!counted && (
                          <span className="nw-kind-pill nw-left-out">
                            <EyeOff size={11} /> {uiText("Not in Net Worth")}
                          </span>
                        )}
                      </div>
                      <h3>{item.name}</h3>
                    </div>
                  </div>
                  <div className="nw-card-actions">
                    {!readOnly && (
                      <IconButton
                        icon={Pencil}
                        label={`Edit ${item.name}`}
                        variant="text"
                        size="sm"
                        type="button"
                        disabled={busy}
                        onClick={() => onEditItem(item)}
                      />
                    )}
                    <IconButton
                      icon={Trash2}
                      label={`Delete ${item.name}`}
                      variant="text"
                      size="sm"
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        const ok = await confirmDialog({
                          title: `Delete "${item.name}"?`,
                          message: fromZewar
                            ? zewarLink?.canHide === false
                              ? "This disconnects Zewar and removes the item and its valuation snapshots. Your pieces stay in Zewar."
                              : "This removes the item and its valuation snapshots. Zewar stays connected and your pieces stay in Zewar. Jewellery isn't added again unless you show it again in Settings."
                            : zewarLine && zewarLine !== "disconnected"
                              ? "This removes the item and its valuation snapshots. Zewar stays connected, and this one isn't added again unless you show it again in Settings."
                              : "This removes the item and all of its valuation snapshots.",
                          confirmLabel: "Delete",
                          tone: "danger",
                        });
                        if (ok) onDeleteItem(item);
                      }}
                    />
                  </div>
                </div>

                <div className="nw-value-row">
                  <span className={`nw-value ${item.kind}${counted ? "" : " nw-value-left-out"}`}>
                    {item.kind === "liability" ? "-" : ""}
                    {concealed(shownValue)}
                  </span>
                  <small className="muted">
                    {" "}
                    {pricedToday
                      ? uiText("At today's price")
                      : `${uiText("Last valued")} ${formatDateShort(item.as_of_date)}`}
                  </small>
                </div>

                {holding && (
                  <p className="muted nw-metal-line">
                    {purityLabel(holding.metal, holding.fineness)}{" "}
                    {uiText(METAL_NAMES[holding.metal]).toLowerCase()} ·{" "}
                    {formatGrams(holding.weight_mg)}
                    {holding.cost !== null && gain !== null && (
                      <>
                        {" "}
                        · {uiText("Paid")} {concealed(holding.cost)} ·{" "}
                        <span className={gain >= 0 ? "nw-gain" : "nw-loss"}>
                          {gain >= 0 ? "+" : "-"}
                          {concealed(Math.abs(gain))}
                        </span>
                      </>
                    )}
                  </p>
                )}

                {fromZewar && (
                  <p className="muted nw-metal-line">
                    {zewarPieceCount(fromZewar.holdings)} {uiText("pieces")} ·{" "}
                    {uiText("Add and edit them in Zewar.")}
                  </p>
                )}

                {zewarLine && (
                  <p className="muted nw-metal-line">
                    {zewarLine === "shared"
                      ? zewarEntry?.valueFils === null
                        ? uiText("No price in Zewar just now, so this is the last value")
                        : zewarEntry?.priceAt
                          ? `${uiText("Price from")} ${formatShortDate(zewarEntry.priceAt)}`
                          : uiText("Value from Zewar")
                      : zewarLine === "not_shared"
                        ? uiText("No longer shared from Zewar")
                        : zewarLine === "gone"
                          ? uiText("No longer in Zewar")
                          : uiText("Zewar isn't connected")}
                    {" · "}
                    {uiText("Add and edit it in Zewar.")}
                  </p>
                )}

                {linkedAccount && (
                  <small className="muted nw-linked-note">
                    <Link2 size={12} /> {uiText("Linked to")}{" "}
                    <b>{linkedAccount.name}</b> —{" "}
                    {uiText(
                      "account balance is excluded from Net Worth to prevent double-counting.",
                    )}
                  </small>
                )}

                {item.notes && <p className="muted">{item.notes}</p>}

                <div className="nw-card-footer">
                  {staleAgeById.has(item.id) && (
                    <span className="nw-kind-pill nw-valuation-age">
                      {uiText("Last valued")} {staleAgeById.get(item.id)}{" "}
                      {uiText("days ago")}
                    </span>
                  )}
                  {!holding && !readOnly && (
                    <Button
                      variant="secondary"
                      type="button"
                      disabled={busy}
                      onClick={() => onUpdateValuation(item)}
                    >
                      <RefreshCw size={14} /> {uiText("Update valuation")}{" "}
                    </Button>
                  )}
                  {onToggleItemInclusion && (
                    <Button
                      variant="text"
                      type="button"
                      disabled={busy}
                      aria-pressed={!counted}
                      onClick={() => onToggleItemInclusion(item, !counted)}
                    >
                      {counted ? <EyeOff size={14} /> : <Eye size={14} />}
                      {counted
                        ? uiText("Leave out of Net Worth")
                        : uiText("Count in Net Worth")}
                    </Button>
                  )}
                  <Button
                    variant="text"
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : item.id)}
                  >
                    <History size={14} />
                    {history.length} {uiText("snapshot")}
                    {history.length === 1 ? "" : "s"}
                  </Button>
                </div>

                {isExpanded && (
                  <div className="nw-history-list">
                    {history.length === 0 ? (
                      <small className="muted">
                        {uiText("No valuation snapshots yet.")}
                      </small>
                    ) : (
                      history.map((snap) => (
                        <div key={snap.id} className="nw-history-row">
                          <div>
                            <strong>{formatDateShort(snap.date)}</strong>
                            {snap.notes && (
                              <span className="muted"> · {snap.notes}</span>
                            )}
                          </div>
                          <div className="nw-history-row-actions">
                            <span>{concealed(snap.value)}</span>
                            <IconButton
                              icon={Trash2}
                              label={uiText("Delete snapshot")}
                              variant="text"
                              size="sm"
                              type="button"
                              disabled={busy}
                              onClick={() => onDeleteSnapshot(snap)}
                            />
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </section>
      )}

      {includedNonLoanAccounts.length > 0 && (
        <section
          className="panel nw-accounts-strip"
          aria-label={uiText("Included cash & credit accounts")}
        >
          <div className="panel-heading">
            <div>
              <h2>{uiText("Included cash & credit accounts")}</h2>
              <p className="muted">
                {" "}
                {uiText(
                  "Counted once by live account balance in your Net Worth total",
                )}{" "}
              </p>
            </div>
            <Button variant="text" type="button" onClick={onNavigateAccounts}>
              {" "}
              {uiText("Manage accounts")} <ArrowRight size={15} />
            </Button>
          </div>
          <div className="panel-body nw-accounts-list">
            {includedNonLoanAccounts.map((acc) => {
              const bal = accountBalanceAsOf(
                acc,
                accountLedger.transactions,
                todayIso,
              );
              const lastDate = accountLastActivityDate(
                acc,
                accountLedger.transactions,
                todayIso,
              );
              const optedIn = isOffBudget(acc) && includedTrackingSet.has(acc.id);
              return (
                <div key={acc.id} className="nw-account-chip">
                  <div className="nw-account-chip-info">
                    <span>
                      {acc.emoji ? `${acc.emoji} ` : ""}
                      {acc.name}
                    </span>
                    <small className="muted">
                      {optedIn
                        ? uiText("Tracking only · Included in Net Worth")
                        : acc.type === "savings"
                          ? uiText("Savings · Account balance")
                          : uiText("Account balance")}{" "}
                      · {formatDateShort(lastDate)}
                    </small>
                  </div>
                  <div className="nw-account-chip-right">
                    <strong className={bal < 0 ? "terracotta-text" : undefined}>
                      {concealed(bal, accountCurrency(acc))}
                    </strong>
                    {optedIn && onToggleAccountInclusion && (
                      <Button
                        variant="text"
                        className="nw-inline-action"
                        type="button"
                        disabled={busy}
                        onClick={() => onToggleAccountInclusion(acc, false)}
                      >
                        {uiText("Exclude")}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {breakdown.excludedAccounts.length > 0 && (
        <section
          className="panel nw-accounts-strip"
          aria-label={uiText("Excluded from Net Worth")}
        >
          <div className="panel-heading">
            <div>
              <h2>{uiText("Excluded from Net Worth")}</h2>
              <p className="muted">
                {uiText(
                  "Tracking-only accounts stay out of spending and Net Worth unless you explicitly include them. Linked accounts are excluded so they are not counted twice.",
                )}
              </p>
            </div>
          </div>
          <div className="panel-body nw-accounts-list">
            {breakdown.excludedAccounts.map((ex) => (
              <div key={ex.account.id} className="nw-account-chip excluded">
                <div className="nw-account-chip-info">
                  <span>
                    {ex.account.emoji ? `${ex.account.emoji} ` : ""}
                    {ex.account.name}
                  </span>
                  <small className="muted">
                    {uiText(ex.reasonLabel)} · {formatDateShort(ex.asOfDate)}
                  </small>
                </div>
                <div className="nw-account-chip-right">
                  <strong className="muted">
                    {concealed(ex.balance, ex.currency)}
                  </strong>
                  {ex.canIncludeInNetWorth && onToggleAccountInclusion && (
                    <Button
                      variant="secondary"
                      className="nw-chip-action"
                      type="button"
                      disabled={busy}
                      onClick={() => onToggleAccountInclusion(ex.account, true)}
                    >
                      {uiText("Include in Net Worth")}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {cashFlowCommitments && (
        <section
          className="panel nw-accounts-strip"
          aria-label={uiText("Forward cash flow commitments")}
        >
          <div className="panel-heading">
            <div>
              <h2>{uiText("Forward cash flow commitments")}</h2>
              <p className="muted">
                {uiText(
                  "Recurring rent is a housing cash-flow commitment, not a loan, and does not lower today's Net Worth. Paid rent lowers cash as an expense when recorded.",
                )}
              </p>
            </div>
            {onNavigateCashFlow && (
              <Button variant="text" type="button" onClick={onNavigateCashFlow}>
                {uiText("Cash flow forecast")} <ArrowRight size={15} />
              </Button>
            )}
          </div>
          <div className="panel-body nw-formula-grid">
            <div className="nw-formula-box">
              <span className="muted">{uiText("Housing / Rent (monthly)")}</span>
              <strong>{concealed(cashFlowCommitments.housingRent.monthlyFils)}</strong>
              <small className="muted">
                {uiText("Next 30d:")}{" "}
                {concealed(cashFlowCommitments.housingRent.horizons[30])} ·{" "}
                {uiText("Not a liability")}
              </small>
            </div>
            <div className="nw-formula-box">
              <span className="muted">{uiText("Debt payments (monthly)")}</span>
              <strong>{concealed(cashFlowCommitments.debtPayments.monthlyFils)}</strong>
              <small className="muted">
                {uiText("Next 30d:")}{" "}
                {concealed(cashFlowCommitments.debtPayments.horizons[30])} ·{" "}
                {cashFlowCommitments.debtPayments.schedules.length}{" "}
                {uiText("schedule(s)")}
              </small>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

export function DashboardNetWorth({
  ledger,
  accountLedger,
  concealed,
  onOpenNetWorth,
}: {
  ledger: Ledger;
  accountLedger?: Pick<Ledger, "accounts" | "transactions">;
  concealed: (v: number, currency?: string) => string;
  onOpenNetWorth: () => void;
}) {
  const items = ledger.net_worth_items ?? [];
  const inclusions = ledger.net_worth_account_inclusions ?? [];
  const accounts = accountLedger?.accounts ?? ledger.accounts;
  const transactions = accountLedger?.transactions ?? ledger.transactions;
  const repCurr = reportingCurrency(ledger);
  const summary = useMemo(
    () =>
      computeNetWorthSummary(accounts, transactions, items, today(), {
        reportingCurrency: repCurr,
        inclusions,
      }),
    [accounts, transactions, items, repCurr, inclusions],
  );

  return (
    <section className="panel nw-overview-card">
      <div>
        <div className="eyebrow">{uiText("NET WORTH SNAPSHOT")}</div>
        <h3>{concealed(summary.netWorth)}</h3>
        <small className="muted">
          {" "}
          {uiText("Includes")} {summary.includedAccountCount ?? accounts.length}{" "}
          {uiText("accounts &")} {items.length}{" "}
          {uiText("tracked assets/liabilities")}{" "}
        </small>
      </div>
      <div className="nw-overview-metrics">
        <div className="nw-overview-metric">
          <small>{uiText("Total Assets")}</small>
          <strong>{concealed(summary.totalAssets)}</strong>
        </div>
        <div className="nw-overview-metric">
          <small>{uiText("Total Liabilities")}</small>
          <strong>{concealed(summary.totalLiabilities)}</strong>
        </div>
        <Button variant="text" type="button" onClick={onOpenNetWorth}>
          {" "}
          {uiText("Open Net Worth")} <ArrowRight size={15} />
        </Button>
      </div>
    </section>
  );
}

export function NetWorthItemEditorModal({
  item,
  accounts = [],
  existingItems = [],
  inclusions = [],
  transactions = [],
  concealed,
  currency = mainCurrency(),
  busy,
  onClose,
  onSave,
  onIncludeAccountInNetWorth,
  metalHolding = null,
  metalPrices = null,
  metalPriceError = "",
  reportingCurrency: valueCurrency = currency,
}: {
  item?: NetWorthItem;
  accounts?: readonly Account[];
  existingItems?: readonly NetWorthItem[];
  inclusions?: readonly NetWorthAccountInclusion[];
  transactions?: readonly Transaction[];
  concealed?: (v: number, currency?: string) => string;
  /** The reporting currency that tracked values are kept in. */
  currency?: string;
  busy: boolean;
  onClose: () => void;
  onSave: (
    draft: NetWorthItemDraft,
    id?: string,
    metal?: MetalHoldingInput | null,
  ) => Promise<void>;
  onIncludeAccountInNetWorth?: (account: Account) => Promise<void>;
  /** The item's metal by weight, if it's valued that way. */
  metalHolding?: MetalHolding | null;
  metalPrices?: MetalPrices | null;
  metalPriceError?: string;
  reportingCurrency?: string;
}) {
  const initialKind: NetWorthKind = item?.kind ?? "asset";
  const [sourceMode, setSourceMode] = useState<"separate" | "account_balance">(
    "separate",
  );
  const [name, setName] = useState(item?.name ?? "");
  const [kind, setKind] = useState<NetWorthKind>(initialKind);
  const [category, setCategory] = useState<NetWorthCategory>(
    item?.category ?? "investment",
  );
  const [valueInput, setValueInput] = useState(
    item ? formatCurrencyInput(item.current_value, currency) : "",
  );
  const [asOfDate, setAsOfDate] = useState(item?.as_of_date ?? today());
  const [color, setColor] = useState(item?.color ?? NW_COLORS[0]);
  const [emoji, setEmoji] = useState(item?.emoji ?? "📈");
  const [notes, setNotes] = useState(item?.notes ?? "");
  const [countIt, setCountIt] = useState(item ? countsInNetWorth(item) : true);
  const [linkedAccountId, setLinkedAccountId] = useState(
    item?.linked_account_id ?? "",
  );
  const [selectedBalanceAccountId, setSelectedBalanceAccountId] = useState(
    accounts[0]?.id ?? "",
  );
  const [err, setErr] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);
  // Gold & Precious Metals can be valued from weight and purity at the live price.
  const [byWeight, setByWeight] = useState(
    Boolean(metalHolding) || (!item && category === "gold"),
  );
  const [metal, setMetal] = useState<Metal>(metalHolding?.metal ?? "gold");
  const [fineness, setFineness] = useState(
    metalHolding?.fineness ?? defaultFineness("gold"),
  );
  const [gramsInput, setGramsInput] = useState(
    metalHolding ? String(metalHolding.weight_mg / 1000) : "",
  );
  const [paidInput, setPaidInput] = useState(
    metalHolding?.cost != null
      ? formatCurrencyInput(metalHolding.cost, currency)
      : "",
  );
  const weighed = kind === "asset" && category === "gold" && byWeight;
  const weightMg = parseGrams(gramsInput);
  const liveValue =
    weighed && weightMg
      ? holdingValueIn(
          { metal, fineness, weight_mg: weightMg },
          metalPrices,
          valueCurrency,
          today(),
        )
      : null;

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  const availableCategories =
    kind === "asset"
      ? NET_WORTH_ASSET_CATEGORIES
      : NET_WORTH_LIABILITY_CATEGORIES;

  const includedTrackingSet = useMemo(
    () =>
      new Set(
        inclusions.filter((x) => x.include_in_net_worth).map((x) => x.account_id),
      ),
    [inclusions],
  );

  const selectedBalanceAccount = useMemo(
    () => accounts.find((a) => a.id === selectedBalanceAccountId) ?? null,
    [accounts, selectedBalanceAccountId],
  );
  const selectedBalanceAccountLink = useMemo(
    () =>
      selectedBalanceAccount
        ? findDuplicateLinkedAccount(existingItems, selectedBalanceAccount.id)
        : null,
    [existingItems, selectedBalanceAccount],
  );
  const selectedBalanceAlreadyIncluded = selectedBalanceAccount
    ? !isOffBudget(selectedBalanceAccount) ||
      includedTrackingSet.has(selectedBalanceAccount.id)
    : false;

  function handleKindChange(nextKind: NetWorthKind) {
    setKind(nextKind);
    if (nextKind === "liability") setSourceMode("separate");
    const defaultCat: NetWorthCategory =
      nextKind === "asset" ? "investment" : "mortgage";
    setCategory(defaultCat);
    if (!item) {
      setColor(NET_WORTH_CATEGORIES[defaultCat].color);
      setEmoji(NET_WORTH_CATEGORIES[defaultCat].emoji);
    }
  }

  function handleCategoryChange(nextCat: NetWorthCategory) {
    setCategory(nextCat);
    if (nextCat === "gold" && !item) setByWeight(true);
    if (!item) {
      setColor(NET_WORTH_CATEGORIES[nextCat].color);
      setEmoji(NET_WORTH_CATEGORIES[nextCat].emoji);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (sourceMode === "account_balance") {
      if (!selectedBalanceAccount) {
        setErr("Choose an account.");
        return;
      }
      if (
        isOffBudget(selectedBalanceAccount) &&
        !includedTrackingSet.has(selectedBalanceAccount.id) &&
        onIncludeAccountInNetWorth
      ) {
        try {
          await onIncludeAccountInNetWorth(selectedBalanceAccount);
          onClose();
        } catch (error) {
          setErr(errorMessage(error));
        }
      } else {
        onClose();
      }
      return;
    }
    try {
      let metalInput: MetalHoldingInput | null = null;
      if (weighed) {
        if (!weightMg) throw new Error("Enter the weight in grams, like 12.5.");
        if (liveValue === null)
          throw new Error(
            `Today's ${METAL_NAMES[metal].toLowerCase()} price isn't available yet, so the value can't be worked out. Try again in a moment, or enter a value instead.`,
          );
        metalInput = {
          metal,
          fineness,
          weight_mg: weightMg,
          cost: paidInput.trim() ? parseCurrencyMinor(paidInput, currency) : null,
        };
      }
      const val =
        weighed && liveValue !== null
          ? liveValue
          : parseCurrencyMinor(valueInput || "0", currency);
      const draft: NetWorthItemDraft = {
        name: name.trim(),
        kind,
        category,
        current_value: val,
        as_of_date: weighed ? today() : asOfDate,
        notes: notes.trim(),
        color,
        emoji: emoji.trim() || undefined,
        linked_account_id: linkedAccountId || null,
        // Only send the switch when it is off or being turned back on, so other saves leave it alone.
        ...(!countIt
          ? { include_in_net_worth: false }
          : item && !countsInNetWorth(item)
            ? { include_in_net_worth: true }
            : {}),
      };
      validateNetWorthItem(draft);
      if (linkedAccountId && accounts.length > 0) {
        validateNetWorthItemLink(
          { linked_account_id: linkedAccountId, id: item?.id },
          existingItems,
          accounts,
        );
      }
      await onSave(draft, item?.id, metalInput ?? (metalHolding ? null : undefined));
    } catch (error) {
      setErr(errorMessage(error));
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={
          item
            ? uiText("Edit net worth item")
            : uiText("Add asset or liability")
        }
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <h2>
            {item ? uiText("Edit item") : uiText("Add asset or liability")}
          </h2>
          <IconButton
            icon={X}
            label={uiText("Close")}
            variant="text"
            size="sm"
            type="button"
            onClick={onClose}
          />
        </div>
        <form onSubmit={submit} className="form-grid">
          {err && (
            <div className="error" role="alert">
              {err}
            </div>
          )}
          <SelectField
            label={uiText("Type")}
            value={kind}
            onChange={(e) => handleKindChange(e.target.value as NetWorthKind)}
          >
            <option value="asset">{uiText("Asset (you own)")}</option>
            <option value="liability">{uiText("Liability (you owe)")}</option>
          </SelectField>

          {!item && kind === "asset" && accounts.length > 0 && (
            <div>
              <span className="field-label">{uiText("Valuation source")}</span>
              <SegmentedControl
                aria-label={uiText("Valuation source")}
                value={sourceMode}
                onChange={setSourceMode}
                options={[
                  { value: "separate", label: uiText("Separate valuation") },
                  { value: "account_balance", label: uiText("Existing account balance") },
                ]}
              />
            </div>
          )}

          {sourceMode === "account_balance" ? (
            <>
              <SelectField
                label={uiText("Account")}
                value={selectedBalanceAccountId}
                onChange={(e) => setSelectedBalanceAccountId(e.target.value)}
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({accountCurrency(acc)}
                    {isOffBudget(acc) ? ` · ${uiText("Off budget")}` : ""})
                  </option>
                ))}
              </SelectField>
              {selectedBalanceAccount && (
                <div className="nw-loan-banner info" role="status">
                  <Info size={16} />
                  <div>
                    {selectedBalanceAccountLink ? (
                      <p>
                        {uiText("This account is already linked to")}{" "}
                        <b>{selectedBalanceAccountLink.name}</b>.{" "}
                        {uiText(
                          "Its separate valuation counts in Net Worth instead of its account balance.",
                        )}
                      </p>
                    ) : selectedBalanceAlreadyIncluded ? (
                      <p>
                        {uiText(
                          "Already counted once in Net Worth as an account-backed balance",
                        )}
                        {concealed
                          ? ` (${concealed(
                              accountBalanceAsOf(
                                selectedBalanceAccount,
                                transactions,
                                today(),
                              ),
                              accountCurrency(selectedBalanceAccount),
                            )})`
                          : ""}
                        . {uiText("No duplicate entry is needed.")}
                      </p>
                    ) : (
                      <p>
                        {uiText(
                          "This off-budget tracking account is currently excluded from Net Worth. Include it to count its balance once in Net Worth while keeping it off budget (not spending money).",
                        )}
                      </p>
                    )}
                  </div>
                </div>
              )}
              <div className="modal-actions">
                <Button variant="secondary" type="button" onClick={onClose}>
                  {uiText("Close")}
                </Button>
                {selectedBalanceAccount &&
                  !selectedBalanceAccountLink &&
                  !selectedBalanceAlreadyIncluded &&
                  onIncludeAccountInNetWorth && (
                    <Button variant="primary" type="submit" disabled={busy}>
                      {busy
                        ? uiText("Saving…")
                        : uiText("Include in Net Worth")}
                    </Button>
                  )}
              </div>
            </>
          ) : (
            <>
              <SelectField
                label={uiText("Category")}
                value={category}
                onChange={(e) =>
                  handleCategoryChange(e.target.value as NetWorthCategory)
                }
              >
                {availableCategories.map((c) => (
                  <option key={c} value={c}>
                    {NET_WORTH_CATEGORIES[c].emoji}{" "}
                    {uiText(NET_WORTH_CATEGORIES[c].label)}
                  </option>
                ))}
              </SelectField>
              <TextField
                label={uiText("Name")}
                ref={nameRef}
                required
                maxLength={80}
                placeholder={
                  kind === "asset"
                    ? "e.g. Global ETF Portfolio"
                    : "e.g. Auto Loan"
                }
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              {kind === "asset" && category === "gold" && (
                <div>
                  <span className="field-label">{uiText("How to value it")}</span>
                  <SegmentedControl
                    aria-label={uiText("How to value it")}
                    value={byWeight ? "weight" : "value"}
                    onChange={(v) => setByWeight(v === "weight")}
                    options={[
                      { value: "weight", label: uiText("By weight, at today's price") },
                      { value: "value", label: uiText("Enter a value") },
                    ]}
                  />
                </div>
              )}
              {weighed ? (
                <>
                  <div className="form-row">
                    <SelectField
                      label={uiText("Metal")}
                      value={metal}
                      onChange={(e) => {
                        const next = isMetal(e.target.value) ? e.target.value : "gold";
                        setMetal(next);
                        if (!METAL_STANDARDS[next].some((s) => s.fineness === fineness))
                          setFineness(defaultFineness(next));
                      }}
                    >
                      {METALS.map((m) => (
                        <option key={m} value={m}>
                          {uiText(METAL_NAMES[m])}
                        </option>
                      ))}
                    </SelectField>
                    <SelectField
                      label={metal === "gold" ? uiText("Karat") : uiText("Purity")}
                      value={String(fineness)}
                      onChange={(e) => setFineness(Number(e.target.value))}
                    >
                      {METAL_STANDARDS[metal].map((s) => (
                        <option key={s.fineness} value={String(s.fineness)}>
                          {s.label}
                        </option>
                      ))}
                    </SelectField>
                  </div>
                  <div className="form-row">
                    <TextField
                      label={uiText("Weight (g)")}
                      required
                      inputMode="decimal"
                      placeholder="0.000"
                      value={gramsInput}
                      onChange={(e) => setGramsInput(e.target.value)}
                    />
                    <TextField
                      label={uiText("Paid (optional)")}
                      inputMode="decimal"
                      placeholder={formatCurrencyInput(0, currency)}
                      value={paidInput}
                      onChange={(e) => setPaidInput(e.target.value)}
                    />
                  </div>
                  <div className="nw-loan-banner info" role="status">
                    <Info size={16} />
                    <p>
                      {liveValue !== null && concealed
                        ? `${uiText("Worth about")} ${concealed(liveValue)} ${uiText("at today's price.")}`
                        : weightMg
                          ? metalPriceError || uiText("Loading today's price…")
                          : uiText("Enter the weight to see what it's worth today.")}{" "}
                      {uiText(
                        "The value follows the live price each day. Stones and making charges aren't included.",
                      )}
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <TextField
                    label={<>{uiText("Current value")} ({currency})</>}
                    required
                    inputMode="decimal"
                    placeholder={formatCurrencyInput(0, currency)}
                    value={valueInput}
                    onChange={(e) => setValueInput(e.target.value)}
                  />
                  <TextField
                    label={uiText("As of date")}
                    type="date"
                    required
                    value={asOfDate}
                    onChange={(e) => setAsOfDate(e.target.value)}
                  />
                </>
              )}
              {accounts.length > 0 && (
                <SelectField
                  label={uiText("Link to existing account (optional)")}
                  hint={uiText("Linking replaces that account's balance in Net Worth with this valuation history so it is never counted twice.")}
                  value={linkedAccountId}
                  onChange={(e) => setLinkedAccountId(e.target.value)}
                >
                  <option value="">
                    {uiText("None — standalone valuation")}
                  </option>
                  {accounts.map((acc) => {
                    const conflict = findDuplicateLinkedAccount(
                      existingItems,
                      acc.id,
                      item?.id,
                    );
                    return (
                      <option
                        key={acc.id}
                        value={acc.id}
                        disabled={Boolean(conflict)}
                      >
                        {acc.name} ({accountCurrency(acc)}
                        {conflict
                          ? ` · ${uiText("linked to")} ${conflict.name}`
                          : ""}
                        )
                      </option>
                    );
                  })}
                </SelectField>
              )}
              <div className="form-row">
                <TextField
                  label={uiText("Emoji")}
                  maxLength={16}
                  value={emoji}
                  onChange={(e) => setEmoji(e.target.value)}
                />
                <ColorInput
                  label={uiText("Color")}
                  value={color}
                  onChange={(hex) => setColor(hex.toLowerCase())}
                />
              </div>
              <TextArea
                label={uiText("Notes")}
                rows={2}
                maxLength={500}
                placeholder={uiText(
                  "Optional details (institution, weight, rate...)",
                )}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
              <Checkbox
                isSelected={countIt}
                onChange={(checked) => setCountIt(checked)}
                label={uiText("Count in Net Worth")}
                className="budget-check"
              />
              {!countIt && (
                <p className="form-hint">
                  {uiText(
                    "Its value and history stay here, but it isn't added to your Net Worth.",
                  )}
                </p>
              )}
              <div className="modal-actions">
                <Button variant="secondary" type="button" onClick={onClose}>
                  {" "}
                  {uiText("Cancel")}{" "}
                </Button>
                <Button variant="primary" type="submit" disabled={busy}>
                  {busy
                    ? uiText("Saving…")
                    : item
                      ? uiText("Save changes")
                      : uiText("Add item")}
                </Button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
}

export function NetWorthValuationModal({
  item,
  currency = mainCurrency(),
  busy,
  onClose,
  onSave,
}: {
  item: NetWorthItem;
  /** The reporting currency that tracked values are kept in. */
  currency?: string;
  busy: boolean;
  onClose: () => void;
  onSave: (
    item: NetWorthItem,
    value: number,
    date: string,
    notes: string,
  ) => Promise<void>;
}) {
  const [valueInput, setValueInput] = useState(
    formatCurrencyInput(item.current_value, currency),
  );
  const [date, setDate] = useState(today());
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState("");
  const valRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    valRef.current?.focus();
    valRef.current?.select();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    try {
      const value = parseCurrencyMinor(valueInput, currency);
      validateNetWorthSnapshot({
        item_id: item.id,
        value,
        date,
        notes: notes.trim(),
      });
      await onSave(item, value, date, notes.trim());
    } catch (error) {
      setErr(errorMessage(error));
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={`Update valuation for ${item.name}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <h2>
            {uiText("Update valuation ·")} {item.name}
          </h2>
          <IconButton
            icon={X}
            label={uiText("Close")}
            variant="text"
            size="sm"
            type="button"
            onClick={onClose}
          />
        </div>
        <form onSubmit={submit} className="form-grid">
          {err && (
            <div className="error" role="alert">
              {err}
            </div>
          )}
          <TextField
            label={<>{uiText("New value")} ({currency})</>}
            ref={valRef}
            required
            inputMode="decimal"
            value={valueInput}
            onChange={(e) => setValueInput(e.target.value)}
          />
          <TextField
            label={uiText("Valuation date")}
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          <TextField
            label={uiText("Notes")}
            maxLength={500}
            placeholder={uiText("e.g. Monthly statement update")}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          <div className="modal-actions">
            <Button variant="secondary" type="button" onClick={onClose}>
              {" "}
              {uiText("Cancel")}{" "}
            </Button>
            <Button variant="primary" type="submit" disabled={busy}>
              {busy ? uiText("Recording…") : uiText("Save valuation")}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
