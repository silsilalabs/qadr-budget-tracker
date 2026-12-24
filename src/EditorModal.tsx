import { AccountOptions } from "./AccountOptions";
import { isReadOnlyAccount } from "./accountOptionGroups";
import { hasAccountNameConflict } from "./accountNames";
import { hasCategoryNameConflict } from "./categoryNames";
import { translateText as uiText } from "./i18n";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  Download,
  Paperclip,
  Plus,
  Split,
  Trash2,
  Unlink,
  Wand2,
  X,
} from "lucide-react";
import {
  Alert,
  Button,
  ButtonLink,
  IconButton,
  SegmentedControl,
  TextArea,
  TextField,
  Checkbox,
  FileInput,
} from "@silsilalabs/ui";
import { ColorPicker, EmojiField } from "./Appearance";
import {
  computeImpliedRate,
  convertMinor,
  formatCurrency,
  formatCurrencyInput,
  formatFxRate,
  normalizeCurrencyCode,
  parseCurrencyMinor,
  type FxSource,
  type FxStatus,
} from "./currency";
import { CurrencyPicker } from "./CurrencyPicker";
import { confirmDialog } from "./dialogStore";
import {
  accountCurrency,
  balance,
  balanceAsOfDate,
  errorMessage,
  hasBalanceAnchor,
  isIsoCalendarDate,
  money,
  NO_BALANCE_DATE,
  openingDateFor,
  today,
  validateTransaction,
  type Account,
  type AccountType,
  type Category,
  type Kind,
  type Ledger,
  type Transaction,
  type TransactionSplit,
  type TransactionRule,
} from "./domain";
import {
  collectLedgerTags,
  isReceiptPdf,
  splitRemainder,
  validateReceiptFile,
} from "./enrichment";
import { fxRateService } from "./fxRates";
import { ruleLimitConverter } from "./multiCurrency";
import { applyRules } from "./rules";
import {
  categoryShareFor,
  initialSharePart,
  shareFields,
  type SharePart,
} from "./sharedExpenses";
import { TagInput } from "./TagInput";
import { isHouseholdScope, type LedgerScope } from "./scope";
import {
  accountPeriodBreakdown,
  buildAttributionPreview,
  buildCategoryPickerGroups,
  findOwnedCategory,
  type OwnedHouseholdData,
} from "./householdWorkspaces";
import { CategoryOptions } from "./CategoryOptions";
import { attributableCategories } from "./householdImport";
import {
  buildHistoryLookup,
  findInHistory,
} from "./ledger/history";
import { CATEGORY_EMPTY_LABELS, categoryOptionLabel } from "./categoryOptions";
import { TransferSettleUp } from "./TransferSettleUp";
import { SelectField } from "./ui/SelectField";
import { isBackdropClick } from "./ui/backdropClick";
import { formatDate } from "./dates";

import { ACCOUNT_TYPES } from "./accountTypes";
export { ACCOUNT_TYPES };

const COLORS = [
  "#1d5b48",
  "#b08448",
  "#696198",
  "#619a92",
  "#b86e69",
  "#768db1",
];

export type EditorModalState =
  | { kind: "account"; item?: Account; home?: { id: string; name: string } }
  | { kind: "category"; item?: Category }
  | { kind: "transaction"; item?: Transaction }
  | null;

export interface AttributedPersonalExpenseSave {
  existing?: Transaction;
  accountId: string;
  amount: number;
  date: string;
  payee: string;
  notes: string;
  tags: string[];
  categoryId: string | null;
  householdId: string | null;
  shareAmount: number | null;
  originalAmount?: number;
  originalCurrency?: string;
  fxRate?: number;
  fxRateDate?: string | null;
  fxSource?: FxSource;
  fxStatus?: FxStatus;
  receiptFile?: File | null;
  removeReceipt?: boolean;
}

interface SplitDraftRow {
  category_id: string;
  amountText: string;
  notes: string;
}

