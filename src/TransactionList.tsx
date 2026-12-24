import { EmptyState, IconButton, Checkbox } from "@silsilalabs/ui";
import { compareTxChrono } from "./ordering";
import { translateText as uiText } from "./i18n";
import { useMemo } from "react";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ReceiptText,
  Trash2,
} from "lucide-react";
import {
  formatOriginalCurrencyPill,
  normalizeCurrencyCode,
} from "./currency";
import {
  accountCurrency,
  startingBalance,
  type Category,
  type Ledger,
  type Transaction,
} from "./domain";
import { formatShortDate } from "./dates";

export function Empty({ title, text }: { title: string; text: string }) {
  return (
    <EmptyState
      className="empty"
      icon={ReceiptText}
      title={title}
      description={text}
    />
  );
}

export function TransactionList({
  items,
  ledger,
  concealed,
  onEdit,
  onDelete,
  busy,
  selected,
  onSelect,
  displayCategories,
}: {
  selected?: Set<string>;
  /** Categories to name rows by, including household ones a personal expense was filed under. */
  displayCategories?: readonly Category[];
  onSelect?: (id: string) => void;
  items: Transaction[];
  ledger: Ledger;
  concealed: (v: number, currency?: string) => string;
  onEdit: (t: Transaction) => void;
  onDelete?: (t: Transaction) => void;
  busy?: boolean;
}) {
  const accountById = useMemo(
    () => new Map(ledger.accounts.map((a) => [a.id, a])),
    [ledger.accounts],
  );
  const categoryById = useMemo(
    () =>
      new Map((displayCategories ?? ledger.categories).map((c) => [c.id, c])),
    [displayCategories, ledger.categories],
  );
  const balances = useMemo(() => {
    const result = new Map<string, { source: number; destination: number }>();
    const running = new Map(
      ledger.accounts.map((a) => [
        a.id,
        startingBalance(a, ledger.transactions),
      ]),
    );
    // IDs provide a consistent order where only a transaction date is available.
    for (const t of [...ledger.transactions].sort(
      compareTxChrono,
    )) {
      running.set(
        t.account_id,
        (running.get(t.account_id) ?? 0) +
          (t.type === "income" ? t.amount : -t.amount),
      );
      if (t.to_account_id)
        running.set(
          t.to_account_id,
          (running.get(t.to_account_id) ?? 0) + (t.to_amount ?? t.amount),
        );
      result.set(t.id, {
        source: running.get(t.account_id) ?? 0,
        destination: t.to_account_id ? (running.get(t.to_account_id) ?? 0) : 0,
      });
    }
    return result;
  }, [ledger.accounts, ledger.transactions]);
  return items.length ? (
    <div className="transaction-list">
      {items.map((t) => {
        const category = t.category_id
          ? categoryById.get(t.category_id)
          : undefined;
        const account = accountById.get(t.account_id);
        const toAccount = t.to_account_id
          ? accountById.get(t.to_account_id)
          : undefined;
        const accCurr = accountCurrency(account);
        const toAccCurr = accountCurrency(toAccount);
        const origCurr = t.original_currency
          ? normalizeCurrencyCode(t.original_currency)
          : accCurr;
        const showForeignPill =
          origCurr !== accCurr && t.original_amount !== undefined;
        const isEst = t.fx_status === "estimated";
        return (
          <div
            className={`transaction-row ${selected?.has(t.id) ? "is-selected" : ""}`}
            key={t.id}
          >
            {onSelect && (
              <Checkbox
                className="transaction-select"
                aria-label={`Select ${t.payee || "transaction"} on ${t.date}`}
                isDisabled={busy}
                isSelected={selected?.has(t.id) ?? false}
                onChange={() => onSelect(t.id)}
              />
            )}
            <button
              className="transaction-main"
              disabled={busy}
              onClick={() => onEdit(t)}
            >
              <span
                className={`transaction-icon ${t.type}`}
                style={
                  category
                    ? {
                        background: category.color + "15",
                        color: category.color,
                      }
                    : undefined
                }
              >
                {t.type === "transfer" ? (
                  <ArrowLeftRight size={19} />
                ) : t.type === "income" ? (
                  <ArrowDownLeft size={19} />
                ) : (
                  <ReceiptText size={19} />
                )}
              </span>
              <span className="transaction-description">
                <b>
                  {t.payee ||
                    (t.type === "transfer"
                      ? uiText("Account transfer")
                      : uiText("Transaction"))}
                </b>
                <small>
                  {t.type === "transfer"
                    ? `${account?.name} → ${toAccount?.name}`
                    : `${category?.name ?? uiText("Uncategorized")} · ${account?.name}`}
                </small>
              </span>
              <span className="transaction-value">
                {account ? (
                  <small>
                    {account.name}:{" "}
                    {concealed(balances.get(t.id)?.source ?? 0, accCurr)}{" "}
                    {uiText("balance")}{" "}
                  </small>
                ) : (
                  <small>{uiText("From a household member's account")}</small>
                )}
                {t.to_account_id &&
                  (toAccount ? (
                    <small>
                      {toAccount.name}:{" "}
                      {concealed(
                        balances.get(t.id)?.destination ?? 0,
                        toAccCurr,
                      )}{" "}
                      {uiText("balance")}{" "}
                    </small>
                  ) : (
                    <small>{uiText("To a household member's account")}</small>
                  ))}
                <b className={t.type === "income" ? "green-text" : ""}>
                  {isEst ? "≈ " : ""}
                  {t.type === "income" ? "+" : t.type === "expense" ? "−" : ""}
                  {concealed(t.amount, accCurr)}
                </b>
                {showForeignPill && (
                  <small className="tag-badge fx-pill">
                    {formatOriginalCurrencyPill(
                      t.original_amount!,
                      origCurr,
                      t.fx_rate,
                    )}
                  </small>
                )}
                <small>
                  {formatShortDate(t.date)}
                </small>
              </span>
            </button>
            {onDelete && (
              <IconButton
                icon={Trash2}
                label={`Delete ${t.payee || "transaction"}`}
                variant="text"
                size="sm"
                disabled={busy}
                className="delete"
                onClick={() => onDelete(t)}
              />
            )}
          </div>
        );
      })}
    </div>
  ) : (
    <Empty
      title={uiText("A fresh start")}
      text="Add your first transaction, or try a different month or filter."
    />
  );
}
