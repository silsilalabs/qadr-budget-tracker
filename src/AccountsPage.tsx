import { Badge, Button, IconButton } from "@silsilalabs/ui";
import { translateText as uiText } from "./i18n";
import { useState } from "react";
import {
  ArrowRight,
  Calculator,
  Ellipsis,
  GripVertical,
  List,
  MessageSquareText,
  Pencil,
  Plus,
  Trash2,
  Wallet,
} from "lucide-react";
import { computeCardSummary, type CardSummary } from "./debtTools";
import { AccountActionSheet } from "./AccountActionSheet";
import { DebtToolsModal } from "./DebtToolsModal";
import {
  accountCurrency,
  balance,
  reportingCurrency,
  today,
  type Account,
  type Ledger,
} from "./domain";
import { ACCOUNT_TYPES } from "./accountTypes";
import type { EditorModalState } from "./EditorModal";
import type { SmsAccountLink } from "./mobile/smsLinks";
import { Empty } from "./TransactionList";
import { isOffBudget, sortByBudget } from "./offBudget";
import { totalNetBalanceInReporting } from "./multiCurrency";
import { standardItemMenu, stepMoves, useItemActions } from "./itemActions";
import { itemMenuProps } from "./ui/ItemMenu";
import { reorderHandleProps, reorderRowProps } from "./ui/reorder";
import { isHouseholdScope, type LedgerScope, type ScopeHousehold } from "./scope";
import { splitHouseholdAccounts } from "./householdWorkspaces";

function formatShortWindow(start: string, end: string): string {
  return `${start.slice(5)} – ${end.slice(5)}`;
}

function dueBadgeText(summary: CardSummary): string | null {
  if (!summary.nextDueDate || summary.daysUntilDue === null) return null;
  if (summary.daysUntilDue === 0) return "Due today";
  if (summary.daysUntilDue === 1) return "Due tomorrow";
  if (summary.daysUntilDue <= 14) return `Due in ${summary.daysUntilDue}d`;
  return `Due ${summary.nextDueDate.slice(5)}`;
}

function dueBadgeClass(summary: CardSummary): string {
  if (summary.daysUntilDue === null) return "cc-due-badge";
  if (summary.daysUntilDue <= 2) return "cc-due-badge is-urgent";
  if (summary.daysUntilDue <= 7) return "cc-due-badge is-soon";
  return "cc-due-badge";
}

function utilFillClass(pct: number): string {
  if (pct >= 70) return "cc-util-fill is-high";
  if (pct >= 30) return "cc-util-fill is-warn";
  return "cc-util-fill";
}