export function Editor({
  modal,
  accountHomes = [],
  allowLoanClassification = false,
  scope = "all",
  ownedByHome = {},
  periodRange,
  onDrillDownAccount,
  onSaveAttributedExpense,
  onSaveRule,
  userId,
  ledger,
  busy,
  demo = false,
  onLoadReceiptUrl,
  onClose,
  save,
  onUnlinkOccurrence,
  transferSettleUp,
}: {
  modal: NonNullable<EditorModalState>;
  /** Households the person can add accounts to (owner or editor). */
  accountHomes?: { id: string; name: string }[];
  allowLoanClassification?: boolean;
  /** Active workspace scope so new records default to the current workspace. */
  scope?: LedgerScope;
  /** Loaded household-owned categories and capabilities by household ID. */
  ownedByHome?: Record<string, OwnedHouseholdData>;
  /** Active period range for showing Personal / Household / Total breakdown on personal cards. */
  periodRange?: { from?: string; to?: string; label: string };
  onDrillDownAccount?: (
    accountId: string,
    attributionFilter: "all" | "personal" | "household",
  ) => void;
  onSaveAttributedExpense?: (input: AttributedPersonalExpenseSave) => Promise<void>;
  /** Saves a rule ("Always put this payee in this category"); leave out to hide that option. */
  onSaveRule?: (rule: Omit<TransactionRule, "id">, id?: string) => Promise<void>;
  /** Signed-in user, to tell your own accounts from other members'. */
  userId?: string;
  ledger: Ledger;
  busy: boolean;
  demo?: boolean;
  onLoadReceiptUrl?: (txId: string, filename: string) => Promise<string>;
  onClose: () => void;
  save: (
    table: "accounts" | "categories" | "transactions",
    value: Record<string, unknown>,
    id?: string,
    options?: { receiptFile?: File | null; removeReceipt?: boolean },
  ) => Promise<void>;
  onUnlinkOccurrence: (occurrenceId: string) => void;
  /** Households a saved transfer can count toward as a settle-up. */
  transferSettleUp?: Omit<
    React.ComponentProps<typeof TransferSettleUp>,
    "tx" | "accounts" | "userId" | "busy"
  >;
}) {
  const item = modal.item;
  // A duplicate arrives as a filled-in item with no id: it is saved as new.
  const editId = item?.id || undefined;
  const txItem = modal.kind === "transaction" ? modal.item : undefined;
  const accItem = modal.kind === "account" ? modal.item : undefined;
  const [accountType, setAccountType] = useState<AccountType>(
    accItem?.type ?? "current",
  );
  const [offBudget, setOffBudget] = useState(accItem?.off_budget === true);
  const catItem = modal.kind === "category" ? modal.item : undefined;
  const [catShareHome, setCatShareHome] = useState(() =>
    catItem?.share_mode === "always" ? (catItem.share_household_id ?? "") : "",
  );
  const [catSharePercent, setCatSharePercent] = useState(() =>
    String(catItem?.share_percent ?? 100),
  );
  const [catShareAccounts, setCatShareAccounts] = useState<string[]>(
    () => catItem?.share_account_ids ?? [],
  );
  const [shareName, setShareName] = useState(
    accItem?.share_name_with_household === true,
  );
  // New accounts only: "" = mine, otherwise the household that will own it.
  const fixedHome = modal.kind === "account" && !item ? modal.home : undefined;
  const [accountHome, setAccountHome] = useState(fixedHome?.id ?? "");
  const [accountFormCurrency, setAccountFormCurrency] = useState<string>(() =>
    normalizeCurrencyCode(accItem?.currency),
  );
  const [kind, setKind] = useState<Kind>(txItem ? txItem.type : "expense"),
    [error, setError] = useState("");
  // Someone else's shared account is read-only here, so a new entry never
  // starts on one.
  const usableAccounts = ledger.accounts.filter(
    (a) => !isReadOnlyAccount(a, userId),
  );
  const defaultNewAccountId = (() => {
    if (txItem?.account_id) return txItem.account_id;
    if (isHouseholdScope(scope)) {
      const homeOwned = usableAccounts.find(
        (a) => a.household_owned && a.household_id === scope,
      );
      if (homeOwned) return homeOwned.id;
      const homeAny = usableAccounts.find((a) => a.household_id === scope);
      if (homeAny) return homeAny.id;
    } else if (scope === "me") {
      const mine = usableAccounts.find(
        (a) => !a.household_owned && (!a.user_id || !userId || a.user_id === userId),
      );
      if (mine) return mine.id;
    }
    return usableAccounts[0]?.id ?? "";
  })();
  const [accountId, setAccountId] = useState(defaultNewAccountId);
  const [toAccountId, setToAccountId] = useState(
    () => txItem?.to_account_id ?? "",
  );
  const [dateValue, setDateValue] = useState(() => txItem?.date ?? today());

  const selectedAccount = ledger.accounts.find((a) => a.id === accountId);
  const accCurr = accountCurrency(selectedAccount);
  const selectedToAccount = ledger.accounts.find((a) => a.id === toAccountId);
  const toAccCurr = accountCurrency(selectedToAccount);

  const [txCurrency, setTxCurrency] = useState<string>(() => {
    if (txItem?.original_currency) {
      return normalizeCurrencyCode(txItem.original_currency);
    }
    return accountCurrency(
      ledger.accounts.find(
        (a) => a.id === (txItem?.account_id ?? ledger.accounts[0]?.id),
      ),
    );
  });

  // A new transaction handed over from Quick add without an amount yet
  // starts with empty amount fields, like a blank editor.
  // An unsaved draft (no id) is a new transaction, whatever it carries.
  const isNewTx = !txItem?.id;
  const blankAmount =
    !txItem || (!txItem.id && !txItem.amount && !txItem.original_amount);
  const [originalAmountText, setOriginalAmountText] = useState(() => {
    if (!txItem || blankAmount) return "";
    const origCurr = normalizeCurrencyCode(txItem.original_currency ?? accCurr);
    const origAmt = txItem.original_amount ?? txItem.amount;
    return formatCurrencyInput(origAmt, origCurr);
  });
  const [amountText, setAmountText] = useState(() =>
    txItem && !blankAmount && txItem.amount
      ? formatCurrencyInput(txItem.amount, accCurr)
      : "",
  );
  const [toAmountText, setToAmountText] = useState(() => {
    if (!txItem || txItem.type !== "transfer") return "";
    if (!txItem.id && !txItem.to_amount) return "";
    const destAcc = ledger.accounts.find((a) => a.id === txItem.to_account_id);
    const destCurr = accountCurrency(destAcc);
    return formatCurrencyInput(txItem.to_amount ?? txItem.amount, destCurr);
  });
  const [fxRateText, setFxRateText] = useState(() =>
    txItem?.fx_rate && txItem.fx_rate > 0 ? formatFxRate(txItem.fx_rate) : "1",
  );
  const [fxRateDate, setFxRateDate] = useState(
    () => txItem?.fx_rate_date ?? txItem?.date ?? today(),
  );
  const [fxSource, setFxSource] = useState<FxSource>(
    () => txItem?.fx_source ?? "same_currency",
  );
  const [fxStatus, setFxStatus] = useState<FxStatus>(
    () => txItem?.fx_status ?? "exact",
  );
  const [userEditedAccountAmount, setUserEditedAccountAmount] = useState(
    () =>
      Boolean(
        txItem &&
          (txItem.id
            ? txItem.fx_status !== "estimated"
            : txItem.fx_source === "user_confirmed"),
      ),
  );
  const [userEditedToAmount, setUserEditedToAmount] = useState(
    () => Boolean(txItem?.to_amount !== undefined),
  );
  const [rateLoading, setRateLoading] = useState(false);

  const [categoryId, setCategoryId] = useState(
    txItem?.type !== "transfer" ? (txItem?.category_id ?? "") : "",
  );
  // Sharing with a household: "" = not shared.
  const [shareHousehold, setShareHousehold] = useState(
    () => txItem?.share_household_id ?? "",
  );
  const [sharePart, setSharePart] = useState<SharePart>(() =>
    initialSharePart(txItem),
  );
  const [shareText, setShareText] = useState(() =>
    txItem?.share_amount
      ? formatCurrencyInput(txItem.share_amount, accCurr)
      : "",
  );
  // Percentage behind an automatic custom share; cleared once it is typed by hand.
  const [shareAutoPercent, setShareAutoPercent] = useState<number | null>(null);
  const shareHomes = accountHomes.filter(
    (h) =>
      selectedAccount &&
      !selectedAccount.household_owned &&
      (!selectedAccount.user_id || !userId || selectedAccount.user_id === userId) &&
      selectedAccount.household_id !== h.id,
  );
  // A new expense in an "always share" category starts out shared.
  useEffect(() => {
    if (!isNewTx || kind !== "expense") return;
    const cat = ledger.categories.find((c) => c.id === categoryId);
    const auto = categoryShareFor(cat, accountId);
    if (auto && shareHomes.some((h) => h.id === auto.householdId)) {
      setShareHousehold(auto.householdId);
      setSharePart(auto.percent === 50 ? "half" : auto.percent === 100 ? "all" : "custom");
      setShareAutoPercent(
        auto.percent !== 50 && auto.percent !== 100 ? auto.percent : null,
      );
      if (auto.percent !== 50 && auto.percent !== 100) {
        const total = amountText.trim()
          ? parseCurrencyMinorSafe(amountText, accCurr)
          : 0;
        setShareText(
          total ? formatCurrencyInput(Math.round((total * auto.percent) / 100), accCurr) : "",
        );
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryId, accountId]);
  // Keep an automatic custom share in step with the amount.
  useEffect(() => {
    if (shareAutoPercent === null || sharePart !== "custom") return;
    const total = amountText.trim()
      ? parseCurrencyMinorSafe(amountText, accCurr)
      : 0;
    setShareText(
      total
        ? formatCurrencyInput(Math.round((total * shareAutoPercent) / 100), accCurr)
        : "",
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amountText, accCurr]);
  const [payee, setPayee] = useState(txItem?.payee ?? "");
  const [notes, setNotes] = useState(txItem?.notes ?? "");
  const [tags, setTags] = useState<string[]>(txItem?.tags ?? []);
  const [splits, setSplits] = useState<SplitDraftRow[]>(() =>
    (txItem?.splits ?? []).map((s) => ({
      category_id: s.category_id ?? "",
      amountText: formatCurrencyInput(s.amount, accCurr),
      notes: s.notes ?? "",
    })),
  );
  const [ruleNotice, setRuleNotice] = useState("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [removeReceipt, setRemoveReceipt] = useState(false);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string>("");
  const [receiptLoading, setReceiptLoading] = useState(false);

  const isForeign = kind !== "transfer" && txCurrency !== accCurr;
  const isCrossCurrencyTransfer =
    kind === "transfer" && Boolean(selectedToAccount) && toAccCurr !== accCurr;

  const dialog = useRef<HTMLDialogElement>(null);
  const tagSuggestions = useMemo(() => collectLedgerTags(ledger), [ledger]);
  const linkedOccurrence = useMemo(
    () =>
      txItem
        ? (ledger.recurring_occurrences ?? []).find(
            (o) => o.transaction_id === txItem.id,
          )
        : undefined,
    [txItem, ledger.recurring_occurrences],
  );
  const linkedSchedule = useMemo(
    () =>
      linkedOccurrence
        ? (ledger.recurring ?? []).find(
            (r) => r.id === linkedOccurrence.recurring_id,
          )
        : undefined,
    [linkedOccurrence, ledger.recurring],
  );
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    if (receiptFile) {
      const url = URL.createObjectURL(receiptFile);
      setReceiptPreviewUrl(url);
      return () => URL.revokeObjectURL(url);
    }
    if (!removeReceipt && txItem?.receipt) {
      if (txItem.receipt.startsWith("blob:")) {
        setReceiptPreviewUrl(txItem.receipt);
        return;
      }
      if (onLoadReceiptUrl && !demo) {
        let active = true;
        let createdUrl = "";
        setReceiptLoading(true);
        onLoadReceiptUrl(txItem.id, txItem.receipt)
          .then((url) => {
            if (!active) {
              URL.revokeObjectURL(url);
              return;
            }
            createdUrl = url;
            setReceiptPreviewUrl(url);
          })
          .catch(() => {
            if (active) setReceiptPreviewUrl("");
          })
          .finally(() => {
            if (active) setReceiptLoading(false);
          });
        return () => {
          active = false;
          if (createdUrl) URL.revokeObjectURL(createdUrl);
        };
      }
    }
    setReceiptPreviewUrl("");
  }, [
    receiptFile,
    removeReceipt,
    txItem?.id,
    txItem?.receipt,
    onLoadReceiptUrl,
    demo,
  ]);

  // Fetch live historical rate for foreign transactions or cross-currency transfers.
  useEffect(() => {
    if (modal.kind !== "transaction") return;
    if (isForeign) {
      if (
        txItem &&
        normalizeCurrencyCode(txItem.original_currency) === txCurrency &&
        txItem.date === dateValue &&
        txItem.account_id === accountId &&
        txItem.fx_rate &&
        txItem.fx_rate > 0
      ) {
        return;
      }
      let active = true;
      setRateLoading(true);
      fxRateService
        .getRate(txCurrency, accCurr, dateValue)
        .then((res) => {
          if (!active) return;
          if (res.rate !== null && res.rate > 0) {
            setFxRateText(formatFxRate(res.rate));
            setFxRateDate(res.rateDate);
            setFxSource(res.source ?? "manual_rate");
            setFxStatus(res.status);
            if (!userEditedAccountAmount && originalAmountText.trim()) {
              try {
                const origM = parseCurrencyMinor(originalAmountText, txCurrency);
                const conv = convertMinor(origM, txCurrency, accCurr, res.rate);
                setAmountText(formatCurrencyInput(conv, accCurr));
              } catch {
                // Ignore partial input.
              }
            }
          } else {
            setFxRateText("");
            setFxSource("manual_rate");
            setFxStatus("estimated");
          }
        })
        .catch(() => {
          // Keep offline fallback state.
        })
        .finally(() => {
          if (active) setRateLoading(false);
        });
      return () => {
        active = false;
      };
    }

    if (isCrossCurrencyTransfer) {
      let active = true;
      setRateLoading(true);
      fxRateService
        .getRate(accCurr, toAccCurr, dateValue)
        .then((res) => {
          if (!active) return;
          if (res.rate !== null && res.rate > 0) {
            setFxRateText(formatFxRate(res.rate));
            setFxRateDate(res.rateDate);
            setFxSource(res.source ?? "manual_rate");
            if (!userEditedToAmount && amountText.trim()) {
              try {
                const fromM = parseCurrencyMinor(amountText, accCurr);
                const toM = convertMinor(fromM, accCurr, toAccCurr, res.rate);
                setToAmountText(formatCurrencyInput(toM, toAccCurr));
              } catch {
                // Ignore partial typing.
              }
            }
          }
        })
        .catch(() => {
          // Ignore offline lookup failure.
        })
        .finally(() => {
          if (active) setRateLoading(false);
        });
      return () => {
        active = false;
      };
    }

    setRateLoading(false);
  }, [
    modal.kind,
    isForeign,
    isCrossCurrencyTransfer,
    txCurrency,
    accCurr,
    toAccCurr,
    dateValue,
    accountId,
  ]);

  const parsedParentAmount = useMemo(() => {
    try {
      const txt = isForeign ? amountText : originalAmountText || amountText;
      return txt.trim() ? parseCurrencyMinor(txt, accCurr) : 0;
    } catch {
      return 0;
    }
  }, [amountText, originalAmountText, isForeign, accCurr]);

  const parsedSplits = useMemo<TransactionSplit[]>(() => {
    return splits.map((row) => {
      let amt = 0;
      try {
        amt = row.amountText.trim()
          ? parseCurrencyMinor(row.amountText, accCurr)
          : 0;
      } catch {
        amt = -1;
      }
      return {
        category_id: row.category_id || null,
        amount: amt,
        ...(row.notes.trim() ? { notes: row.notes.trim() } : {}),
      };
    });
  }, [splits, accCurr]);

  const remainingFils = useMemo(
    () => splitRemainder(parsedParentAmount, parsedSplits),
    [parsedParentAmount, parsedSplits],
  );

  function handleApplyRules() {
    setRuleNotice("");
    const rules = ledger.rules ?? [];
    if (!rules.length) {
      setRuleNotice("No rules configured yet.");
      return;
    }
    const result = applyRules(
      rules,
      {
        type: kind,
        payee,
        notes,
        amount: parsedParentAmount,
        category_id: categoryId || null,
        tags,
      },
      {
        overwriteCategory: !categoryId,
        overwritePayee: !payee.trim(),
        toLimitCurrency: ruleLimitConverter(ledger, accountId, dateValue),
      },
    );
    if (!result.matchedRules.length) {
      setRuleNotice("No enabled rules matched.");
      return;
    }
    if (result.category_id && !categoryId) setCategoryId(result.category_id);
    if (result.payee && result.payee !== payee) setPayee(result.payee);
    setTags(result.tags);
    setRuleNotice(
      `Applied ${result.matchedRules.length} ${result.matchedRules.length === 1 ? "rule" : "rules"}: ${result.matchedRules.map((r) => r.name).join(", ")}`,
    );
  }

  function syncAccountFromOriginal(
    nextOrigText: string,
    nextCurr: string,
    nextRateText: string,
  ) {
    try {
      if (!nextOrigText.trim()) return;
      const origMinor = parseCurrencyMinor(nextOrigText, nextCurr);
      const rate = Number(nextRateText);
      if (origMinor >= 0 && Number.isFinite(rate) && rate > 0) {
        const conv = convertMinor(origMinor, nextCurr, accCurr, rate);
        setAmountText(formatCurrencyInput(conv, accCurr));
      }
    } catch {
      // Allow incomplete typing while editing.
    }
  }

  // Only sent when sharing is on or was on, so older servers keep working.
  function categoryShareFields(): Record<string, unknown> {
    const home = accountHomes.some((h) => h.id === catShareHome)
      ? catShareHome
      : "";
    if (!home) {
      return catItem?.share_mode && catItem.share_mode !== "never"
        ? { share_mode: "never", share_household_id: null }
        : {};
    }
    const pct = Math.trunc(Number(catSharePercent));
    if (!Number.isFinite(pct) || pct < 1 || pct > 100)
      throw new Error("Share between 1% and 100%.");
    return {
      share_mode: "always",
      share_household_id: home,
      share_percent: pct,
      share_account_ids: catShareAccounts.filter((id) =>
        personalAccounts.some((a) => a.id === id),
      ),
    };
  }
  // Your own accounts (not household-owned, not another member's).
  const personalAccounts = ledger.accounts.filter(
    (a) => !a.household_owned && (!a.user_id || !userId || a.user_id === userId),
  );

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const f = new FormData(e.currentTarget),
      s = (key: string) => String(f.get(key) ?? "").trim();
    try {
      if (modal.kind === "account") {
        const balanceText = s("balance");
        const asOf = s("balance_as_of") || today();
        if (balanceText && !isIsoCalendarDate(asOf))
          throw new Error("Choose a valid date for the balance.");
        const accType = s("type") as AccountType;
        const curr = normalizeCurrencyCode(accountFormCurrency);
        let creditCardFields: Record<string, number> = {
          credit_limit: 0,
          statement_day: 0,
          payment_due_day: 0,
          apr_bps: 0,
          minimum_payment: 0,
        };
        if (accType === "credit_card") {
          const limitText = s("credit_limit");
          const minPayText = s("minimum_payment");
          const stmtText = s("statement_day");
          const dueText = s("payment_due_day");
          const aprText = s("apr_pct");

          const creditLimit = limitText ? parseCurrencyMinor(limitText, curr) : 0;
          if (creditLimit < 0)
            throw new Error("Credit limit must be zero or greater.");
          const minPayment = minPayText ? parseCurrencyMinor(minPayText, curr) : 0;
          if (minPayment < 0)
            throw new Error("Minimum payment must be zero or greater.");

          let statementDay = 0;
          if (stmtText) {
            const parsed = Number(stmtText);
            if (!Number.isInteger(parsed) || parsed < 1 || parsed > 31)
              throw new Error("Statement day must be between 1 and 31.");
            statementDay = parsed;
          }

          let paymentDueDay = 0;
          if (dueText) {
            const parsed = Number(dueText);
            if (!Number.isInteger(parsed) || parsed < 1 || parsed > 31)
              throw new Error("Payment due day must be between 1 and 31.");
            paymentDueDay = parsed;
          }

          let aprBps = 0;
          if (aprText) {
            const parsed = Number(aprText);
            if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1000)
              throw new Error("APR must be between 0% and 1000%.");
            aprBps = Math.round(parsed * 100);
          }

          creditCardFields = {
            credit_limit: creditLimit,
            statement_day: statementDay,
            payment_due_day: paymentDueDay,
            apr_bps: aprBps,
            minimum_payment: minPayment,
          };
        }
        const value = {
          name: s("name"),
          type: accType,
          currency: curr,
          // No balance given: the balance is just the sum of transactions.
          opening_balance: balanceText ? parseCurrencyMinor(balanceText, curr) : 0,
          opening_date: balanceText ? openingDateFor(asOf) : NO_BALANCE_DATE,
          color: s("color"),
          emoji: s("emoji"),
          ...creditCardFields,
          // Only sent when set or changed, so saving accounts keeps working
          // on a database that does not have the column yet.
          ...(offBudget || accItem?.off_budget === true
            ? { off_budget: offBudget }
            : {}),
          ...(shareName || accItem?.share_name_with_household === true
            ? { share_name_with_household: shareName }
            : {}),
          ...(!editId && accountHome
            ? { household_id: accountHome, household_owned: true }
            : {}),
        };
        if (!value.name) throw new Error("Enter an account name.");
        if (
          hasAccountNameConflict(ledger.accounts, value.name, {
            viewerId: userId,
            accountId: editId,
            newHouseholdId: accountHome || undefined,
          })
        )
          throw new Error(uiText("An account in this space already has that name."));
        await save("accounts", value, editId);
      } else if (modal.kind === "category") {
        const value = {
          name: s("name"),
          description: s("description"),
          color: s("color"),
          emoji: s("emoji"),
          ...categoryShareFields(),
        };
        if (!value.name) throw new Error("Enter a category name.");
        if (
          hasCategoryNameConflict(ledger.categories, value.name, {
            viewerId: userId,
            categoryId: editId,
          })
        )
          throw new Error(uiText("You already have a category with that name."));
        await save("categories", value, editId);
      } else {
        const chosenAccountId = accountId || s("account_id");
        const chosenToAccountId = kind === "transfer" ? toAccountId || s("to_account_id") : null;
        const chosenDate = dateValue || s("date");
        const srcCurr = accountCurrency(
          ledger.accounts.find((a) => a.id === chosenAccountId),
        );
        const destCurr = chosenToAccountId
          ? accountCurrency(
              ledger.accounts.find((a) => a.id === chosenToAccountId),
            )
          : srcCurr;

        let txAmount: number;
        let origAmount: number;
        let origCurrency: string;
        let finalRate = 1;
        let finalRateDate = chosenDate;
        let finalSource: FxSource = "same_currency";
        let finalStatus: FxStatus = "exact";
        let toAmount: number | undefined;

        if (kind === "transfer") {
          const fromInput = amountText.trim() || originalAmountText.trim();
          if (!fromInput) throw new Error(`Enter the ${srcCurr} transfer amount.`);
          txAmount = parseCurrencyMinor(fromInput, srcCurr);
          origAmount = txAmount;
          origCurrency = srcCurr;
          if (destCurr !== srcCurr) {
            if (!toAmountText.trim()) {
              throw new Error(`Enter the receiving ${destCurr} amount.`);
            }
            toAmount = parseCurrencyMinor(toAmountText, destCurr);
            if (toAmount <= 0) {
              throw new Error("Receiving amount must be greater than zero.");
            }
            finalRate = computeImpliedRate(txAmount, srcCurr, toAmount, destCurr) || 1;
            finalSource = userEditedToAmount ? "user_confirmed" : fxSource;
            finalStatus = "exact";
          }
        } else if (txCurrency !== srcCurr) {
          if (!originalAmountText.trim()) {
            throw new Error(`Enter the ${txCurrency} amount.`);
          }
          origAmount = parseCurrencyMinor(originalAmountText, txCurrency);
          origCurrency = txCurrency;
          if (amountText.trim()) {
            txAmount = parseCurrencyMinor(amountText, srcCurr);
            if (userEditedAccountAmount && txAmount > 0) {
              finalRate =
                computeImpliedRate(origAmount, txCurrency, txAmount, srcCurr) || 1;
              finalSource = "user_confirmed";
              finalStatus = "exact";
            } else {
              const r = Number(fxRateText);
              finalRate = Number.isFinite(r) && r > 0 ? r : 1;
              finalSource = fxSource === "same_currency" ? "manual_rate" : fxSource;
              finalStatus = fxStatus;
            }
          } else {
            const r = Number(fxRateText);
            if (Number.isFinite(r) && r > 0) {
              txAmount = convertMinor(origAmount, txCurrency, srcCurr, r);
              finalRate = r;
              finalSource = fxSource === "same_currency" ? "manual_rate" : fxSource;
              finalStatus = fxStatus;
            } else {
              txAmount = 0;
              finalRate = 1;
              finalSource = "manual_rate";
              finalStatus = "estimated";
            }
          }
          finalRateDate = fxRateDate || chosenDate;
        } else {
          const input = originalAmountText.trim() || amountText.trim();
          if (!input) throw new Error(`Enter the ${srcCurr} amount.`);
          txAmount = parseCurrencyMinor(input, srcCurr);
          origAmount = txAmount;
          origCurrency = srcCurr;
        }

        const activeSplits =
          kind !== "transfer" && splits.length > 0 ? parsedSplits : [];
        const selectedOwnedCat =
          kind === "expense" && activeSplits.length === 0
            ? findOwnedCategory(categoryId, ownedByHome, ledger.categories)
            : undefined;
        const previousOwnedCat = !isNewTx && txItem?.category_id
          ? findOwnedCategory(txItem.category_id, ownedByHome, ledger.categories)
          : undefined;
        const targetAccount = ledger.accounts.find((a) => a.id === chosenAccountId);
        const isOwnedCategoryFlow =
          kind === "expense" &&
          activeSplits.length === 0 &&
          Boolean(targetAccount) &&
          Boolean(selectedOwnedCat || previousOwnedCat) &&
          Boolean(onSaveAttributedExpense);

        if (isOwnedCategoryFlow && targetAccount && onSaveAttributedExpense) {
          if (!chosenDate || !isIsoCalendarDate(chosenDate)) {
            throw new Error("Choose a valid date.");
          }
          if (!(txAmount > 0)) {
            throw new Error(`Enter a valid ${srcCurr} amount.`);
          }
          let effectiveShare: number | null = null;
          if (!targetAccount.household_owned && selectedOwnedCat?.household_id) {
            effectiveShare =
              sharePart === "all"
                ? txAmount
                : sharePart === "half"
                  ? Math.round(txAmount / 2)
                  : parseCurrencyMinor(shareText, srcCurr);
            if (!Number.isFinite(effectiveShare) || effectiveShare <= 0) {
              throw new Error("Enter the shared amount.");
            }
            if (effectiveShare > txAmount) {
              throw new Error("The shared part can't be more than the expense.");
            }
          }
          await onSaveAttributedExpense({
            existing: isNewTx ? undefined : txItem,
            accountId: chosenAccountId,
            amount: txAmount,
            date: chosenDate,
            payee: payee.trim(),
            notes: notes.trim(),
            tags,
            categoryId: categoryId || null,
            householdId: selectedOwnedCat?.household_id ?? null,
            shareAmount: effectiveShare,
            originalAmount: origAmount,
            originalCurrency: origCurrency,
            fxRate: finalRate,
            fxRateDate: finalRateDate,
            fxSource: finalSource,
            fxStatus: finalStatus,
            receiptFile,
            removeReceipt,
          });
          await rememberCategoryChoice();
          return;
        }

        const value = {
          type: kind,
          amount: txAmount,
          to_amount: toAmount ?? null,
          original_amount: origAmount,
          original_currency: origCurrency,
          fx_rate: finalRate,
          fx_rate_date: finalRateDate,
          fx_source: finalSource,
          fx_status: finalStatus,
          account_id: chosenAccountId,
          to_account_id: chosenToAccountId,
          category_id: kind === "transfer" ? null : categoryId || null,
          date: chosenDate,
          payee: payee.trim(),
          notes: notes.trim(),
          tags,
          splits: activeSplits,
          ...shareFields(
            kind === "expense" && shareHomes.some((h) => h.id === shareHousehold)
              ? shareHousehold
              : "",
            sharePart,
            txAmount,
            () => parseCurrencyMinor(shareText, srcCurr),
            Boolean(txItem?.share_household_id),
            kind === "expense" &&
              Boolean(
                categoryShareFor(
                  ledger.categories.find((c) => c.id === categoryId),
                  chosenAccountId,
                ),
              ),
            Boolean(txItem?.share_opt_out),
          ),
        };
        validateTransaction(
          { ...value, id: editId },
          ledger,
        );
        await save("transactions", value, editId, {
          receiptFile,
          removeReceipt,
        });
        await rememberCategoryChoice();
      }
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  const mayClassifyLoan =
    allowLoanClassification &&
    accItem?.id &&
    (demo || typeof accItem.is_loan === "boolean") &&
    (demo ||
      (userId && !accItem.household_owned && accItem.user_id === userId) ||
      accountHomes.some((home) => home.id === accItem.household_id));

  async function changeLoanClassification() {
    if (!accItem?.id || !mayClassifyLoan || busy) return;
    const asLoan = accItem.is_loan !== true;
    const action = uiText(asLoan ? "Move to Loans" : "Move out of Loans");
    const positive = asLoan && balance(accItem, ledger.transactions) > 0;
    const confirmed = await confirmDialog({
      title: action,
      confirmLabel: action,
      cancelLabel: uiText("Cancel"),
      message: uiText(
        positive
          ? "This account has a positive balance. It will stay positive and will not count as debt. Transactions, budget status and other settings are unchanged."
          : "This changes only the loan classification. Its balance, transactions, budget status and other settings are unchanged.",
      ),
    });
    if (!confirmed) return;
    setError("");
    try {
      // This must stay a sparse update: not an account-editor submission.
      await save("accounts", { is_loan: asLoan }, accItem.id);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  const categoryGroups = useMemo(
    () =>
      modal.kind === "transaction"
        ? buildCategoryPickerGroups({
            account: selectedAccount,
            kind,
            hasSplits: splits.length > 0,
            userId,
            legacyCategories: ledger.categories,
            households: accountHomes,
            ownedByHome,
            currentCategoryId: categoryId || txItem?.category_id,
            translate: uiText,
          })
        : [],
    [
      modal.kind,
      selectedAccount,
      kind,
      splits.length,
      userId,
      ledger.categories,
      accountHomes,
      ownedByHome,
      categoryId,
      txItem?.category_id,
    ],
  );
  function chooseCategory(nextId: string) {
    const prevOwned = findOwnedCategory(categoryId, ownedByHome, ledger.categories);
    const nextOwned = findOwnedCategory(nextId, ownedByHome, ledger.categories);
    setCategoryId(nextId);
    if (selectedAccount && !selectedAccount.household_owned) {
      if (nextOwned?.household_id) {
        setShareHousehold(nextOwned.household_id);
        setShareAutoPercent(null);
      } else if (prevOwned) {
        setShareHousehold("");
        setShareAutoPercent(null);
      }
    }
  }
  // What this payee went to before, household categories included (they're on your own transactions too).
  const categoryHistory = useMemo(
    () =>
      modal.kind === "transaction"
        ? buildHistoryLookup(
            ledger.transactions.filter((t) => t.id !== editId),
            new Set([
              ...ledger.categories.map((c) => c.id),
              ...Object.values(ownedByHome).flatMap((d) =>
                d.categories.map((c) => c.id),
              ),
            ]),
          )
        : null,
    [modal.kind, ledger.transactions, ledger.categories, ownedByHome, editId],
  );
  const pastForPayee = useMemo(
    () =>
      kind === "expense" && splits.length === 0 && payee.trim()
        ? findInHistory(categoryHistory, payee)
        : null,
    [kind, splits.length, payee, categoryHistory],
  );
  const historyHint = useMemo(() => {
    if (!pastForPayee || categoryId) return null;
    const category = categoryGroups
      .flatMap((g) => g.categories)
      .find((c) => c.id === pastForPayee.category_id);
    if (!category) return null;
    return {
      category,
      count: pastForPayee.count,
      used: Math.round(pastForPayee.share * pastForPayee.count),
    };
  }, [pastForPayee, categoryId, categoryGroups]);
  const [alwaysUse, setAlwaysUse] = useState(false);
  // The payee's own rule: same text as the payee (case aside), so updating it never changes another payee's rule.
  const ruleForPayee = useMemo(() => {
    const literal = payee.trim().toLowerCase();
    if (!literal) return undefined;
    return (ledger.rules ?? []).find(
      (r) =>
        r.match_field !== "notes" &&
        (r.match_type === "contains" || r.match_type === "exact") &&
        r.pattern.trim().toLowerCase() === literal,
    );
  }, [ledger.rules, payee]);
  const canAlwaysUse =
    Boolean(onSaveRule) &&
    modal.kind === "transaction" &&
    kind === "expense" &&
    splits.length === 0 &&
    Boolean(payee.trim()) &&
    Boolean(categoryId) &&
    // Your own categories, or a household one you can send your personal expenses to.
    (ledger.categories.some((c) => c.id === categoryId && !c.household_owned) ||
      (Boolean(selectedAccount) &&
        !selectedAccount?.household_owned &&
        attributableCategories(ownedByHome).some((c) => c.id === categoryId))) &&
    !(ruleForPayee?.enabled && ruleForPayee.set_category_id === categoryId) &&
    (isNewTx
      ? Boolean(pastForPayee && pastForPayee.category_id !== categoryId)
      : categoryId !== (txItem?.category_id ?? ""));

  /** "Always put this payee in this category": updates the payee's own rule, or adds one. */
  async function rememberCategoryChoice() {
    if (!alwaysUse || !canAlwaysUse || !onSaveRule) return;
    const pattern = payee.trim().slice(0, 200);
    try {
      await onSaveRule(
        {
          name: ruleForPayee?.name ?? `Always: ${pattern}`.slice(0, 80),
          enabled: true,
          priority: ruleForPayee?.priority ?? 100,
          match_field: ruleForPayee?.match_field ?? "payee",
          match_type: ruleForPayee?.match_type ?? "contains",
          pattern: ruleForPayee?.pattern ?? pattern,
          set_category_id: categoryId,
          set_payee: ruleForPayee?.set_payee ?? "",
          add_tags: ruleForPayee?.add_tags ?? [],
          min_amount: ruleForPayee?.min_amount ?? null,
          max_amount: ruleForPayee?.max_amount ?? null,
        },
        ruleForPayee?.id,
      );
    } catch (e) {
      // The transaction is already saved; a failed rule only loses the shortcut.
      console.warn("Could not save the category rule", e);
    }
  }

  const selectedOwnedCategory = useMemo(
    () =>
      modal.kind === "transaction" && kind === "expense" && splits.length === 0
        ? findOwnedCategory(categoryId, ownedByHome, ledger.categories)
        : undefined,
    [modal.kind, kind, splits.length, categoryId, ownedByHome, ledger.categories],
  );
  const previousOwnedCategory = useMemo(
    () =>
      modal.kind === "transaction" && !isNewTx && txItem?.category_id
        ? findOwnedCategory(txItem.category_id, ownedByHome, ledger.categories)
        : undefined,
    [modal.kind, isNewTx, txItem?.category_id, ownedByHome, ledger.categories],
  );
  const attributionPreview = useMemo(
    () =>
      buildAttributionPreview(
        selectedOwnedCategory,
        selectedAccount,
        accountHomes,
      ),
    [selectedOwnedCategory, selectedAccount, accountHomes],
  );
  const removingHouseholdAttribution = Boolean(
    modal.kind === "transaction" &&
      txItem &&
      previousOwnedCategory &&
      !selectedOwnedCategory &&
      selectedAccount &&
      !selectedAccount.household_owned,
  );
  const accountBreakdown = useMemo(
    () =>
      modal.kind === "account" && accItem?.id && !accItem.household_owned
        ? accountPeriodBreakdown(accItem, ledger.transactions, periodRange)
        : null,
    [modal.kind, accItem, ledger.transactions, periodRange],
  );

  return (
    <dialog
      ref={dialog}
      className="modal record-editor-modal"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (isBackdropClick(e)) onClose();
      }}
      aria-labelledby="modal-title"
    >
      <div className="modal-head">
        <div>
          <span className="eyebrow">{uiText("MAKE IT YOURS")}</span>
          <h2 id="modal-title">
            {editId ? uiText("Edit") : uiText("Add")} {modal.kind}
          </h2>
        </div>
        <IconButton
          icon={X}
          variant="ghost"
          size="sm"
          disabled={busy}
          label={uiText("Close dialog")}
          onClick={onClose}
        />
      </div>
      <form onSubmit={submit}>
        {modal.kind === "transaction" ? (
          <>
            {ledger.accounts.length === 0 && (
              <div className="notice">
                {" "}
                {uiText(
                  "Create an account first to start adding transactions.",
                )}{" "}
              </div>
            )}
            {linkedOccurrence && (
              <div className="notice linked-banner">
                <span>
                  {" "}
                  {uiText("Linked to")}{" "}
                  <b>{linkedSchedule?.name ?? "recurring schedule"}</b> (
                  {formatDate(linkedOccurrence.occurrence_date)})
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  type="button"
                  disabled={busy}
                  onClick={() => onUnlinkOccurrence(linkedOccurrence.id)}
                >
                  <Unlink size={13} /> {uiText("Unlink")}{" "}
                </Button>
              </div>
            )}
            <SegmentedControl
              fullWidth
              className="type-switch"
              aria-label={uiText("Type")}
              value={kind}
              onChange={setKind}
              options={(["expense", "income", "transfer"] as const).map((k) => ({
                value: k,
                label: k,
                icon: k === "expense" ? ArrowUpRight : k === "income" ? ArrowDownLeft : ArrowLeftRight,
                disabled: Boolean(linkedSchedule && k !== linkedSchedule.type),
              }))}
            />
            {kind === "transfer" ? (
              <div className="form-row">
                <TextField
                  label={<>{uiText("Amount")} ({accCurr})</>}
                  name="amount"
                  autoFocus
                  required
                  inputMode="decimal"
                  placeholder={formatCurrencyInput(0, accCurr)}
                  value={amountText}
                  onChange={(e) => {
                    const next = e.target.value;
                    setAmountText(next);
                    setOriginalAmountText(next);
                    if (isCrossCurrencyTransfer && !userEditedToAmount) {
                      const r = Number(fxRateText);
                      if (next.trim() && Number.isFinite(r) && r > 0) {
                        try {
                          const fromM = parseCurrencyMinor(next, accCurr);
                          setToAmountText(
                            formatCurrencyInput(
                              convertMinor(fromM, accCurr, toAccCurr, r),
                              toAccCurr,
                            ),
                          );
                        } catch {
                          // Ignore partial input.
                        }
                      }
                    }
                  }}
                />
                {isCrossCurrencyTransfer && (
                  <TextField
                    label={<>{uiText("Receiving amount")} ({toAccCurr})</>}
                    name="to_amount"
                    required
                    inputMode="decimal"
                    placeholder={formatCurrencyInput(0, toAccCurr)}
                    value={toAmountText}
                    onChange={(e) => {
                      setToAmountText(e.target.value);
                      setUserEditedToAmount(true);
                    }}
                  />
                )}
              </div>
            ) : (
              <div className="form-row">
                <div style={{ flex: 2 }}>
                  <TextField
                    label={<>{uiText("Amount")} ({txCurrency})</>}
                    name="original_amount"
                    autoFocus
                    required
                    inputMode="decimal"
                    placeholder={formatCurrencyInput(0, txCurrency)}
                    value={originalAmountText}
                    onChange={(e) => {
                    const next = e.target.value;
                    setOriginalAmountText(next);
                    if (!isForeign) {
                      setAmountText(next);
                    } else if (!userEditedAccountAmount) {
                      syncAccountFromOriginal(next, txCurrency, fxRateText);
                    }
                  }}
                  />
                </div>
                <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "6px" }}>
                  <span className="field-label">{uiText("Currency")}</span>
                  <CurrencyPicker
                    value={txCurrency}
                    compact
                    disabled={busy}
                    onChange={(nextCurr) => {
                      setTxCurrency(nextCurr);
                      setUserEditedAccountAmount(false);
                      if (nextCurr === accCurr) {
                        setAmountText(originalAmountText);
                        setFxRateText("1");
                        setFxSource("same_currency");
                        setFxStatus("exact");
                      }
                    }}
                  />
                </div>
              </div>
            )}
            {isCrossCurrencyTransfer && (
              <p className="form-hint">
                {rateLoading
                  ? uiText("Fetching exchange rate…")
                  : (() => {
                      try {
                        const fm = parseCurrencyMinor(amountText, accCurr);
                        const tm = parseCurrencyMinor(toAmountText, toAccCurr);
                        if (fm > 0 && tm > 0) {
                          const implied = computeImpliedRate(fm, accCurr, tm, toAccCurr);
                          return `Cross-currency transfer · 1 ${accCurr} = ${formatFxRate(implied)} ${toAccCurr}`;
                        }
                      } catch {
                        // Ignore partial input.
                      }
                      return fxRateText
                        ? `Cross-currency transfer · Est. 1 ${accCurr} = ${fxRateText} ${toAccCurr}`
                        : "Cross-currency transfer between accounts in different currencies.";
                    })()}
              </p>
            )}
            {isForeign && (
              <div className="enrichment-section">
                <div className="enrichment-section-head">
                  <span className="field-label">
                    {uiText("Charged to account")} ({accCurr})
                  </span>
                  <span className="muted small">
                    {rateLoading
                      ? uiText("Fetching rate…")
                      : fxStatus === "estimated"
                        ? `≈ ${uiText("Estimated")} (${formatDate(fxRateDate || dateValue)})`
                        : uiText("Confirmed")}
                  </span>
                </div>
                <div className="form-row">
                  <TextField
                    label={<>{accCurr} {uiText("Amount")}</>}
                    name="amount"
                    inputMode="decimal"
                    placeholder={formatCurrencyInput(0, accCurr)}
                    value={amountText}
                    disabled={busy}
                    onChange={(e) => {
                      const nextAmt = e.target.value;
                      setAmountText(nextAmt);
                      setUserEditedAccountAmount(true);
                      try {
                        const origM = parseCurrencyMinor(originalAmountText, txCurrency);
                        const accM = parseCurrencyMinor(nextAmt, accCurr);
                        if (origM > 0 && accM > 0) {
                          setFxRateText(
                            formatFxRate(
                              computeImpliedRate(origM, txCurrency, accM, accCurr),
                            ),
                          );
                          setFxSource("user_confirmed");
                          setFxStatus("exact");
                        }
                      } catch {
                        // Ignore partial input.
                      }
                    }}
                  />
                  <TextField
                    label={<>1 {txCurrency} = {accCurr}</>}
                    name="fx_rate"
                    inputMode="decimal"
                    value={fxRateText}
                    disabled={busy}
                    onChange={(e) => {
                      const nextRate = e.target.value;
                      setFxRateText(nextRate);
                      setUserEditedAccountAmount(false);
                      setFxSource("manual_rate");
                      syncAccountFromOriginal(
                        originalAmountText,
                        txCurrency,
                        nextRate,
                      );
                    }}
                  />
                </div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "8px",
                    marginTop: "4px",
                  }}
                >
                  <p className="form-hint" style={{ margin: 0 }}>
                    {fxStatus === "estimated"
                      ? `Approximate rate for ${fxRateDate || dateValue}. Edit ${accCurr} amount to confirm.`
                      : `Confirmed in ${accCurr}.`}
                  </p>
                  {fxStatus === "estimated" && amountText.trim() && (
                    <Button
                      variant="secondary"
                      size="sm"
                      type="button"
                      onClick={() => {
                        setFxSource("user_confirmed");
                        setFxStatus("exact");
                        setUserEditedAccountAmount(true);
                      }}
                    >
                      {uiText("Looks right")}
                    </Button>
                  )}
                </div>
              </div>
            )}
            <div className="form-row">
              <SelectField
                label={kind === "transfer" ? uiText("From account") : uiText("Account")}
                name="account_id"
                required
                value={accountId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  const prevAccCurr = accCurr;
                  setAccountId(nextId);
                  const acc = ledger.accounts.find((a) => a.id === nextId);
                  const nextAccCurr = accountCurrency(acc);
                  if (isNewTx && txCurrency === prevAccCurr) {
                    setTxCurrency(nextAccCurr);
                  }
                  setUserEditedAccountAmount(false);
                }}
              >
                <AccountOptions accounts={ledger.accounts} keep={txItem ? accountId : null} />
              </SelectField>
              {kind === "transfer" ? (
                <SelectField
                  label={uiText("To account")}
                  name="to_account_id"
                  required
                  value={toAccountId}
                  onChange={(e) => {
                    setToAccountId(e.target.value);
                    setUserEditedToAmount(false);
                  }}
                >
                  <option value="" disabled>
                    {uiText("Choose account")}
                  </option>
                  <AccountOptions accounts={ledger.accounts} keep={txItem ? toAccountId : null} />
                </SelectField>
              ) : (
                <SelectField
                  label={uiText("Category")}
                  key={kind}
                  name="category_id"
                  value={categoryId}
                  disabled={
                    splits.length > 0 ||
                    (selectedAccount?.household_owned === true &&
                      ledger.categories.some((c) => c.id === categoryId && c.household_owned))
                  }
                  onChange={(e) => chooseCategory(e.target.value)}
                >
                  <option value="">
                    {splits.length > 0
                      ? uiText("Split across categories")
                      : uiText(CATEGORY_EMPTY_LABELS.none)}
                  </option>
                  <CategoryOptions groups={categoryGroups} />
                </SelectField>
              )}
            </div>
            {historyHint && (
              <div className="enrichment-rule-bar">
                <Button
                  variant="secondary"
                  size="sm"
                  type="button"
                  disabled={busy}
                  onClick={() => chooseCategory(historyHint.category.id)}
                >
                  <Wand2 size={14} /> {uiText("Use {category}").replace("{category}", categoryOptionLabel(historyHint.category))}
                </Button>
                <span className="muted small">
                  {uiText(
                    historyHint.count === 1
                      ? "You used it last time for this payee"
                      : "You used it {count} of the last {total} times for this payee",
                  )
                    .replace("{count}", String(historyHint.used))
                    .replace("{total}", String(historyHint.count))}
                </span>
              </div>
            )}
            {canAlwaysUse && (
              <Checkbox
                isSelected={alwaysUse}
                onChange={setAlwaysUse}
                label={uiText("Always put “{payee}” in this category").replace("{payee}", payee.trim().slice(0, 60))}
                description={uiText("Saves a rule. New imports and captured SMS from this payee get this category. You can change it in Rules.")}
              />
            )}
            {attributionPreview && (
              <div className="attribution-preview" role="status">
                <strong>
                  {uiText("Shared with")} {attributionPreview.householdName} · {attributionPreview.categoryName}
                </strong>
                <p>
                  {uiText("Stays on")} {attributionPreview.accountName}.{" "}
                  {uiText("Counts once toward this household's budget and is excluded from your personal spending.")}
                </p>
                <p className="muted small">
                  {attributionPreview.showsCardName
                    ? uiText("Household members see only the date, payee, shared amount, category, and this card's name. Never your balance, notes, or other transactions.")
                    : uiText("Household members see only the date, payee, shared amount, and category. Your card name, balance, notes, and other transactions stay private.")}
                </p>
              </div>
            )}
            {removingHouseholdAttribution && (
              <div className="attribution-preview" role="status">
                <strong>{uiText("Moving back to your personal workspace")}</strong>
                <p className="muted small">
                  {uiText("This charge stays on your card and will be removed from the household budget and shared expenses without duplicating the transaction.")}
                </p>
              </div>
            )}
            <TextField
              label={uiText("Date")}
              required
              name="date"
              type="date"
              value={dateValue}
              onChange={(e) => setDateValue(e.target.value)}
            />
            <TextField
              label={kind === "transfer" ? uiText("Description") : uiText("Payee / description")}
              name="payee"
              maxLength={160}
              value={payee}
              onChange={(e) => setPayee(e.target.value)}
              placeholder={
                kind === "income"
                  ? "e.g. Monthly salary"
                  : kind === "transfer"
                    ? "e.g. Moving to savings"
                    : "e.g. Spinneys"
              }
            />
            {kind === "expense" && shareHomes.length > 0 && (
              <div className="field-block">
                <span className="field-label">{uiText("Share with household")}</span>
                <SegmentedControl
                  fullWidth
                  aria-label={uiText("Share with household")}
                  value={shareHousehold}
                  onChange={(id) => {
                    setShareHousehold(id);
                    if (!id) {
                      if (selectedOwnedCategory) setCategoryId("");
                    } else if (selectedOwnedCategory && selectedOwnedCategory.household_id !== id) {
                      setCategoryId("");
                    }
                  }}
                  options={[
                    { value: "", label: uiText("Just me") },
                    ...shareHomes.map((h) => ({ value: h.id, label: h.name })),
                  ]}
                />
                {shareHousehold && (
                  <div className="share-part-row">
                    <SegmentedControl
                      aria-label={uiText("How much")}
                      value={sharePart}
                      onChange={setSharePart}
                      options={(["all", "half", "custom"] as const).map((part) => ({
                        value: part,
                        label: uiText(part === "all" ? "All" : part === "half" ? "Half" : "Custom"),
                      }))}
                    />
                    {sharePart === "custom" && (
                      <TextField
                        aria-label={uiText("Shared amount")}
                        inputMode="decimal"
                        value={shareText}
                        onChange={(e) => {
                        setShareAutoPercent(null);
                        setShareText(e.target.value);
                      }}
                        placeholder={accCurr}
                      />
                    )}
                  </div>
                )}
                {!attributionPreview && (
                  <p className="form-hint">
                    {shareHousehold
                      ? uiText("The household sees the date, payee, shared amount and category. Not this account, unless you turn on its name in the account settings.")
                      : uiText("Only you see this expense.")}
                  </p>
                )}
              </div>
            )}
            <TextArea
              label={uiText("Notes")}
              optional
              name="notes"
              maxLength={1000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={uiText("Anything you’d like to remember")}
            />
            {kind !== "transfer" && (ledger.rules?.length ?? 0) > 0 && (
              <div className="enrichment-rule-bar">
                <Button
                  variant="secondary"
                  size="sm"
                  type="button"
                  disabled={busy}
                  onClick={handleApplyRules}
                >
                  <Wand2 size={14} /> {uiText("Apply rules")}{" "}
                </Button>
                {ruleNotice && (
                  <span className="muted small">{ruleNotice}</span>
                )}
              </div>
            )}
            <div className="field-block">
              <span className="field-label">
                {" "}
                {uiText("Tags")}{" "}
                <span className="muted">{uiText("Optional")}</span>
              </span>
              <TagInput
                tags={tags}
                onChange={setTags}
                suggestions={tagSuggestions}
                disabled={busy}
              />
            </div>
            {kind !== "transfer" && (
              <div className="enrichment-section">
                <div className="enrichment-section-head">
                  <span className="field-label">
                    <Split size={14} /> {uiText("Split transaction")}{" "}
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    type="button"
                    disabled={busy || Boolean(selectedOwnedCategory)}
                    onClick={() => {
                      if (splits.length === 0) {
                        const half = Math.floor(parsedParentAmount / 2);
                        const rem = parsedParentAmount - half;
                        setSplits([
                          {
                            category_id: categoryId,
                            amountText:
                              parsedParentAmount > 0
                                ? formatCurrencyInput(half, accCurr)
                                : "",
                            notes: "",
                          },
                          {
                            category_id: "",
                            amountText:
                              parsedParentAmount > 0
                                ? formatCurrencyInput(rem, accCurr)
                                : "",
                            notes: "",
                          },
                        ]);
                      } else {
                        setSplits((rows) => [
                          ...rows,
                          {
                            category_id: "",
                            amountText:
                              remainingFils > 0
                                ? formatCurrencyInput(remainingFils, accCurr)
                                : "",
                            notes: "",
                          },
                        ]);
                      }
                    }}
                  >
                    <Plus size={13} />{" "}
                    {splits.length === 0
                      ? uiText("Split across categories")
                      : uiText("Add split")}
                  </Button>
                </div>
                {selectedOwnedCategory && (
                  <p className="form-hint">
                    {uiText("Split transactions can't use household-owned categories yet. Choose a personal category to split, or use All / Half / Custom above.")}
                  </p>
                )}
                {splits.length > 0 && (
                  <div className="splits-list">
                    {splits.map((row, idx) => (
                      <div className="split-row" key={idx}>
                        <SelectField
                          aria-label={`Split ${idx + 1} category`}
                          value={row.category_id}
                          onChange={(e) =>
                            setSplits((rows) =>
                              rows.map((r, i) =>
                                i === idx
                                  ? { ...r, category_id: e.target.value }
                                  : r,
                              ),
                            )
                          }
                        >
                          <option value="">{uiText(CATEGORY_EMPTY_LABELS.none)}</option>
                          <CategoryOptions categories={ledger.categories} />
                        </SelectField>
                        <TextField
                          aria-label={`Split ${idx + 1} amount`}
                          inputMode="decimal"
                          placeholder={formatCurrencyInput(0, accCurr)}
                          value={row.amountText}
                          onChange={(e) =>
                          setSplits((rows) =>
                            rows.map((r, i) =>
                              i === idx
                                ? { ...r, amountText: e.target.value }
                                : r,
                            ),
                          )
                        }
                        />
                        <TextField
                          aria-label={`Split ${idx + 1} notes`}
                          maxLength={200}
                          placeholder={uiText("Note")}
                          value={row.notes}
                          onChange={(e) =>
                          setSplits((rows) =>
                            rows.map((r, i) =>
                              i === idx ? { ...r, notes: e.target.value } : r,
                            ),
                          )
                        }
                        />
                        <IconButton
                          icon={Trash2}
                          label={`Remove split ${idx + 1}`}
                          variant="text"
                          size="sm"
                          className="delete"
                          type="button"
                          onClick={() =>
                            setSplits((rows) =>
                              rows.filter((_, i) => i !== idx),
                            )
                          }
                        />
                      </div>
                    ))}
                    <div className="splits-footer">
                      <span
                        className={`small ${remainingFils === 0 ? "muted" : "error-text"}`}
                      >
                        {remainingFils === 0
                          ? uiText("Splits balanced")
                          : `Remaining: ${money(remainingFils, accCurr)}`}
                      </span>
                      {remainingFils !== 0 && splits.length > 0 && (
                        <Button
                          variant="text"
                          size="sm"
                          type="button"
                          onClick={() => {
                            const lastIdx = splits.length - 1;
                            const currentLast =
                              parsedSplits[lastIdx]?.amount > 0
                                ? parsedSplits[lastIdx].amount
                                : 0;
                            const nextLast = currentLast + remainingFils;
                            if (nextLast > 0) {
                              setSplits((rows) =>
                                rows.map((r, i) =>
                                  i === lastIdx
                                    ? {
                                        ...r,
                                        amountText: formatCurrencyInput(nextLast, accCurr),
                                      }
                                    : r,
                                ),
                              );
                            }
                          }}
                        >
                          {uiText("Fill remainder on last line")}
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
            <div className="enrichment-section">
              <div className="enrichment-section-head">
                <span className="field-label">
                  <Paperclip size={14} /> {uiText("Receipt")}{" "}
                  <span className="muted">
                    {uiText("JPEG, PNG, WebP, PDF · max 5 MB")}
                  </span>
                </span>
              </div>
              <FileInput
                aria-label={uiText("Receipt")}
                accept="image/jpeg,image/png,image/webp,application/pdf"
                disabled={busy}
                value={receiptFile}
                onChange={(file) => {
                  if (!file) {
                    setReceiptFile(null);
                    return;
                  }
                  try {
                    validateReceiptFile(file);
                    setError("");
                    setReceiptFile(file);
                    setRemoveReceipt(false);
                  } catch (err) {
                    setError(errorMessage(err));
                  }
                }}
              />
              {receiptLoading && (
                <p className="muted small">
                  {uiText("Loading receipt preview…")}
                </p>
              )}
              {(receiptFile || (!removeReceipt && txItem?.receipt)) && (
                <div className="receipt-preview-box">
                  {receiptPreviewUrl &&
                  !isReceiptPdf(receiptFile?.name ?? txItem?.receipt ?? "") ? (
                    <img
                      src={receiptPreviewUrl}
                      alt={uiText("Receipt preview")}
                      className="receipt-thumb"
                    />
                  ) : (
                    <span className="muted small">
                      {receiptFile?.name ?? txItem?.receipt}
                    </span>
                  )}
                  <div className="receipt-actions">
                    {receiptPreviewUrl && (
                      <ButtonLink
                        variant="secondary"
                        size="sm"
                        href={receiptPreviewUrl}
                        download={
                          receiptFile?.name ?? txItem?.receipt ?? "receipt"
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        leadingIcon={Download}
                      >
                        {uiText("Open / Download")}
                      </ButtonLink>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      className="danger-outline"
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setReceiptFile(null);
                        setRemoveReceipt(true);
                        setReceiptPreviewUrl("");
                      }}
                    >
                      <Trash2 size={13} /> {uiText("Remove")}{" "}
                    </Button>
                  </div>
                  {demo && (
                    <small className="muted">
                      {" "}
                      {uiText(
                        "Demo mode: receipt stays in browser memory for this session.",
                      )}{" "}
                    </small>
                  )}
                </div>
              )}
            </div>
            {kind === "transfer" && (
              <p className="form-hint">
                {" "}
                {uiText(
                  "Both accounts update together. Transfers are excluded from income and expenses.",
                )}{" "}
              </p>
            )}
            {kind === "transfer" &&
              txItem?.id &&
              txItem.type === "transfer" &&
              transferSettleUp && (
                <TransferSettleUp
                  tx={txItem}
                  accounts={ledger.accounts}
                  userId={userId}
                  busy={busy}
                  {...transferSettleUp}
                />
              )}
          </>
        ) : modal.kind === "account" ? (
          <>
            <TextField
              label={uiText("Account name")}
              required
              autoFocus
              name="name"
              maxLength={80}
              defaultValue={modal.item?.name}
              placeholder={uiText("e.g. My everyday account")}
            />
            <div className="form-row">
              <SelectField
                label={uiText("Account type")}
                name="type"
                value={accountType}
                onChange={(e) =>
                  setAccountType(e.target.value as AccountType)
                }
              >
                {Object.entries(ACCOUNT_TYPES).map(([value, label]) => (
                  <option value={value} key={value}>
                    {uiText(label)}
                  </option>
                ))}
              </SelectField>
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <span className="field-label">{uiText("Currency")}</span>
                <CurrencyPicker
                  name="currency"
                  value={accountFormCurrency}
                  disabled={busy}
                  onChange={setAccountFormCurrency}
                />
              </div>
            </div>
            <p className="form-hint">
              Balances for this account are stored in {accountFormCurrency}.
              Dashboard totals and reports convert into your main currency.
            </p>
            <div className="form-row">
              <TextField
                label={<>{uiText("Balance")} ({accountFormCurrency})</>}
                optional
                inputMode="decimal"
                name="balance"
                placeholder={formatCurrencyInput(0, accountFormCurrency)}
                defaultValue={
                  modal.item && hasBalanceAnchor(modal.item)
                    ? formatCurrencyInput(
                        modal.item.opening_balance,
                        accountFormCurrency,
                      )
                    : ""
                }
              />
              <TextField
                label={uiText("As of end of")}
                name="balance_as_of"
                type="date"
                defaultValue={
                  modal.item && hasBalanceAnchor(modal.item)
                    ? balanceAsOfDate(modal.item)
                    : today()
                }
              />
            </div>
            <p className="form-hint">
              {uiText(
                "Enter what your bank shows at the end of a day. Transactions after that day are added to it. Earlier ones are already part of it, so you can add past transactions at any time without changing this balance. Leave it blank to just add up your transactions. Use a negative balance for credit card debt or an overdraft.",
              )}{" "}
              {modal.item?.id && (
                <>
                  {uiText("The app currently shows")}{" "}
                  {money(
                    balance(modal.item, ledger.transactions),
                    accountCurrency(modal.item),
                  )}{" "}
                  {uiText("for this account.")}
                </>
              )}
            </p>
            {accountBreakdown && (accountHomes.length > 0 || accountBreakdown.household > 0) && accItem && (
              <section
                className="account-spending-breakdown"
                aria-label={uiText("Spending breakdown")}
              >
                <div className="enrichment-section-head">
                  <span className="field-label">
                    {uiText("Spending breakdown")}
                    {periodRange?.label ? ` · ${periodRange.label}` : ""}
                  </span>
                </div>
                <div className="account-breakdown-grid">
                  <div className="account-breakdown-cell">
                    <span className="muted small">{uiText("Personal")}</span>
                    <strong className="num">
                      {money(accountBreakdown.personal, accountCurrency(accItem))}
                    </strong>
                  </div>
                  <div className="account-breakdown-cell">
                    <span className="muted small">{uiText("Household")}</span>
                    <strong className="num">
                      {money(accountBreakdown.household, accountCurrency(accItem))}
                    </strong>
                  </div>
                  <div className="account-breakdown-cell">
                    <span className="muted small">{uiText("Total")}</span>
                    <strong className="num">
                      {money(accountBreakdown.total, accountCurrency(accItem))}
                    </strong>
                  </div>
                </div>
                {accountBreakdown.byHousehold.length > 0 && (
                  <p className="form-hint">
                    {accountBreakdown.byHousehold
                      .map((entry) => {
                        const name =
                          accountHomes.find((h) => h.id === entry.householdId)?.name ??
                          uiText("Household");
                        return `${name}: ${money(entry.amount, accountCurrency(accItem))}`;
                      })
                      .join(" · ")}
                  </p>
                )}
                {onDrillDownAccount && (
                  <div className="household-card-actions">
                    <Button
                      variant="secondary"
                      size="sm"
                      type="button"
                      onClick={() => {
                        onClose();
                        onDrillDownAccount(accItem.id, "personal");
                      }}
                    >
                      {uiText("Personal")} ({accountBreakdown.personalCount})
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      type="button"
                      onClick={() => {
                        onClose();
                        onDrillDownAccount(accItem.id, "household");
                      }}
                    >
                      {uiText("Household")} ({accountBreakdown.householdCount})
                    </Button>
                    <Button
                      variant="text"
                      type="button"
                      onClick={() => {
                        onClose();
                        onDrillDownAccount(accItem.id, "all");
                      }}
                    >
                      {uiText("All activity")} ({accountBreakdown.totalCount})
                    </Button>
                  </div>
                )}
              </section>
            )}
            {fixedHome && (
              <p>{uiText("Owned by")} <strong>{fixedHome.name}</strong></p>
            )}
            {!editId && !fixedHome && accountHomes.length > 0 && (
              <div className="field-block">
                <span className="field-label">{uiText("Belongs to")}</span>
                <SegmentedControl
                  fullWidth
                  aria-label={uiText("Belongs to")}
                  value={accountHome}
                  onChange={setAccountHome}
                  options={[
                    { value: "", label: uiText("Just me") },
                    ...accountHomes.map((h) => ({ value: h.id, label: h.name })),
                  ]}
                />
                <p className="form-hint">
                  {accountHome
                    ? uiText(
                        "A household account: every member can see it, owners and editors can use it, and it stays with the household if you leave.",
                      )
                    : uiText(
                        "Private to you. You can share it with a household later.",
                      )}
                </p>
              </div>
            )}
            {accItem?.household_owned && (
              <p className="form-hint">
                {uiText(
                  "This account belongs to the household. It stays with the household if you leave.",
                )}
              </p>
            )}
            {accountHomes.length > 0 &&
              !accItem?.household_owned &&
              !accountHome && (
                <div className="field-block">
                  <span className="field-label">
                    {uiText("On shared expenses")}
                  </span>
                  <SegmentedControl
                    fullWidth
                    aria-label={uiText("On shared expenses")}
                    value={shareName ? "show" : "hide"}
                    onChange={(v) => setShareName(v === "show")}
                    options={[
                      { value: "hide", label: uiText("Hide this account") },
                      { value: "show", label: uiText("Show its name") },
                    ]}
                  />
                  <p className="form-hint">
                    {shareName
                      ? uiText(
                          "Expenses you share from this account show its name, so the household can see which account paid. Its balance and other transactions stay private.",
                        )
                      : uiText(
                          "Expenses you share from this account show as paid from a personal account.",
                        )}
                  </p>
                </div>
              )}
            <div className="field-block">
              <span className="field-label">{uiText("Budget")}</span>
              <SegmentedControl
                fullWidth
                aria-label={uiText("Budget")}
                value={offBudget ? "off" : "on"}
                onChange={(v) => setOffBudget(v === "off")}
                options={[
                  { value: "on", label: uiText("On budget") },
                  { value: "off", label: uiText("Off budget") },
                ]}
              />
              <p className="form-hint">
                {offBudget
                  ? uiText(
                      "Off-budget accounts keep their balance and history but are left out of net worth, income and expense totals, spending, budgets and reports. Use it for investments, loans or accounts you only want to track.",
                    )
                  : uiText(
                      "Counts in net worth, totals, spending, budgets and reports.",
                    )}
              </p>
            </div>
            {mayClassifyLoan && (
              <div className="field-block">
                <span className="field-label">{uiText("Loan classification")}</span>
                <p className="form-hint">
                  {uiText("Loan classification saves separately. Other unsaved changes are not applied.")}
                </p>
                <Button
                  variant="secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => void changeLoanClassification()}
                >
                  {uiText(accItem?.is_loan ? "Move out of Loans" : "Move to Loans")}
                </Button>
              </div>
            )}
            {accountType === "credit_card" && (
              <div className="enrichment-section">
                <div className="enrichment-section-head">
                  <span className="field-label">
                    {uiText("Credit card details")}{" "}
                    <span className="muted">{uiText("Optional")}</span>
                  </span>
                </div>
                <div className="form-row">
                  <TextField
                    label={<>{uiText("Credit limit")} ({accountFormCurrency})</>}
                    inputMode="decimal"
                    name="credit_limit"
                    placeholder={formatCurrencyInput(0, accountFormCurrency)}
                    defaultValue={
                      modal.item?.credit_limit
                        ? formatCurrencyInput(
                            modal.item.credit_limit,
                            accountFormCurrency,
                          )
                        : ""
                    }
                  />
                  <TextField
                    label={<>{uiText("Minimum payment")} ({accountFormCurrency})</>}
                    inputMode="decimal"
                    name="minimum_payment"
                    placeholder={formatCurrencyInput(0, accountFormCurrency)}
                    defaultValue={
                      modal.item?.minimum_payment
                        ? formatCurrencyInput(
                            modal.item.minimum_payment,
                            accountFormCurrency,
                          )
                        : ""
                    }
                  />
                </div>
                <div className="form-row">
                  <TextField
                    label={uiText("Statement day (1–31)")}
                    type="number"
                    min={1}
                    max={31}
                    name="statement_day"
                    placeholder={uiText("e.g. 20")}
                    defaultValue={modal.item?.statement_day || ""}
                  />
                  <TextField
                    label={uiText("Payment due day (1–31)")}
                    type="number"
                    min={1}
                    max={31}
                    name="payment_due_day"
                    placeholder={uiText("e.g. 10")}
                    defaultValue={modal.item?.payment_due_day || ""}
                  />
                  <TextField
                    label={uiText("APR (%)")}
                    inputMode="decimal"
                    name="apr_pct"
                    placeholder={uiText("e.g. 29.99")}
                    defaultValue={
                      modal.item?.apr_bps
                        ? (modal.item.apr_bps / 100).toFixed(2)
                        : ""
                    }
                  />
                </div>
              </div>
            )}
            <EmojiField defaultValue={modal.item?.emoji} />
            <ColorPicker
              defaultValue={
                modal.item?.color ??
                COLORS[ledger.accounts.length % COLORS.length]
              }
            />
          </>
        ) : (
          <>
            <TextField
              label={uiText("Category name")}
              autoFocus
              required
              name="name"
              maxLength={80}
              defaultValue={modal.item?.name}
              placeholder={uiText("e.g. Coffee & cafés")}
            />
            <p className="form-hint">
              {" "}
              {uiText("Use this category for both income and expenses.")}{" "}
            </p>
            <TextArea
              label={uiText("Description")}
              optional
              name="description"
              maxLength={500}
              defaultValue={modal.item?.description}
              placeholder={uiText("What belongs in this category?")}
            />
            <EmojiField defaultValue={modal.item?.emoji} />
            <ColorPicker
              defaultValue={
                modal.item?.color ??
                COLORS[ledger.categories.length % COLORS.length]
              }
            />
            {accountHomes.length > 0 && !catItem?.household_id && (
              <div className="field-block">
                <span className="field-label">
                  {uiText("Share with household")}
                </span>
                <SegmentedControl
                  fullWidth
                  aria-label={uiText("Share with household")}
                  value={catShareHome}
                  onChange={setCatShareHome}
                  options={[
                    { value: "", label: uiText("Never") },
                    ...accountHomes.map((h) => ({
                      value: h.id,
                      label: `${uiText("Always with")} ${h.name}`,
                    })),
                  ]}
                />
                {catShareHome && (
                  <>
                    <TextField
                      label={uiText("Share (%)")}
                      inputMode="numeric"
                      value={catSharePercent}
                      onChange={(e) => setCatSharePercent(e.target.value)}
                    />
                    <span className="field-label">
                      {uiText("Only on these accounts")}{" "}
                      <span className="muted">{uiText("Optional")}</span>
                    </span>
                    {personalAccounts.map((a) => (
                      <Checkbox
                        key={a.id}
                        isSelected={catShareAccounts.includes(a.id)}
                        onChange={(checked) =>
                          setCatShareAccounts((ids) =>
                            checked
                              ? [...ids, a.id]
                              : ids.filter((id) => id !== a.id),
                          )}
                        label={a.name}
                        className="checkbox-inline"
                      />
                    ))}
                  </>
                )}
                <p className="form-hint">
                  {catShareHome
                    ? uiText(
                        "New expenses in this category on your own accounts are shared automatically. You can still change each one.",
                      )
                    : uiText("Expenses in this category stay private unless you share them.")}
                </p>
              </div>
            )}
          </>
        )}
        {error && (
          <Alert tone="danger" className="error">
            {error}
          </Alert>
        )}
        <div className="modal-actions">
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={onClose}
          >
            {uiText("Cancel")}
          </Button>
          <Button
            type="submit"
            variant="primary"
            trailingIcon={Check}
            loading={busy}
            disabled={
              busy || (modal.kind === "transaction" && !ledger.accounts.length)
            }
          >
            {busy
              ? uiText("Saving…")
              : editId
                ? uiText("Save changes")
                : `Add ${modal.kind}`}
          </Button>
        </div>
      </form>
    </dialog>
  );
}

function parseCurrencyMinorSafe(text: string, currency: string): number {
  try {
    return parseCurrencyMinor(text, currency);
  } catch {
    return 0;
  }
}
