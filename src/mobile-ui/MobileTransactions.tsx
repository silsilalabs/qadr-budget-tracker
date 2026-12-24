import { Button, Chip, EmptyState, IconButton, TextField } from "@silsilalabs/ui";
import { capturedAlertQueueLabel } from "../triageInbox";
import { compareTxNewestFirst } from "../ordering";
import { useItemActions } from "../itemActions";
import { useMemo } from "react";
import {
  ChevronLeft,
  ChevronRight,
  MessageSquareText,
  Search,
  X,
} from "lucide-react";
import {
  accountCurrency,
  money,
  reportingCurrency,
  shiftMonth,
  type Category,
  type Ledger,
  type Transaction,
} from "../domain";
import { translateText as uiText } from "../i18n";
import { convertTransactionToReporting } from "../multiCurrency";
import {
  formatMonthShort,
  formatShortDate,
  MobileTxCard,
} from "./MobileTxRow";

export function MobileTransactions({
  ledger,
  displayCategories,
  monthly,
  month,
  search,
  kindFilter,
  accountFilter,
  hidden,
  pendingAlertCount,
  onChangeMonth,
  onSearch,
  onKindFilter,
  onAccountFilter,
  onSelectTransaction,
  onOpenSmsReview,
}: {
  ledger: Ledger;
  /** Your categories plus household ones, so expenses filed under a household category show its name. */
  displayCategories?: readonly Category[];
  monthly: Transaction[];
  month: string;
  search: string;
  kindFilter: string;
  accountFilter: string;
  hidden: boolean;
  pendingAlertCount: number;
  onChangeMonth: (nextMonth: string) => void;
  onSearch: (q: string) => void;
  onKindFilter: (k: string) => void;
  onAccountFilter: (id: string) => void;
  onSelectTransaction: (tx: Transaction) => void;
  onOpenSmsReview: () => void;
}) {
  const accountsById = useMemo(
    () => new Map(ledger.accounts.map((a) => [a.id, a])),
    [ledger.accounts],
  );
  const itemActions = useItemActions();
  const categoriesById = useMemo(
    () => new Map((displayCategories ?? ledger.categories).map((c) => [c.id, c])),
    [displayCategories, ledger.categories],
  );
  const repCurr = reportingCurrency(ledger);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...monthly]
      .filter((tx) => {
        if (kindFilter === "sms") {
          if (!tx.tags?.some((tag) => /sms/i.test(tag))) return false;
        } else if (kindFilter && tx.type !== kindFilter) {
          return false;
        }
        if (
          accountFilter &&
          tx.account_id !== accountFilter &&
          tx.to_account_id !== accountFilter
        ) {
          return false;
        }
        if (q) {
          const catName = tx.category_id
            ? (categoriesById.get(tx.category_id)?.name ?? "")
            : "";
          const accName = accountsById.get(tx.account_id)?.name ?? "";
          const haystack =
            `${tx.payee} ${tx.notes} ${catName} ${accName} ${tx.original_currency ?? ""} ${(tx.tags ?? []).join(" ")}`.toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort(compareTxNewestFirst);
  }, [monthly, kindFilter, accountFilter, search, categoriesById, accountsById]);

  const groups = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const tx of filtered) {
      const list = map.get(tx.date);
      if (list) list.push(tx);
      else map.set(tx.date, [tx]);
    }
    return [...map.entries()];
  }, [filtered]);

  const selectedAccount = accountFilter
    ? accountsById.get(accountFilter)
    : undefined;
  const dayNetCurr = selectedAccount ? accountCurrency(selectedAccount) : repCurr;

  return (
    <div className="m-page">
      {/* Header */}
      <div className="m-page-head">
        <div>
          <div className="m-page-sub m-num">
            {filtered.length}{" "}
            {filtered.length === 1 ? uiText("item") : uiText("items")}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <div className="m-month-pill">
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
          {pendingAlertCount > 0 && (
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={MessageSquareText}
              className="is-warn"
              aria-label={capturedAlertQueueLabel(pendingAlertCount, uiText)}
              title={capturedAlertQueueLabel(pendingAlertCount, uiText)}
              onClick={onOpenSmsReview}
            >
              {pendingAlertCount}
            </Button>
          )}
        </div>
      </div>

      {/* Search Pill */}
      <TextField
        containerClassName="m-search-wrap"
        data-tour="apk-tx-search"
        leading={<Search size={15} aria-hidden />}
        trailing={
          search ? (
            <IconButton
              icon={X}
              label={uiText("Clear search")}
              variant="text"
              size="sm"
              className="m-search-clear"
              onClick={() => onSearch("")}
            />
          ) : undefined
        }
        type="search"
        aria-label={uiText("Search merchant, category, note…")}
        placeholder={uiText("Search merchant, category, note…")}
        value={search}
        onChange={(e) => onSearch(e.target.value)}
      />

      {/* Filter Chips */}
      <div className="m-hscroll">
        {[
          { id: "", label: uiText("All") },
          { id: "expense", label: uiText("Expenses") },
          { id: "income", label: uiText("Income") },
          { id: "transfer", label: uiText("Transfers") },
          { id: "sms", label: uiText("SMS") },
        ].map((f) => (
          <Chip
            key={f.id || "all"}
            className={`m-chip${kindFilter === f.id ? " is-active" : ""}`}
            selected={kindFilter === f.id}
            onPress={() => onKindFilter(f.id)}
          >
            {f.label}
          </Chip>
        ))}

        {selectedAccount && (
          <Chip
            selected
            onRemove={() => onAccountFilter("")}
            removeLabel={uiText("Clear account filter")}
          >
            {selectedAccount.name}
          </Chip>
        )}
      </div>

      {/* Day-Grouped Hairline Cards */}
      {groups.length === 0 ? (
        <EmptyState
          className="m-empty"
          title={uiText("No matching transactions")}
          description={
            search || kindFilter || accountFilter
              ? uiText("Try clearing a filter or switching months.")
              : uiText("Tap the + button to record a transaction.")
          }
          action={
            search || kindFilter || accountFilter ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  onSearch("");
                  onKindFilter("");
                  onAccountFilter("");
                }}
              >
                {uiText("Reset filters")}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 13 }}>
          {groups.map(([dateIso, items]) => {
            const dayNet = items.reduce((sum, tx) => {
              if (tx.type !== "income" && tx.type !== "expense") return sum;
              const accCurr = accountCurrency(accountsById.get(tx.account_id));
              const amt =
                accCurr === dayNetCurr
                  ? tx.amount
                  : convertTransactionToReporting(tx, accCurr, dayNetCurr).amount;
              return sum + (tx.type === "income" ? amt : -amt);
            }, 0);
            return (
              <div
                key={dateIso}
                style={{ display: "flex", flexDirection: "column", gap: 6 }}
              >
                <div className="m-group-head">
                  <span>{formatShortDate(dateIso)}</span>
                  {dayNet !== 0 && (
                    <span
                      className="m-num"
                      style={{
                        color: dayNet > 0 ? "var(--m-accent)" : "var(--m-muted)",
                      }}
                    >
                      {hidden
                        ? "••••"
                        : `${dayNet > 0 ? "+" : "−"}${money(Math.abs(dayNet), dayNetCurr)}`}
                    </span>
                  )}
                </div>
                <div className="m-list-card">
                  {items.map((tx, i) => (
                    <MobileTxCard
                      key={tx.id}
                      moveUp={
                        i > 0
                          ? () => itemActions.reorderTransaction(tx.id, items[i - 1].id, "after")
                          : null
                      }
                      moveDown={
                        i < items.length - 1
                          ? () => itemActions.reorderTransaction(tx.id, items[i + 1].id, "before")
                          : null
                      }
                      tx={tx}
                      category={
                        tx.category_id
                          ? categoriesById.get(tx.category_id)
                          : undefined
                      }
                      account={accountsById.get(tx.account_id)}
                      toAccount={
                        tx.to_account_id
                          ? accountsById.get(tx.to_account_id)
                          : undefined
                      }
                      hidden={hidden}
                      onSelect={onSelectTransaction}
                      showDate={false}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
