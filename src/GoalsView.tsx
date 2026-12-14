import { AccountOptions } from "./AccountOptions";
import { translateText as uiText } from "./i18n";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Calendar,
  Minus,
  Pencil,
  Plus,
  Target,
  Trash2,
  X,
} from "lucide-react";
import { confirmDialog } from "./dialogStore";
import {
  accountCurrency,
  errorMessage,
  reportingCurrency,
  today,
  type GoalContribution,
  type GoalKind,
  type GoalStatus,
  type Ledger,
  type SavingsGoal,
  type Transaction,
} from "./domain";
import {
  buildGoalFundingPlans,
  computeGoalProgress,
  summarizeGoals,
  validateGoalContribution,
  validateSavingsGoal,
  type GoalFundingPlan,
  type GoalHealthStatus,
  type GoalProgress,
} from "./goals";
import { buildIntelligentForecast } from "./recurringForecast";
import { formatCurrencyInput, parseCurrencyMinor } from "./currency";
import { convertAmountToReporting } from "./multiCurrency";
import { CategoryOptions } from "./CategoryOptions";
import { CATEGORY_EMPTY_LABELS } from "./categoryOptions";

export type GoalDraft = Omit<SavingsGoal, "id">;

const GOAL_COLORS = [
  "#1d5b48",
  "#b08448",
  "#619a92",
  "#696198",
  "#768db1",
  "#b68aa0",
  "#c79857",
];

const HEALTH_LABELS: Record<GoalHealthStatus, string> = {
  on_track: "On track",
  behind: "Behind pace",
  completed: "Funded",
  no_target_date: "Flexible date",
};

function formatDateShort(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Dubai",
  });
}

function GoalFundingSummary({
  plan,
  concealed,
}: {
  plan: GoalFundingPlan;
  concealed: (v: number) => string;
}) {
  if (plan.status !== "active") {
    return (
      <p className="goal-notes">
        {plan.status === "missing"
          ? uiText("The recurring transfer funding this goal was deleted.")
          : `${plan.schedule?.name ?? ""} · ${uiText("Paused or ended, so it no longer funds this goal.")}`}
      </p>
    );
  }
  return (
    <>
      <div className="goal-meta-grid">
        <div>
          <small>{uiText("Planned transfer")}</small>
          <b>{`${concealed(plan.plannedMonthly)}/mo`}</b>
          <small className={plan.scheduleCoversNeed ? "muted" : "terracotta-text"}>
            {plan.scheduleCoversNeed
              ? uiText("Covers what this goal needs")
              : uiText("Less than this goal needs")}
          </small>
        </div>
        <div>
          <small>{uiText("Expected monthly surplus")}</small>
          <b>{`${concealed(plan.availableSurplus)}/mo`}</b>
          <small className={plan.surplusCoversNeed ? "muted" : "terracotta-text"}>
            {plan.surplusCoversNeed
              ? uiText("Enough to fund it")
              : uiText("Not enough to fund it")}
          </small>
        </div>
        {plan.nextDate && (
          <div>
            <small>{uiText("Suggested contribution")}</small>
            <b>{concealed(plan.suggestedAmount)}</b>
            <small className="muted">{formatDateShort(plan.nextDate)}</small>
          </div>
        )}
      </div>
      <p className="goal-notes">
        {plan.schedule?.name} ·{" "}
        {uiText(
          "Planned only. Nothing moves automatically: confirm the transfer, then record it with Contribute.",
        )}
      </p>
    </>
  );
}

