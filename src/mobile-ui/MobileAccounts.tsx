import { Badge, Button, EmptyState } from "@silsilalabs/ui";
import { useMemo, useState } from "react";
import { isOffBudget, sortByBudget } from "../offBudget";
import {
  MessageSquareText,
  Pencil,
  Plus,
  ReceiptText,
  Trash2,
} from "lucide-react";
import { AccountActionSheet } from "../AccountActionSheet";
import { computeCardSummary } from "../debtTools";
import {
  accountCurrency,
  balance,
  money,
  reportingCurrency,
  today,
  type Account,
  type Ledger,
  type Transaction,
} from "../domain";
import { translateText as uiText } from "../i18n";
import { standardItemMenu, stepMoves, useItemActions } from "../itemActions";
import { itemMenuProps } from "../ui/ItemMenu";
import { totalNetBalanceInReporting } from "../multiCurrency";
import type { SmsAccountLink } from "../mobile/smsLinks";

function accountTypeLabel(type: Account["type"]): string {
  switch (type) {
    case "current":
      return uiText("Checking");
    case "savings":
      return uiText("Savings");
    case "credit_card":
      return uiText("Credit Card");
    case "cash":
      return uiText("Cash");
    default:
      return uiText("Account");
  }
}

export function MobileAccounts({
  ledger,
  monthly,
  net,
  hidden,
  smsLinks,
  onAddAccount,
  onEditAccount,
  onDeleteAccount,
  onViewTransactions,
  onOpenSmsAutoCapture,
}: {
  ledger: Ledger;
  monthly: Transaction[];
  net: number;
  hidden: boolean;
  smsLinks: SmsAccountLink[];
  onAddAccount?: () => void;
  onEditAccount: (acc: Account) => void;
  onDeleteAccount: (acc: Account) => void;
  onViewTransactions: (accountId: string) => void;
  onOpenSmsAutoCapture: (accountId?: string) => void;
}) {
  const [selectedAcc, setSelectedAcc] = useState<Account | null>(null);
  const todayIso = today();
  const itemActions = useItemActions();
  const repCurr = reportingCurrency(ledger);

  const linksByAccount = useMemo(() => {
    const map = new Map<string, SmsAccountLink[]>();
    for (const l of smsLinks) {
      if (!l.enabled) continue;
      const list = map.get(l.account_id);
      if (list) list.push(l);
      else map.set(l.account_id, [l]);
    }
    return map;
  }, [smsLinks]);

  const monthFlowByAccount = useMemo(() => {
    const map = new Map<string, { inflow: number; outflow: number }>();
    for (const tx of monthly) {
      const from = map.get(tx.account_id) ?? { inflow: 0, outflow: 0 };
      if (tx.type === "income") from.inflow += tx.amount;
      else from.outflow += tx.amount;
      map.set(tx.account_id, from);
      if (tx.type === "transfer" && tx.to_account_id) {
        const to = map.get(tx.to_account_id) ?? { inflow: 0, outflow: 0 };
        to.inflow += tx.to_amount ?? tx.amount;
        map.set(tx.to_account_id, to);
      }
    }
    return map;
  }, [monthly]);

  const fmt = (minorVal: number, curr = repCurr) =>
    hidden ? "••••••" : money(minorVal, curr);

  const sorted = sortByBudget(ledger.accounts);
  const onBudgetAccounts = sorted.filter((a) => !isOffBudget(a) && !a.is_loan);
  const offBudgetAccounts = sorted.filter((a) => isOffBudget(a) && !a.is_loan);
  const loanAccounts = sorted.filter((a) => a.is_loan);
  const offBudgetTotal = offBudgetAccounts.length
    ? totalNetBalanceInReporting(offBudgetAccounts, ledger.transactions, repCurr)
        .total
    : 0;

  const renderAccount = (acc: Account) => {
    const bal = balance(acc, ledger.transactions);
    const accCurr = accountCurrency(acc);
    const accentColor = acc.color || "var(--m-accent)";
    const accLinks = linksByAccount.get(acc.id) ?? [];
    const firstLink = accLinks[0];
    const smsLabel = firstLink
      ? `${firstLink.senders[0] ?? "SMS"}${firstLink.card_last4 ? ` ••${firstLink.card_last4}` : ""}`
      : null;

    const isCredit = acc.type === "credit_card";
    const cardSummary = isCredit
      ? computeCardSummary(acc, bal, ledger.transactions, todayIso)
      : null;
    const flow = monthFlowByAccount.get(acc.id) ?? {
      inflow: 0,
      outflow: 0,
    };

    return (
      <button
        key={acc.id}
        type="button"
        className="m-acc-matte"
        onClick={() => setSelectedAcc(acc)}
        {...itemMenuProps(() => {
          // Move within its own section (on budget / off budget / loans).
          const section = acc.is_loan
            ? loanAccounts
            : isOffBudget(acc)
              ? offBudgetAccounts
              : onBudgetAccounts;
          return standardItemMenu(
            itemActions,
            "account",
            acc,
            acc.name,
            stepMoves(
              itemActions,
              "account",
              section,
              section.findIndex((a) => a.id === acc.id),
            ),
          );
        })}
      >
        <div
          className="m-acc-stripe"
          style={{ background: accentColor }}
          aria-hidden
        />

        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: 10.5,
                fontWeight: 800,
                textTransform: "uppercase",
                letterSpacing: "0.05em",
                color: "var(--m-muted)",
              }}
            >
              {acc.emoji ? `${acc.emoji} ` : ""}
              {accountTypeLabel(acc.type)} · {accCurr}
            </div>
            <div style={{ fontSize: 15, fontWeight: 800, marginTop: 2 }}>
              {acc.name}
            </div>
          </div>
          {smsLabel ? (
            <Badge tone="primary" size="sm" className="m-mini-tag">{smsLabel}</Badge>
          ) : (
            <Badge tone="neutral" size="sm" className="m-mini-tag">
              {uiText("Manual")}
            </Badge>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
          <div className="m-num" style={{ fontSize: 23, fontWeight: 800 }}>
            {fmt(bal, accCurr)}
          </div>
          {!isCredit && (
            <div className="m-num" style={{ fontSize: 11.5, color: "var(--m-text-2)" }}>
              <span style={{ color: "var(--m-accent)", fontWeight: 700 }}>
                {hidden ? "••" : `+${money(flow.inflow, accCurr)}`}
              </span>{" "}
              /{" "}
              <span>{hidden ? "••" : `−${money(flow.outflow, accCurr)}`}</span>
            </div>
          )}
        </div>

        {cardSummary && cardSummary.creditLimitFils > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            <div className="m-bar-track" style={{ height: 5 }}>
              <div
                className="m-bar-fill"
                style={{
                  width: `${Math.min(100, cardSummary.utilizationPct)}%`,
                  background: accentColor,
                }}
              />
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: 11,
                color: "var(--m-muted)",
              }}
            >
              <span className="m-num">
                {Math.round(cardSummary.utilizationPct)}% {uiText("of")}{" "}
                {fmt(cardSummary.creditLimitFils, accCurr)}
              </span>
              {acc.payment_due_day && (
                <span>
                  {uiText("Due")} {acc.payment_due_day}
                </span>
              )}
            </div>
          </div>
        )}
      </button>
    );
  };

  return (
    <div className="m-page">
      <div className="m-page-head">
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div>
            <div className="m-page-sub m-num">
              {uiText("Net")} {fmt(net, repCurr)}
            </div>
          </div>
        </div>
        {onAddAccount && (
          <Button
            variant="primary"
            size="sm"
            leadingIcon={Plus}
            className="m-pill-btn is-brand"
            data-tour="apk-accounts-add"
            onClick={onAddAccount}
          >
            {uiText("New")}
          </Button>
        )}
      </div>

      {ledger.accounts.length === 0 ? (
        <EmptyState
          className="m-empty"
          title={uiText("No accounts yet")}
          description={
            onAddAccount
              ? uiText("Add your bank accounts, credit cards, or cash wallets.")
              : undefined
          }
          action={
            onAddAccount ? (
              <Button
                variant="primary"
                size="sm"
                leadingIcon={Plus}
                className="m-pill-btn is-brand"
                onClick={onAddAccount}
              >
                {uiText("Add account")}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="m-acc-list">{onBudgetAccounts.map(renderAccount)}</div>
          {offBudgetAccounts.length > 0 && (
            <section className="m-acc-section" aria-labelledby="m-off-budget-title">
              <div className="m-section-head">
                <h2 id="m-off-budget-title" className="m-section-title">
                  {uiText("Off budget")}
                </h2>
                <span className="m-num m-page-sub">{fmt(offBudgetTotal, repCurr)}</span>
              </div>
              <p className="m-page-sub">{uiText("Not in net worth, totals or reports")}</p>
              <div className="m-acc-list">{offBudgetAccounts.map(renderAccount)}</div>
            </section>
          )}
          {loanAccounts.length > 0 && (
            <section className="m-acc-section" aria-labelledby="m-account-loans-title">
              <div className="m-section-head">
                <h2 id="m-account-loans-title" className="m-section-title">
                  {uiText("Loans")}
                </h2>
              </div>
              <div className="m-acc-list">{loanAccounts.map(renderAccount)}</div>
            </section>
          )}
        </>
      )}

      {selectedAcc && (
        <AccountActionSheet
          name={selectedAcc.name}
          description={`${accountTypeLabel(selectedAcc.type)} · ${fmt(balance(selectedAcc, ledger.transactions), accountCurrency(selectedAcc))}`}
          onClose={() => setSelectedAcc(null)}
        >
            <div className="m-list-card">
              <button
                type="button"
                className="m-pref-row"
                onClick={() => {
                  const id = selectedAcc.id;
                  setSelectedAcc(null);
                  onViewTransactions(id);
                }}
              >
                <span className="m-pref-left">
                  <ReceiptText size={16} /> {uiText("View Activity")}
                </span>
              </button>
              <button
                type="button"
                className="m-pref-row"
                onClick={() => {
                  const id = selectedAcc.id;
                  setSelectedAcc(null);
                  onOpenSmsAutoCapture(id);
                }}
              >
                <span className="m-pref-left">
                  <MessageSquareText size={16} /> {uiText("SMS Auto-Capture & Backfill")}
                </span>
              </button>
              <button
                type="button"
                className="m-pref-row"
                onClick={() => {
                  const acc = selectedAcc;
                  setSelectedAcc(null);
                  onEditAccount(acc);
                }}
              >
                <span className="m-pref-left">
                  <Pencil size={16} /> {uiText("Edit Account")}
                </span>
              </button>
              <button
                type="button"
                className="m-pref-row is-danger"
                onClick={() => {
                  const acc = selectedAcc;
                  setSelectedAcc(null);
                  onDeleteAccount(acc);
                }}
              >
                <span className="m-pref-left">
                  <Trash2 size={16} /> {uiText("Delete Account")}
                </span>
              </button>
            </div>
        </AccountActionSheet>
      )}
    </div>
  );
}
