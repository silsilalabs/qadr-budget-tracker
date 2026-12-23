import { Badge, Button, IconButton } from "@silsilalabs/ui";
import { useSheetFocus } from "./useSheetFocus";
import { ArrowLeftRight, Pencil, Tag, Trash2, X } from "lucide-react";
import {
  formatCurrency,
  formatFxRate,
  normalizeCurrencyCode,
} from "../currency";
import {
  accountCurrency,
  money,
  today,
  type Account,
  type Category,
  type Transaction,
} from "../domain";
import { translateText as uiText } from "../i18n";
import { hexAlpha } from "./isMobileApkMode";
import { standardItemMenu, useItemActions } from "../itemActions";
import { itemMenuProps } from "../ui/ItemMenu";
import { formatShortDate as formatCompactDate } from "../dates";

export function formatShortDate(iso: string): string {
  const t = today();
  if (iso === t) return uiText("Today");
  const d = new Date(`${t}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  const yesterday = d.toISOString().slice(0, 10);
  if (iso === yesterday) return uiText("Yesterday");
  return formatCompactDate(iso, t);
}

export function formatMonthShort(ym: string): string {
  return new Date(`${ym}-01T12:00:00Z`).toLocaleDateString("en-GB", {
    month: "short",
    year: "numeric",
  });
}

function categoryGlyph(cat: Category | undefined, tx: Transaction) {
  if (tx.type === "transfer") {
    return <ArrowLeftRight size={16} style={{ color: "var(--m-trf)" }} />;
  }
  if (cat?.emoji) return <span>{cat.emoji}</span>;
  const letter = (cat?.name || tx.payee || "•").trim().charAt(0).toUpperCase();
  return (
    <span
      style={{
        fontSize: 13.5,
        fontWeight: 800,
        color: cat?.color || "var(--m-accent)",
      }}
    >
      {letter}
    </span>
  );
}

export function MobileTxCard({
  tx,
  category,
  account,
  toAccount,
  hidden,
  onSelect,
  moveUp,
  moveDown,
  showDate = true,
}: {
  tx: Transaction;
  category?: Category;
  account?: Account;
  toAccount?: Account;
  hidden: boolean;
  onSelect: (tx: Transaction) => void;
  /** Long-press menu: move earlier / later within the same day. */
  moveUp?: (() => void) | null;
  moveDown?: (() => void) | null;
  /** Off in lists already grouped under a date heading. */
  showDate?: boolean;
}) {
  const actions = useItemActions();
  const badgeBg =
    tx.type === "transfer"
      ? "var(--m-trf-soft)"
      : hexAlpha(category?.color ?? "#54245F", 0.14);

  const accCurr = accountCurrency(account);
  const origCurr = tx.original_currency
    ? normalizeCurrencyCode(tx.original_currency)
    : accCurr;
  const showForeign =
    origCurr !== accCurr && tx.original_amount !== undefined;
  const isEst = tx.fx_status === "estimated";

  const accountSubtitle =
    tx.type === "transfer"
      ? `${account?.name ?? uiText("Account")} → ${toAccount?.name ?? uiText("Account")}`
      : account?.name ?? uiText("Account");

  const sign = tx.type === "income" ? "+" : tx.type === "expense" ? "−" : "";
  const formattedAmt = hidden
    ? "••••••"
    : `${isEst ? "≈ " : ""}${sign}${money(tx.amount, accCurr)}`;
  const isSms = Boolean(tx.tags?.some((tag) => /sms/i.test(tag)));
  const isSplit = Boolean(tx.splits && tx.splits.length > 0);

  return (
    <button
      type="button"
      className="m-tx-row"
      onClick={() => onSelect(tx)}
      {...itemMenuProps(() =>
        standardItemMenu(
          actions,
          "transaction",
          tx,
          tx.payee || category?.name || uiText("Transaction"),
          { moveUp, moveDown },
        ),
      )}
    >
      <div className="m-cat-badge" style={{ background: badgeBg }} aria-hidden>
        {categoryGlyph(category, tx)}
      </div>
      <div className="m-tx-info">
        <div className="m-tx-payee">
          {tx.payee || category?.name || uiText("Transaction")}
        </div>
        <div className="m-tx-meta">
          <span>{accountSubtitle}</span>
          {showForeign && (
            <span className="m-mini-tag">
              {hidden
                ? origCurr
                : formatCurrency(tx.original_amount!, origCurr)}
            </span>
          )}
          {isEst && <span className="m-mini-tag">≈ {uiText("Est.")}</span>}
          {isSms && <span className="m-mini-tag">SMS</span>}
          {isSplit && <span className="m-mini-tag">{uiText("Split")}</span>}
        </div>
      </div>
      <div className="m-tx-right">
        <div
          className={`m-tx-amount m-num ${
            tx.type === "income"
              ? "is-income"
              : tx.type === "transfer"
                ? "is-transfer"
                : ""
          }`}
        >
          {formattedAmt}
        </div>
        {showDate && (
          <div className="m-tx-date">{formatShortDate(tx.date)}</div>
        )}
      </div>
    </button>
  );
}

export function MobileTxDetailSheet({
  tx,
  category,
  account,
  toAccount,
  hidden,
  busy,
  onClose,
  onQuickEdit,
  onFullEdit,
  onConfirmAmount,
  onDelete,
}: {
  tx: Transaction;
  category?: Category;
  account?: Account;
  toAccount?: Account;
  hidden: boolean;
  busy: boolean;
  onClose: () => void;
  onQuickEdit: (tx: Transaction) => void;
  onFullEdit: (tx: Transaction) => void;
  onConfirmAmount?: (tx: Transaction) => void;
  onDelete: (tx: Transaction) => void;
}) {
  const sheetRef = useSheetFocus(onClose);
  const badgeBg =
    tx.type === "transfer"
      ? "var(--m-trf-soft)"
      : hexAlpha(category?.color ?? "#54245F", 0.14);
  const sign = tx.type === "income" ? "+" : tx.type === "expense" ? "−" : "";
  const accCurr = accountCurrency(account);
  const toAccCurr = accountCurrency(toAccount);
  const origCurr = tx.original_currency
    ? normalizeCurrencyCode(tx.original_currency)
    : accCurr;
  const showForeign =
    origCurr !== accCurr && tx.original_amount !== undefined;
  const isEst = tx.fx_status === "estimated";
  const accountLabel =
    tx.type === "transfer"
      ? `${account?.name ?? ""} → ${toAccount?.name ?? ""}`
      : account?.name ?? "";

  return (
    <div className="m-sheet-backdrop" role="presentation" onClick={onClose}>
      <div
        className="m-sheet"
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label={uiText("Transaction details")}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="m-sheet-handle" aria-hidden />
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
            <div className="m-cat-badge" style={{ background: badgeBg }}>
              {categoryGlyph(category, tx)}
            </div>
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: 15.5,
                  fontWeight: 800,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {tx.payee || category?.name || uiText("Transaction")}
              </div>
              <div style={{ fontSize: 12, color: "var(--m-muted)" }}>
                {category?.name ?? uiText("Uncategorized")} ·{" "}
                {formatShortDate(tx.date)}
              </div>
            </div>
          </div>
          <IconButton
            icon={X}
            label={uiText("Close")}
            variant="ghost"
            size="sm"
            onClick={onClose}
          />
        </div>

        <div
          style={{
            borderRadius: 16,
            padding: 15,
            textAlign: "center",
            background: "var(--m-surface-2)",
          }}
        >
          <div
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: "var(--m-muted)",
              textTransform: "uppercase",
            }}
          >
            {tx.type} {isEst ? `· ${uiText("Estimated")}` : ""}
          </div>
          <div
            className="m-num"
            style={{
              fontSize: 26,
              fontWeight: 800,
              marginTop: 4,
              color:
                tx.type === "income"
                  ? "var(--m-accent)"
                  : tx.type === "expense"
                    ? "var(--m-exp)"
                    : "var(--m-trf)",
            }}
          >
            {hidden
              ? "••••••"
              : `${isEst ? "≈ " : ""}${sign}${money(tx.amount, accCurr)}`}
          </div>
          {showForeign && !hidden && (
            <div style={{ fontSize: 12, color: "var(--m-text-2)", marginTop: 4 }}>
              {formatCurrency(tx.original_amount!, origCurr)}
              {tx.fx_rate && tx.fx_rate > 0
                ? ` · 1 ${origCurr} = ${formatFxRate(tx.fx_rate)} ${accCurr}`
                : ""}
            </div>
          )}
          {tx.type === "transfer" &&
            tx.to_amount !== undefined &&
            toAccCurr !== accCurr &&
            !hidden && (
              <div style={{ fontSize: 12, color: "var(--m-text-2)", marginTop: 4 }}>
                → {money(tx.to_amount, toAccCurr)}
              </div>
            )}
          <div style={{ fontSize: 12, color: "var(--m-text-2)", marginTop: 4 }}>
            {accountLabel}
          </div>
          {tx.notes && (
            <div style={{ fontSize: 11.5, color: "var(--m-muted)", marginTop: 5 }}>
              {tx.notes}
            </div>
          )}
          {tx.tags && tx.tags.length > 0 && (
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                flexWrap: "wrap",
                gap: 6,
                marginTop: 8,
              }}
            >
              {tx.tags.map((tag) => (
                <Badge key={tag} tone="primary" size="sm" icon={Tag} className="m-mini-tag">
                  {tag}
                </Badge>
              ))}
            </div>
          )}
        </div>

        {isEst && onConfirmAmount && (
          <Button
            variant="primary"
            fullWidth
            disabled={busy}
            onClick={() => {
              onClose();
              onConfirmAmount(tx);
            }}
          >
            {uiText("Confirm real amount")}
          </Button>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 9 }}>
          <Button
            variant="primary"
            leadingIcon={Pencil}
            fullWidth
            disabled={busy}
            onClick={() => {
              onClose();
              if (tx.splits?.length || showForeign) onFullEdit(tx);
              else onQuickEdit(tx);
            }}
          >
            {uiText("Quick Edit")}
          </Button>
          <Button
            variant="secondary"
            fullWidth
            disabled={busy}
            onClick={() => {
              onClose();
              onFullEdit(tx);
            }}
          >
            {uiText("Full Details")}
          </Button>
        </div>

        <Button
          variant="danger"
          leadingIcon={Trash2}
          fullWidth
          disabled={busy}
          onClick={() => {
            onClose();
            onDelete(tx);
          }}
        >
          {uiText("Delete Transaction")}
        </Button>
      </div>
    </div>
  );
}