function GoalCard({
  item,
  funding,
  ledger,
  concealed,
  busy,
  onContribute,
  onEdit,
  onDelete,
  onDeleteContribution,
}: {
  item: GoalProgress;
  funding?: GoalFundingPlan;
  ledger: Ledger;
  concealed: (v: number) => string;
  busy: boolean;
  onContribute: (goal: SavingsGoal) => void;
  onEdit: (goal: SavingsGoal) => void;
  onDelete: (goal: SavingsGoal) => void;
  onDeleteContribution: (c: GoalContribution) => void;
}) {
  const [showHistory, setShowHistory] = useState(false);
  const { goal } = item;
  const linkedAccount = goal.account_id
    ? ledger.accounts.find((a) => a.id === goal.account_id)
    : undefined;

  const pctRounded = Math.round(item.progressPercent);
  const barStatus =
    goal.status === "paused"
      ? "paused"
      : item.healthStatus === "completed"
        ? "completed"
        : item.healthStatus === "behind"
          ? "behind"
          : "on_track";

  return (
    <article className={`panel card goal-card ${goal.status}`}>
      <div className="goal-card-head">
        <div className="goal-title-wrap">
          <span
            className="goal-symbol"
            style={{ background: goal.color + "18", color: goal.color }}
          >
            {goal.emoji || <Target size={20} />}
          </span>
          <div>
            <div className="goal-badges">
              <span className="goal-kind-pill">
                {goal.kind === "sinking_fund"
                  ? uiText("Sinking fund")
                  : uiText("Savings goal")}
              </span>
              {goal.status === "paused" ? (
                <span className="goal-health-pill paused">
                  {uiText("Paused")}
                </span>
              ) : (
                <span className={`goal-health-pill ${item.healthStatus}`}>
                  {HEALTH_LABELS[item.healthStatus]}
                </span>
              )}
            </div>
            <h3>{goal.name}</h3>
            {linkedAccount && (
              <small className="muted">
                {uiText("Linked to")} {linkedAccount.name}
              </small>
            )}
          </div>
        </div>
        <div className="goal-card-actions">
          <button
            type="button"
            className="secondary goal-contrib-btn"
            disabled={busy}
            onClick={() => onContribute(goal)}
          >
            <Plus size={15} /> {uiText("Contribute")}{" "}
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={`Edit ${goal.name}`}
            disabled={busy}
            onClick={() => onEdit(goal)}
          >
            <Pencil size={16} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={`Delete ${goal.name}`}
            disabled={busy}
            onClick={() => onDelete(goal)}
          >
            <Trash2 size={16} />
          </button>
        </div>
      </div>

      <div className="goal-amounts">
        <div>
          <strong>{concealed(item.effectiveAmount)}</strong>{" "}
          <span className="muted">
            {uiText("of")} {concealed(goal.target_amount)}
          </span>
        </div>
        <span className="goal-pct">{pctRounded}%</span>
      </div>

      <div
        className="goal-bar"
        role="progressbar"
        aria-label={`${goal.name} progress`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(100, pctRounded)}
        aria-valuetext={`${pctRounded}% funded`}
      >
        <span
          className={barStatus}
          style={{
            width: `${Math.min(100, item.progressPercent)}%`,
            background: barStatus === "on_track" ? goal.color : undefined,
          }}
        />
      </div>

      <div className="goal-meta-grid">
        <div>
          <small>{uiText("Remaining")}</small>
          <b>
            {item.remainingFils === 0
              ? uiText("Fully funded")
              : concealed(item.remainingFils)}
          </b>
        </div>
        <div>
          <small>{uiText("Monthly needed")}</small>
          <b>
            {item.monthlyNeeded === null
              ? uiText("No deadline")
              : item.monthlyNeeded === 0
                ? uiText("Done")
                : `${concealed(item.monthlyNeeded)}/mo`}
          </b>
        </div>
        <div>
          <small>{uiText("Target date")}</small>
          <b>{goal.target_date ? formatDateShort(goal.target_date) : "—"}</b>
        </div>
        <div>
          <small>{uiText("Projected")}</small>
          <b>
            {item.remainingFils === 0
              ? uiText("Funded")
              : item.projectedDate
                ? formatDateShort(item.projectedDate)
                : uiText("Need pace")}
          </b>
        </div>
      </div>

      {funding && <GoalFundingSummary plan={funding} concealed={concealed} />}

      {goal.notes && <p className="goal-notes">{goal.notes}</p>}

      {item.contributions.length > 0 && (
        <div className="goal-history-wrap">
          <button
            type="button"
            className="text-button goal-history-toggle"
            onClick={() => setShowHistory((v) => !v)}
          >
            {showHistory ? uiText("Hide") : uiText("Show")}{" "}
            {uiText("activity (")}
            {item.contributions.length})
          </button>
          {showHistory && (
            <ul className="goal-history-list">
              {item.contributions.slice(0, 8).map((c) => (
                <li key={c.id}>
                  <div>
                    <span className="muted">{formatDateShort(c.date)}</span>
                    {c.notes && <span> · {c.notes}</span>}
                  </div>
                  <div className="goal-history-right">
                    <b
                      className={
                        c.amount >= 0 ? "green-text" : "terracotta-text"
                      }
                    >
                      {c.amount >= 0 ? "+" : "−"}
                      {concealed(Math.abs(c.amount))}
                    </b>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={uiText("Remove contribution entry")}
                      disabled={busy}
                      onClick={async () => {
                        const ok = await confirmDialog({
                          title: uiText("Remove this entry?"),
                          message: uiText("It comes off the goal's saved amount. Any ledger transaction it recorded stays."),
                          confirmLabel: uiText("Remove entry"),
                          tone: "danger",
                        });
                        if (ok) await onDeleteContribution(c);
                      }}
                    >
                      <X size={14} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </article>
  );
}

export function GoalsPage({
  ledger,
  concealed,
  busy,
  onAddGoal,
  onEditGoal,
  onDeleteGoal,
  onContributeGoal,
  onDeleteContribution,
}: {
  ledger: Ledger;
  concealed: (v: number) => string;
  busy: boolean;
  onAddGoal: () => void;
  onEditGoal: (goal: SavingsGoal) => void;
  onDeleteGoal: (goal: SavingsGoal) => Promise<void>;
  onContributeGoal: (goal: SavingsGoal) => void;
  onDeleteContribution: (c: GoalContribution) => Promise<void>;
}) {
  const [statusFilter, setStatusFilter] = useState<
    "all" | "active" | "completed" | "paused"
  >("all");
  const [kindFilter, setKindFilter] = useState<"all" | GoalKind>("all");

  const goals = ledger.goals ?? [];
  const contributions = ledger.goal_contributions ?? [];
  const todayIso = today();

  const summary = useMemo(() => summarizeGoals(goals), [goals]);

  const fundingPlans = useMemo(
    () =>
      goals.some((g) => g.recurring_schedule_id)
        ? buildGoalFundingPlans(
            ledger,
            buildIntelligentForecast(ledger, todayIso),
            todayIso,
          )
        : new Map<string, GoalFundingPlan>(),
    [ledger, goals, todayIso],
  );

  const progressList = useMemo(
    () =>
      goals
        .map((g) => computeGoalProgress(g, contributions, todayIso))
        .sort((a, b) => {
          const order: Record<GoalStatus, number> = {
            active: 0,
            paused: 1,
            completed: 2,
          };
          if (order[a.goal.status] !== order[b.goal.status]) {
            return order[a.goal.status] - order[b.goal.status];
          }
          if (a.goal.target_date && b.goal.target_date) {
            return a.goal.target_date.localeCompare(b.goal.target_date);
          }
          return a.goal.name.localeCompare(b.goal.name);
        }),
    [goals, contributions, todayIso],
  );

  const filtered = useMemo(
    () =>
      progressList.filter((item) => {
        if (statusFilter !== "all" && item.goal.status !== statusFilter) {
          return false;
        }
        if (kindFilter !== "all" && item.goal.kind !== kindFilter) {
          return false;
        }
        return true;
      }),
    [progressList, statusFilter, kindFilter],
  );

  async function handleDeleteGoal(goal: SavingsGoal) {
    const ok = await confirmDialog({
      title: "Delete goal?",
      message: `Remove "${goal.name}" and its contribution history? Linked ledger transactions will remain untouched.`,
      confirmLabel: "Delete goal",
      tone: "danger",
    });
    if (ok) await onDeleteGoal(goal);
  }

  return (
    <div className="goals-page">
      <section className="stats goals-stats">
        <article className="stat net">
          <div className="stat-label">{uiText("Saved toward goals")}</div>
          <h2>{concealed(summary.totalSaved)}</h2>
          <small>
            {summary.overallPercent}
            {uiText("% of")} {concealed(summary.totalTarget)}{" "}
            {uiText("target")}{" "}
          </small>
        </article>
        <article className="stat">
          <div className="stat-label">{uiText("Active goals")}</div>
          <h2>{summary.activeCount}</h2>
          <small>
            {summary.completedCount} {uiText("completed ·")}{" "}
            {summary.pausedCount} {uiText("paused")}{" "}
          </small>
        </article>
        <article className="stat">
          <div className="stat-label">{uiText("Remaining to fund")}</div>
          <h2>
            {concealed(Math.max(0, summary.totalTarget - summary.totalSaved))}
          </h2>
          <small>{uiText("Across active and completed targets")}</small>
        </article>
      </section>

      <div className="goals-toolbar">
        <div
          className="segmented"
          role="tablist"
          aria-label={uiText("Filter goals by status")}
        >
          {(
            [
              ["all", "All"],
              ["active", "Active"],
              ["completed", "Completed"],
              ["paused", "Paused"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={statusFilter === key}
              className={`segmented-btn ${statusFilter === key ? "active" : ""}`}
              onClick={() => setStatusFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="goals-kind-filter">
          <select
            aria-label={uiText("Filter by goal type")}
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as "all" | GoalKind)}
          >
            <option value="all">{uiText("All types")}</option>
            <option value="savings">{uiText("Savings goals")}</option>
            <option value="sinking_fund">{uiText("Sinking funds")}</option>
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <section className="panel card goals-empty">
          <Target size={28} className="muted" />
          <h3>
            {goals.length === 0
              ? uiText("Give your savings a clear destination")
              : uiText("No goals match these filters")}
          </h3>
          <p className="muted">
            {goals.length === 0
              ? uiText(
                  "Create a savings goal for an emergency fund or a sinking fund for annual expenses like car insurance and travel.",
                )
              : uiText("Try switching the status or type filter above.")}
          </p>
          {goals.length === 0 && (
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={onAddGoal}
            >
              <Plus size={16} /> {uiText("Create your first goal")}{" "}
            </button>
          )}
        </section>
      ) : (
        <div className="goals-grid">
          {filtered.map((item) => (
            <GoalCard
              key={item.goal.id}
              item={item}
              funding={fundingPlans.get(item.goal.id)}
              ledger={ledger}
              concealed={concealed}
              busy={busy}
              onContribute={onContributeGoal}
              onEdit={onEditGoal}
              onDelete={handleDeleteGoal}
              onDeleteContribution={onDeleteContribution}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function DashboardGoals({
  ledger,
  concealed,
  onOpenGoals,
  onAddGoal,
  onContributeGoal,
}: {
  ledger: Ledger;
  concealed: (v: number) => string;
  onOpenGoals: () => void;
  onAddGoal: () => void;
  onContributeGoal: (goal: SavingsGoal) => void;
}) {
  const goals = ledger.goals ?? [];
  const contributions = ledger.goal_contributions ?? [];
  const todayIso = today();

  const active = useMemo(
    () =>
      goals
        .filter((g) => g.status === "active")
        .map((g) => computeGoalProgress(g, contributions, todayIso))
        .slice(0, 3),
    [goals, contributions, todayIso],
  );

  const summary = useMemo(() => summarizeGoals(goals), [goals]);

  return (
    <section className="section">
      <div className="section-title">
        <h2>
          {" "}
          {uiText("Savings goals")}{" "}
          <span className="count">{goals.length}</span>
        </h2>
        <div className="goal-dashboard-actions">
          <button type="button" className="text-button" onClick={onOpenGoals}>
            {" "}
            {uiText("View all goals")} <ArrowRight size={15} />
          </button>
        </div>
      </div>

      {goals.length === 0 ? (
        <article className="panel card goal-dashboard-empty">
          <div>
            <b>{uiText("Set a savings goal or sinking fund")}</b>
            <p className="muted">
              {" "}
              {uiText(
                "Track your emergency reserve, annual renewals, or upcoming trips.",
              )}{" "}
            </p>
          </div>
          <button type="button" className="secondary" onClick={onAddGoal}>
            <Plus size={15} /> {uiText("Add goal")}{" "}
          </button>
        </article>
      ) : (
        <div className="goal-dashboard-grid">
          {active.map((item) => (
            <article className="panel card goal-mini-card" key={item.goal.id}>
              <div className="goal-mini-head">
                <span
                  className="goal-symbol small"
                  style={{
                    background: item.goal.color + "18",
                    color: item.goal.color,
                  }}
                >
                  {item.goal.emoji || <Target size={16} />}
                </span>
                <div className="goal-mini-title">
                  <b>{item.goal.name}</b>
                  <small className="muted">
                    {concealed(item.effectiveAmount)} {uiText("of")}{" "}
                    {concealed(item.goal.target_amount)}
                  </small>
                </div>
                <button
                  type="button"
                  className="icon-button"
                  title={uiText("Contribute")}
                  aria-label={`Contribute to ${item.goal.name}`}
                  onClick={() => onContributeGoal(item.goal)}
                >
                  <Plus size={16} />
                </button>
              </div>
              <div className="goal-bar">
                <span
                  className={
                    item.healthStatus === "completed"
                      ? "completed"
                      : item.healthStatus === "behind"
                        ? "behind"
                        : "on_track"
                  }
                  style={{
                    width: `${Math.min(100, item.progressPercent)}%`,
                    background:
                      item.healthStatus === "on_track"
                        ? item.goal.color
                        : undefined,
                  }}
                />
              </div>
              <div className="goal-mini-foot">
                <span className="muted">
                  {Math.round(item.progressPercent)}
                  {uiText("% funded")}{" "}
                </span>
                {item.monthlyNeeded !== null && item.monthlyNeeded > 0 && (
                  <span className="muted">
                    {concealed(item.monthlyNeeded)}
                    {uiText("/mo needed")}{" "}
                  </span>
                )}
              </div>
            </article>
          ))}
          {active.length === 0 && (
            <article className="panel card goal-dashboard-empty">
              <div>
                <b>
                  {summary.completedCount} {uiText("goals completed")}
                </b>
                <p className="muted">
                  {" "}
                  {uiText(
                    "All active targets are funded. Ready for the next milestone?",
                  )}{" "}
                </p>
              </div>
              <button type="button" className="secondary" onClick={onAddGoal}>
                <Plus size={15} /> {uiText("Add goal")}{" "}
              </button>
            </article>
          )}
        </div>
      )}
    </section>
  );
}

export function GoalEditorModal({
  ledger,
  item,
  busy,
  onClose,
  onSave,
}: {
  ledger: Ledger;
  item?: SavingsGoal;
  busy: boolean;
  onClose: () => void;
  onSave: (value: GoalDraft, id?: string) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [color, setColor] = useState(item?.color ?? GOAL_COLORS[0]);
  const [kind, setKind] = useState<GoalKind>(item?.kind ?? "savings");
  const [status, setStatus] = useState<GoalStatus>(item?.status ?? "active");
  const fundingSchedules = (ledger.recurring ?? []).filter(
    (r) => r.type === "transfer",
  );
  // Goals are planned in the reporting currency, like the rest of Goals.
  const goalCurrency = reportingCurrency(ledger);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const f = new FormData(e.currentTarget);
    const s = (k: string) => String(f.get(k) ?? "").trim();

    try {
      const value: GoalDraft = {
        name: s("name"),
        target_amount: parseCurrencyMinor(s("target_amount"), goalCurrency),
        current_amount: s("current_amount")
          ? parseCurrencyMinor(s("current_amount"), goalCurrency)
          : 0,
        target_date: s("target_date") || null,
        account_id: s("account_id") || null,
        // Only send the link when one is set or removed, so databases without the column keep working.
        ...(s("recurring_schedule_id") || item?.recurring_schedule_id
          ? { recurring_schedule_id: s("recurring_schedule_id") || null }
          : {}),
        color,
        emoji: s("emoji") || undefined,
        kind,
        status,
        notes: s("notes"),
      };
      validateSavingsGoal({ ...value, id: item?.id }, ledger);
      await onSave(value, item?.id);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <dialog
      ref={dialog}
      className="modal"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      aria-labelledby="goal-modal-title"
    >
      <div className="modal-head">
        <div>
          <span className="eyebrow">{uiText("SAVE WITH PURPOSE")}</span>
          <h2 id="goal-modal-title">
            {item ? uiText("Edit") : uiText("New")} {uiText("goal")}
          </h2>
        </div>
        <button
          type="button"
          disabled={busy}
          className="icon-button"
          aria-label={uiText("Close dialog")}
          onClick={onClose}
        >
          <X size={21} />
        </button>
      </div>

      <form onSubmit={submit}>
        <div className="form-row">
          <label style={{ flex: 1 }}>
            {" "}
            {uiText("Goal name")}{" "}
            <input
              name="name"
              required
              autoFocus
              maxLength={80}
              placeholder={uiText("e.g. Emergency reserve")}
              defaultValue={item?.name ?? ""}
            />
          </label>
          <label style={{ width: 90 }}>
            {" "}
            {uiText("Emoji")}{" "}
            <input
              name="emoji"
              maxLength={8}
              placeholder="🛟"
              defaultValue={item?.emoji ?? ""}
            />
          </label>
        </div>

        <div className="form-row">
          <label>
            {" "}
            {uiText("Goal type")}{" "}
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as GoalKind)}
            >
              <option value="savings">{uiText("Savings goal")}</option>
              <option value="sinking_fund">{uiText("Sinking fund")}</option>
            </select>
          </label>
          <label>
            {" "}
            {uiText("Status")}{" "}
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as GoalStatus)}
            >
              <option value="active">{uiText("Active")}</option>
              <option value="paused">{uiText("Paused")}</option>
              <option value="completed">{uiText("Completed")}</option>
            </select>
          </label>
        </div>

        <div className="form-row">
          <label>
            {" "}
            {uiText("Target amount")} <span className="muted">{goalCurrency}</span>
            <input
              name="target_amount"
              required
              inputMode="decimal"
              placeholder={formatCurrencyInput(1_000_000, goalCurrency)}
              defaultValue={
                item ? formatCurrencyInput(item.target_amount, goalCurrency) : ""
              }
            />
          </label>
          <label>
            {" "}
            {uiText("Current saved")} <span className="muted">{goalCurrency}</span>
            <input
              name="current_amount"
              inputMode="decimal"
              placeholder={formatCurrencyInput(0, goalCurrency)}
              defaultValue={formatCurrencyInput(
                item ? item.current_amount : 0,
                goalCurrency,
              )}
            />
          </label>
        </div>

        <div className="form-row">
          <label>
            {" "}
            {uiText("Target date")}{" "}
            <span className="muted">{uiText("Optional")}</span>
            <input
              name="target_date"
              type="date"
              min="1970-01-01"
              max="2100-12-31"
              defaultValue={item?.target_date ?? ""}
            />
          </label>
          <label>
            {" "}
            {uiText("Linked account")}{" "}
            <span className="muted">{uiText("Optional")}</span>
            <select name="account_id" defaultValue={item?.account_id ?? ""}>
              <option value="">{uiText("None")}</option>
              <AccountOptions accounts={ledger.accounts} />
            </select>
          </label>
        </div>

        {fundingSchedules.length > 0 && (
          <label>
            {" "}
            {uiText("Funded by recurring transfer")}{" "}
            <span className="muted">{uiText("Optional")}</span>
            <select
              name="recurring_schedule_id"
              defaultValue={item?.recurring_schedule_id ?? ""}
            >
              <option value="">{uiText("None")}</option>
              {fundingSchedules.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                  {r.status === "paused" ? ` (${uiText("Paused")})` : ""}
                </option>
              ))}
            </select>
            <small className="muted">
              {uiText(
                "Planning only. {app} shows whether your expected surplus covers this goal; it never moves money.",
              )}
            </small>
          </label>
        )}

        <label>
          {" "}
          {uiText("Color")}{" "}
          <div className="profile-swatches">
            {GOAL_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Select color ${c}`}
                aria-pressed={color === c}
                className={`profile-swatch ${color === c ? "is-active" : ""}`}
                style={{ background: c }}
                onClick={() => setColor(c)}
              />
            ))}
          </div>
        </label>

        <label>
          {" "}
          {uiText("Notes")} <span className="muted">{uiText("Optional")}</span>
          <textarea
            name="notes"
            rows={2}
            maxLength={500}
            placeholder={uiText("What is this goal for?")}
            defaultValue={item?.notes ?? ""}
          />
        </label>

        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}

        <div className="modal-actions">
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={onClose}
          >
            {" "}
            {uiText("Cancel")}{" "}
          </button>
          <button className="primary" disabled={busy}>
            {busy ? uiText("Saving…") : uiText("Save goal")}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function GoalContributeModal({
  ledger,
  goal,
  busy,
  onClose,
  onSubmit,
}: {
  ledger: Ledger;
  goal: SavingsGoal;
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    goal: SavingsGoal;
    amount: number;
    date: string;
    notes: string;
    recordTransaction?: Omit<Transaction, "id">;
  }) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [direction, setDirection] = useState<"contribute" | "withdraw">(
    "contribute",
  );
  const [recordTx, setRecordTx] = useState(false);
  const [txType, setTxType] = useState<"transfer" | "expense">("transfer");
  const defaultSource =
    ledger.accounts.find((a) => a.id !== goal.account_id)?.id ??
    ledger.accounts[0]?.id ??
    "";
  const [sourceAccountId, setSourceAccountId] = useState(defaultSource);
  const [destAccountId, setDestAccountId] = useState(
    goal.account_id ??
      ledger.accounts.find((a) => a.id !== defaultSource)?.id ??
      "",
  );
  const goalCurrency = reportingCurrency(ledger);
  /** The goal amount in an account's own currency, for the recorded transaction. */
  const inAccountCurrency = (amount: number, accountId: string, date: string) => {
    const acc = ledger.accounts.find((a) => a.id === accountId);
    const target = accountCurrency(acc);
    const conv = convertAmountToReporting(amount, goalCurrency, target, date);
    if (conv.unavailable || conv.amount <= 0) {
      throw new Error(
        `No ${goalCurrency} to ${target} rate is available yet. Record the transaction from Activity instead.`,
      );
    }
    return conv.amount;
  };

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const f = new FormData(e.currentTarget);
    const s = (k: string) => String(f.get(k) ?? "").trim();

    try {
      const absAmount = parseCurrencyMinor(s("amount"), goalCurrency);
      if (absAmount <= 0) {
        throw new Error("Enter an amount greater than zero.");
      }
      const signedAmount = direction === "contribute" ? absAmount : -absAmount;
      if (direction === "withdraw" && absAmount > goal.current_amount) {
        throw new Error(
          "Cannot withdraw more than the goal's current balance.",
        );
      }
      const date = s("date");
      const notes = s("notes");

      validateGoalContribution(
        {
          goal_id: goal.id,
          amount: signedAmount,
          date,
          transaction_id: null,
          notes,
        },
        ledger,
      );

      let recordTransaction: Omit<Transaction, "id"> | undefined;
      if (recordTx) {
        if (!sourceAccountId) throw new Error("Select a source account.");
        if (txType === "transfer") {
          if (!destAccountId || destAccountId === sourceAccountId) {
            throw new Error("Choose two different accounts for a transfer.");
          }
          const fromCurrency = accountCurrency(
            ledger.accounts.find((a) => a.id === sourceAccountId),
          );
          const toCurrency = accountCurrency(
            ledger.accounts.find((a) => a.id === destAccountId),
          );
          recordTransaction = {
            type: "transfer",
            amount: inAccountCurrency(absAmount, sourceAccountId, date),
            ...(toCurrency !== fromCurrency
              ? { to_amount: inAccountCurrency(absAmount, destAccountId, date) }
              : {}),
            account_id: sourceAccountId,
            to_account_id: destAccountId,
            category_id: null,
            date,
            payee: goal.name,
            notes: notes || `Goal ${direction}: ${goal.name}`,
          };
        } else {
          recordTransaction = {
            type: "expense",
            amount: inAccountCurrency(absAmount, sourceAccountId, date),
            account_id: sourceAccountId,
            to_account_id: null,
            category_id: s("category_id") || null,
            date,
            payee: goal.name,
            notes: notes || `Goal ${direction}: ${goal.name}`,
          };
        }
      }

      await onSubmit({
        goal,
        amount: signedAmount,
        date,
        notes,
        recordTransaction,
      });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <dialog
      ref={dialog}
      className="modal"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      aria-labelledby="goal-contrib-title"
    >
      <div className="modal-head">
        <div>
          <span className="eyebrow">{goal.name.toUpperCase()}</span>
          <h2 id="goal-contrib-title">{uiText("Contribute or withdraw")}</h2>
        </div>
        <button
          type="button"
          disabled={busy}
          className="icon-button"
          aria-label={uiText("Close dialog")}
          onClick={onClose}
        >
          <X size={21} />
        </button>
      </div>

      <form onSubmit={submit}>
        <div className="segmented full" role="tablist" style={{ marginBottom: 14 }}>
          <button
            type="button"
            role="tab"
            aria-selected={direction === "contribute"}
            className={`segmented-btn ${direction === "contribute" ? "active" : ""}`}
            onClick={() => setDirection("contribute")}
          >
            <Plus size={14} /> {uiText("Contribute")}{" "}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={direction === "withdraw"}
            className={`segmented-btn ${direction === "withdraw" ? "active" : ""}`}
            onClick={() => setDirection("withdraw")}
          >
            <Minus size={14} /> {uiText("Withdraw")}{" "}
          </button>
        </div>

        <div className="form-row">
          <label>
            {" "}
            {uiText("Amount")} <span className="muted">{goalCurrency}</span>
            <input
              name="amount"
              required
              autoFocus
              inputMode="decimal"
              placeholder={formatCurrencyInput(0, goalCurrency)}
            />
          </label>
          <label>
            {" "}
            {uiText("Date")}{" "}
            <input
              name="date"
              type="date"
              required
              defaultValue={today()}
              min="1970-01-01"
              max="2100-12-31"
            />
          </label>
        </div>

        <label>
          {" "}
          {uiText("Notes")} <span className="muted">{uiText("Optional")}</span>
          <input
            name="notes"
            maxLength={500}
            placeholder={
              direction === "contribute"
                ? uiText("Monthly savings top-up")
                : uiText("Used for planned expense")
            }
          />
        </label>

        {ledger.accounts.length > 0 && (
          <label className="budget-check" style={{ marginTop: 8 }}>
            <input
              type="checkbox"
              checked={recordTx}
              onChange={(e) => setRecordTx(e.target.checked)}
            />{" "}
            {uiText("Also record a transaction in your ledger")}{" "}
          </label>
        )}

        {recordTx && (
          <div className="goal-tx-box">
            <div className="form-row">
              <label>
                {" "}
                {uiText("Transaction type")}{" "}
                <select
                  value={txType}
                  onChange={(e) =>
                    setTxType(e.target.value as "transfer" | "expense")
                  }
                >
                  <option value="transfer">
                    {uiText("Transfer between accounts")}
                  </option>
                  <option value="expense">{uiText("Expense")}</option>
                </select>
              </label>
              <label>
                {txType === "transfer"
                  ? uiText("From account")
                  : uiText("Account")}
                <select
                  value={sourceAccountId}
                  onChange={(e) => setSourceAccountId(e.target.value)}
                >
                  <AccountOptions accounts={ledger.accounts} />
                </select>
              </label>
            </div>
            {txType === "transfer" ? (
              <label>
                {" "}
                {uiText("To account")}{" "}
                <select
                  value={destAccountId}
                  onChange={(e) => setDestAccountId(e.target.value)}
                >
                  <AccountOptions accounts={ledger.accounts} />
                </select>
              </label>
            ) : (
              <label>
                {" "}
                {uiText("Category")}{" "}
                <span className="muted">{uiText("Optional")}</span>
                <select name="category_id" defaultValue="">
                  <option value="">{uiText(CATEGORY_EMPTY_LABELS.none)}</option>
                  <CategoryOptions categories={ledger.categories} />
                </select>
              </label>
            )}
          </div>
        )}

        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}

        <div className="modal-actions">
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={onClose}
          >
            {" "}
            {uiText("Cancel")}{" "}
          </button>
          <button className="primary" disabled={busy}>
            {busy
              ? uiText("Saving…")
              : direction === "contribute"
                ? uiText("Add contribution")
                : uiText("Record withdrawal")}
          </button>
        </div>
      </form>
    </dialog>
  );
}