export function AccountsPage({
  ledger,
  visibleAccounts = ledger.accounts,
  canAdd = true,
  scope = "all",
  households = [],
  net,
  density,
  busy,
  concealed,
  balanceNote,
  smsLinks = [],
  onSelectAccount,
  onOpenModal,
  onDeleteAccount,
  onOpenSmsAutoCapture,
}: {
  ledger: Ledger;
  visibleAccounts?: Account[];
  canAdd?: boolean;
  scope?: LedgerScope;
  households?: ScopeHousehold[];
  net: number;
  density: "compact" | "relaxed";
  busy: boolean;
  concealed: (v: number, currency?: string) => string;
  balanceNote: (a: Account, short?: boolean) => string;
  smsLinks?: SmsAccountLink[];
  onSelectAccount: (accountId: string) => void;
  onOpenModal: (modal: EditorModalState) => void;
  onDeleteAccount: (account: Account) => void;
  onOpenSmsAutoCapture?: (accountId?: string) => void;
}) {
  const [debtToolsOpen, setDebtToolsOpen] = useState(false);
  const [actionAccount, setActionAccount] = useState<Account | null>(null);
  const actions = useItemActions();
  const rowProps = (a: Account, list: Account[], index: number, group: string) => ({
    ...reorderRowProps(a.id, group),
    ...itemMenuProps(() =>
      standardItemMenu(actions, "account", a, a.name, {
        ...stepMoves(actions, "account", list, index),
        before: [
          {
            label: "View transactions",
            icon: List,
            onSelect: () => onSelectAccount(a.id),
          },
        ],
      }),
    ),
  });
  const handle = (
    a: Account,
    list: Account[],
    index: number,
    group: string,
    size: number,
    axis: "y" | "grid",
  ) =>
    actions.canReorder && list.length > 1 ? (
      <button
        {...reorderHandleProps({
          id: a.id,
          group,
          axis,
          label: `${uiText("Drag to reorder")} ${a.name}`,
          disabled: busy,
          onDrop: (targetId, position) =>
            actions.reorder("account", list, a.id, targetId, position),
          onStep: (delta) => {
            const m = stepMoves(actions, "account", list, index);
            (delta < 0 ? m.moveUp : m.moveDown)?.();
          },
        })}
      >
        <GripVertical size={size} aria-hidden />
      </button>
    ) : null;
  function phoneActions(account: Account) {
    return (
      <IconButton
        icon={Ellipsis}
        label={`${uiText("Actions")} · ${account.name}`}
        variant="text"
        size="sm"
        className="phone-account-trigger"
        aria-haspopup="dialog"
        onClick={() => setActionAccount(account)}
      />
    );
  }
  const todayIso = today();
  const repCurr = reportingCurrency(ledger);
  const accounts = sortByBudget(visibleAccounts);
  const offBudgetAccounts = accounts.filter((a) => isOffBudget(a));
  const offBudgetTotal = offBudgetAccounts.length
    ? totalNetBalanceInReporting(offBudgetAccounts, ledger.transactions, repCurr)
        .total
    : 0;
  const offBudgetBadge = (a: Account) =>
    isOffBudget(a) && (
      <Badge
        tone="neutral"
        size="sm"
        className="off-budget-badge"
        title={uiText("Left out of net worth, totals and reports")}
      >
        {uiText("Off budget")}
      </Badge>
    );

  const onBudgetAccounts = accounts.filter((a) => !isOffBudget(a) && !a.is_loan);
  const inHouseholdWorkspace = isHouseholdScope(scope);
  const homeSplit = inHouseholdWorkspace
    ? splitHouseholdAccounts(onBudgetAccounts, scope)
    : null;
  const householdNameById = new Map(households.map((h) => [h.id, h.name]));
  const ownershipBadge = (a: Account) => {
    if (!a.household_id) return null;
    const homeName = householdNameById.get(a.household_id);
    const label = a.household_owned
      ? inHouseholdWorkspace || !homeName
        ? uiText("Owned by this household")
        : `${uiText("Owned by")} ${homeName}`
      : uiText("Shared from a personal workspace");
    return (
      <Badge tone="primary" size="sm" className="shared-badge">
        {label}
      </Badge>
    );
  };
  const trackingAccounts = offBudgetAccounts.filter((a) => !a.is_loan);
  const loanAccounts = accounts.filter((a) => a.is_loan);
  const trackingTotal = trackingAccounts.length
    ? totalNetBalanceInReporting(trackingAccounts, ledger.transactions, repCurr).total
    : 0;
  // Only the main list carries the empty state and the add-account control.
  const renderList = (
    list: Account[],
    main: boolean,
    group = main ? "accounts-on" : "accounts-off",
  ) => {
    return density === "compact" ? (
        <section className="panel compact-list">
          <div className="panel-bleed compact-head accounts" aria-hidden>
            <span>{uiText("Account")}</span>
            <span>{uiText("Type")}</span>
            <span>{uiText("Balance set")}</span>
            <span className="num">{uiText("Balance")}</span>
            <span />
          </div>
          {list.map((a, index) => {
            const value = balance(a, ledger.transactions);
            const accCurr = accountCurrency(a);
            const cardSummary =
              a.type === "credit_card"
                ? computeCardSummary(a, value, ledger.transactions, todayIso)
                : null;
            const dueLabel = cardSummary ? dueBadgeText(cardSummary) : null;
            return (
              <div
                className={`panel-bleed compact-row accounts${isOffBudget(a) ? " is-off-budget" : ""}`}
                key={a.id}
                {...rowProps(a, list, index, group)}
              >
                <span className="compact-lead">
                {handle(a, list, index, group, 14, "y")}
                <button
                  className="compact-name"
                  onClick={() => onSelectAccount(a.id)}
                  title={`View ${a.name} transactions`}
                >
                  <span
                    className="compact-symbol"
                    style={{
                      background: a.color + "18",
                      color: a.color,
                    }}
                  >
                    {a.emoji || <Wallet size={15} />}
                  </span>
                  <span>
                    <b>
                      {a.name}{" "}
                      {ownershipBadge(a)}{" "}
                      {offBudgetBadge(a)}
                    </b>
                    {cardSummary &&
                      (cardSummary.creditLimitFils > 0 || dueLabel) && (
                        <span className="compact-cc-sub">
                          {cardSummary.creditLimitFils > 0 && (
                            <span>
                              {cardSummary.utilizationPct.toFixed(0)}
                              {uiText("% used ·")}{" "}
                              {concealed(cardSummary.availableCreditFils, accCurr)}{" "}
                              {uiText("avail")}{" "}
                            </span>
                          )}
                          {dueLabel && (
                            <span className={dueBadgeClass(cardSummary)}>
                              {dueLabel}
                            </span>
                          )}
                        </span>
                      )}
                  </span>
                </button>
                </span>
                <span className="muted">
                  {ACCOUNT_TYPES[a.type]} · {accCurr}
                </span>
                <span className="muted">{balanceNote(a, true)}</span>
                <strong className={`num ${value < 0 ? "is-negative" : ""}`}>
                  {concealed(value, accCurr)}
                </strong>
                {phoneActions(a)}
                <span className="compact-actions desktop-account-actions">
                  {onOpenSmsAutoCapture && (
                    <IconButton
                      icon={MessageSquareText}
                      variant="ghost"
                      size="sm"
                      title={
                        smsLinks.some((l) => l.account_id === a.id)
                          ? "Manage linked SMS sender"
                          : "Link SMS sender"
                      }
                      label={`Link SMS for ${a.name}`}
                      onClick={() => onOpenSmsAutoCapture(a.id)}
                    />
                  )}
                  <IconButton
                    icon={Pencil}
                    variant="ghost"
                    size="sm"
                    label={`Edit ${a.name}`}
                    onClick={() => onOpenModal({ kind: "account", item: a })}
                  />
                  <IconButton
                    icon={Trash2}
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    label={`Delete ${a.name}`}
                    onClick={() => onDeleteAccount(a)}
                  />
                </span>
              </div>
            );
          })}
          {main && !list.length && (
            <Empty
              title={
                inHouseholdWorkspace
                  ? uiText("No accounts owned by this household yet")
                  : uiText("No accounts yet")
              }
              text={
                inHouseholdWorkspace
                  ? uiText("Add a household account, or check shared accounts from a personal workspace below.")
                  : uiText("Add a current, savings, credit card or cash account.")
              }
            />
          )}
        </section>
      ) : (
        <div className="account-grid full">
          {list.map((a, index) => {
            const value = balance(a, ledger.transactions);
            const accCurr = accountCurrency(a);
            const linked = smsLinks.filter((l) => l.account_id === a.id);
            const cardSummary =
              a.type === "credit_card"
                ? computeCardSummary(a, value, ledger.transactions, todayIso)
                : null;
            const dueLabel = cardSummary ? dueBadgeText(cardSummary) : null;
            return (
              <article
                className={`account-card${isOffBudget(a) ? " is-off-budget" : ""}`}
                key={a.id}
                {...rowProps(a, list, index, group)}
              >
                <div className="account-top">
                  {handle(a, list, index, group, 16, "grid")}
                  <span
                    className="account-symbol"
                    style={{ background: a.color + "18", color: a.color }}
                  >
                    {a.emoji || <Wallet size={22} />}
                  </span>
                  <span className="account-kind">
                    {ACCOUNT_TYPES[a.type]} · {accCurr}
                  </span>
                  {phoneActions(a)}
                  <div className="row-actions desktop-account-actions">
                    {onOpenSmsAutoCapture && (
                      <IconButton
                        icon={MessageSquareText}
                        variant="ghost"
                        size="sm"
                        title={
                          linked.length
                            ? "Manage linked SMS sender"
                            : "Link SMS sender"
                        }
                        label={`Link SMS for ${a.name}`}
                        onClick={() => onOpenSmsAutoCapture(a.id)}
                      />
                    )}
                    <IconButton
                      icon={Pencil}
                      variant="ghost"
                      size="sm"
                      label={`Edit ${a.name}`}
                      onClick={() => onOpenModal({ kind: "account", item: a })}
                    />
                    <IconButton
                      icon={Trash2}
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      label={`Delete ${a.name}`}
                      onClick={() => onDeleteAccount(a)}
                    />
                  </div>
                </div>
                <h3>
                  {a.name}{" "}
                  {ownershipBadge(a)}{" "}
                  {offBudgetBadge(a)}{" "}
                  {linked.length > 0 && onOpenSmsAutoCapture && (
                    <button
                      type="button"
                      className="sms-account-badge"
                      onClick={() => onOpenSmsAutoCapture(a.id)}
                    >
                      <MessageSquareText size={11} />{" "}
                      {linked[0].senders[0]}
                      {linked[0].card_last4 ? ` ••${linked[0].card_last4}` : ""}
                    </button>
                  )}
                </h3>
                <strong className="large-amount">
                  {concealed(value, accCurr)}
                </strong>
                <p className="muted small">{balanceNote(a)}</p>
                {cardSummary && (
                  <div className="cc-meta">
                    {cardSummary.creditLimitFils > 0 && (
                      <>
                        <div className="cc-util-row">
                          <span>
                            {" "}
                            {uiText("Utilization")}{" "}
                            <b>{cardSummary.utilizationPct.toFixed(1)}%</b>
                          </span>
                          <span>
                            {concealed(cardSummary.availableCreditFils, accCurr)}{" "}
                            {uiText("available")}{" "}
                          </span>
                        </div>
                        <div
                          className="cc-util-bar"
                          role="progressbar"
                          aria-valuenow={Math.min(
                            100,
                            Math.round(cardSummary.utilizationPct),
                          )}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`${a.name} credit utilization`}
                        >
                          <div
                            className={utilFillClass(
                              cardSummary.utilizationPct,
                            )}
                            style={{
                              width: `${Math.min(100, cardSummary.utilizationPct)}%`,
                            }}
                          />
                        </div>
                      </>
                    )}
                    <div className="cc-details-row">
                      <span>
                        {" "}
                        {uiText("Cycle")}{" "}
                        {formatShortWindow(
                          cardSummary.statementWindow.start,
                          cardSummary.statementWindow.end,
                        )}
                        : <b>{concealed(cardSummary.statementBalanceFils, accCurr)}</b>
                      </span>
                      {dueLabel && (
                        <span className={dueBadgeClass(cardSummary)}>
                          {dueLabel}
                        </span>
                      )}
                    </div>
                  </div>
                )}
                <Button
                  type="button"
                  variant="text"
                  size="sm"
                  trailingIcon={ArrowRight}
                  onClick={() => onSelectAccount(a.id)}
                >
                  {uiText("View transactions")}
                </Button>
              </article>
            );
          })}
          {main && canAdd && (
          <button
            className="add-account-card"
            onClick={() => onOpenModal({ kind: "account" })}
          >
            <span>
              <Plus size={22} />
            </span>
            <b>{uiText("Add an account")}</b>
            <small>{uiText("Current, savings, credit card or cash")}</small>
          </button>
          )}
        </div>
      );
  };

  return (
    <>
      <div className="accounts-summary accounts-summary-bar">
        <div style={{ display: "grid", gap: "4px" }}>
          <span className="muted" style={{ fontSize: "0.85rem" }}>
            {uiText("Total net balance")} ({repCurr})
          </span>
          <strong style={{ fontSize: "1.65rem", lineHeight: 1.15 }}>
            {concealed(net, repCurr)}
          </strong>
          <small className="muted">
            {uiText(
              "Credit card debt is shown as a negative balance. Enter a negative balance for amounts you owe.",
            )}
          </small>
          {offBudgetAccounts.length > 0 && (
            <small className="muted">
              {uiText("Off-budget accounts, not in this total:")}{" "}
              <b>{concealed(offBudgetTotal, repCurr)}</b> (
              {offBudgetAccounts.length})
            </small>
          )}
        </div>
        <div className="accounts-summary-actions">
          {onOpenSmsAutoCapture && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leadingIcon={MessageSquareText}
              onClick={() => onOpenSmsAutoCapture()}
            >
              {uiText("SMS Auto-Capture")}
              {smsLinks.length > 0 ? ` (${smsLinks.length})` : ""}
            </Button>
          )}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            leadingIcon={Calculator}
            onClick={() => setDebtToolsOpen(true)}
          >
            {uiText("Debt payoff planner")}
          </Button>
        </div>
      </div>
      {homeSplit ? (
        <>
          <section aria-label={uiText("Owned by this household")}>
            <div className="accounts-section-head">
              <h2>{uiText("Owned by this household")}</h2>
              <span className="muted">
                {uiText("Accounts belonging to this household workspace")}
              </span>
            </div>
            {renderList(homeSplit.owned, true, "accounts-home-owned")}
          </section>
          {homeSplit.sharedIn.length > 0 && (
            <section aria-label={uiText("Shared from a personal workspace")}>
              <div className="accounts-section-head">
                <h2>{uiText("Shared from a personal workspace")}</h2>
                <span className="muted">
                  {uiText("Existing personal accounts shared into this household")}
                </span>
              </div>
              {renderList(homeSplit.sharedIn, false, "accounts-home-shared")}
            </section>
          )}
        </>
      ) : (
        renderList(onBudgetAccounts, true)
      )}
      {trackingAccounts.length > 0 && (
        <>
          <div className="accounts-section-head">
            <h2>{uiText("Off budget")}</h2>
            <span className="muted">
              {uiText("Not in net worth, totals or reports")} ·{" "}
              {concealed(trackingTotal, repCurr)}
            </span>
          </div>
          {renderList(trackingAccounts, false)}
        </>
      )}
      {loanAccounts.length > 0 && (
        <section aria-label={uiText("Loans")}>
          <div className="accounts-section-head">
            <h2>{uiText("Loans")}</h2>
          </div>
          {renderList(loanAccounts, false, "accounts-loan")}
        </section>
      )}
      {actionAccount && (
        <AccountActionSheet name={actionAccount.name} description={ACCOUNT_TYPES[actionAccount.type]}
          onClose={() => setActionAccount(null)}>
          <div className="m-list-card" onClick={(event) => { if ((event.target as HTMLElement).closest("button")) setActionAccount(null); }}>
            <button className="m-pref-row" onClick={() => onSelectAccount(actionAccount.id)}>{uiText("View transactions")}</button>
            {onOpenSmsAutoCapture && <button className="m-pref-row" onClick={() => onOpenSmsAutoCapture(actionAccount.id)}>{uiText("SMS Auto-Capture & Backfill")}</button>}
            <button className="m-pref-row" onClick={() => onOpenModal({ kind: "account", item: actionAccount })}>{uiText("Edit Account")}</button>
            <button className="m-pref-row is-danger" disabled={busy} onClick={() => onDeleteAccount(actionAccount)}>{uiText("Delete Account")}</button>
          </div>
        </AccountActionSheet>
      )}
      {debtToolsOpen && (
        <DebtToolsModal
          ledger={ledger}
          concealed={concealed}
          onClose={() => setDebtToolsOpen(false)}
        />
      )}
    </>
  );
}
