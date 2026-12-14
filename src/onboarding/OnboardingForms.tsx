import { useMemo, useState } from "react";
import {
  ArrowRight,
  Check,
  CreditCard,
  Landmark,
  Moon,
  PiggyBank,
  Plus,
  Sparkles,
  Sun,
  Tags,
  Trash2,
  Wallet,
} from "lucide-react";
import { CurrencyPicker } from "../CurrencyPicker";
import { normalizeCurrencyCode, parseCurrencyMinor } from "../currency";
import {
  errorMessage,
  isIsoCalendarDate,
  NO_BALANCE_DATE,
  openingDateFor,
  reportingCurrency,
  today,
  type AccountType,
  type Budget,
  type Category,
  type Ledger,
  type UserSettings,
} from "../domain";
import type { BudgetDraft } from "../BudgetsView";
import { emojiGroups } from "../emojiData";
import { useLocale, type Locale } from "../i18n";
import { RecommendedCategoriesChooser } from "../RecommendedCategoriesChooser";
import { RECOMMENDED_CATEGORY_PALETTE } from "../recommendedCategories";

type SetupAccountKind = "current" | "savings" | "credit_card" | "cash";

interface AccountDraftRow {
  kind: SetupAccountKind;
  name: string;
  currency: string;
  balanceText: string;
  asOfDate: string;
  statementDay: string;
  paymentDueDay: string;
}

const ACCOUNT_KIND_META: Record<
  SetupAccountKind,
  { color: string; emoji: string }
> = {
  current: { color: "#1d5b48", emoji: "🏦" },
  savings: { color: "#b08448", emoji: "🪙" },
  credit_card: { color: "#696198", emoji: "💳" },
  cash: { color: "#619a92", emoji: "💵" },
};

function readCurrentTheme(): "light" | "dark" {
  if (typeof document === "undefined") return "light";
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function applyAppTheme(next: "light" | "dark") {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = next;
  document.documentElement.style.colorScheme = next;
  try {
    localStorage.setItem("qadr-theme", next);
  } catch {
    // Ignore storage errors.
  }
}

export function BasicsSetupForm({
  settings,
  onSaveUserSettings,
  onContinue,
}: {
  settings: UserSettings;
  onSaveUserSettings: (next: UserSettings) => Promise<void> | void;
  onContinue: () => void;
}) {
  const { locale, setLocale, t } = useLocale();
  const [currency, setCurrency] = useState(
    normalizeCurrencyCode(settings.reporting_currency || "AED"),
  );
  const [theme, setTheme] = useState<"light" | "dark">(readCurrentTheme);
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    setSaving(true);
    try {
      await onSaveUserSettings({
        ...settings,
        reporting_currency: currency,
      });
      onContinue();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="tour-form-body">
      <div className="tour-field">
        <label className="tour-field-label" htmlFor="tour-reporting-currency">
          {t("tour.basics.currency")}
        </label>
        <CurrencyPicker
          id="tour-reporting-currency"
          value={currency}
          ariaLabel={t("tour.basics.currency")}
          onChange={setCurrency}
        />
      </div>

      <div className="tour-field">
        <span className="tour-field-label">{t("tour.basics.language")}</span>
        <div className="tour-seg-row" role="group" aria-label={t("tour.basics.language")}>
          {(["en", "ar"] as Locale[]).map((code) => (
            <button
              key={code}
              type="button"
              className={`tour-chip ${locale === code ? "is-selected" : ""}`}
              aria-pressed={locale === code}
              onClick={() => setLocale(code)}
            >
              {code === "en" ? t("settings.langEn") : t("settings.langAr")}
            </button>
          ))}
        </div>
      </div>

      <div className="tour-field">
        <span className="tour-field-label">{t("tour.basics.theme")}</span>
        <div className="tour-seg-row" role="group" aria-label={t("tour.basics.theme")}>
          <button
            type="button"
            className={`tour-chip ${theme === "light" ? "is-selected" : ""}`}
            aria-pressed={theme === "light"}
            onClick={() => {
              setTheme("light");
              applyAppTheme("light");
            }}
          >
            <Sun size={15} aria-hidden /> {t("tour.basics.themeLight")}
          </button>
          <button
            type="button"
            className={`tour-chip ${theme === "dark" ? "is-selected" : ""}`}
            aria-pressed={theme === "dark"}
            onClick={() => {
              setTheme("dark");
              applyAppTheme("dark");
            }}
          >
            <Moon size={15} aria-hidden /> {t("tour.basics.themeDark")}
          </button>
        </div>
      </div>

      <div className="tour-form-actions">
        <button
          type="button"
          className="primary"
          disabled={saving}
          onClick={() => void handleSave()}
        >
          {t("tour.basics.saveContinue")} <ArrowRight size={15} className="rtl-flip" aria-hidden />
        </button>
      </div>
    </div>
  );
}

export function AccountsSetupForm({
  ledger,
  busy,
  onSaveAccount,
  onAddMyself,
  onContinue,
}: {
  ledger: Ledger;
  busy: boolean;
  onSaveAccount: (value: Record<string, unknown>) => Promise<void>;
  onAddMyself: () => void;
  onContinue: () => void;
}) {
  const { t } = useLocale();
  const repCurr = reportingCurrency(ledger);
  const defaultDate = today();

  const [selectedKinds, setSelectedKinds] = useState<SetupAccountKind[]>(() =>
    ledger.accounts.length > 0 ? [] : ["current"],
  );
  const [drafts, setDrafts] = useState<Record<SetupAccountKind, AccountDraftRow>>(
    () => ({
      current: {
        kind: "current",
        name: t("tour.accounts.kind.current"),
        currency: repCurr,
        balanceText: "",
        asOfDate: defaultDate,
        statementDay: "",
        paymentDueDay: "",
      },
      savings: {
        kind: "savings",
        name: t("tour.accounts.kind.savings"),
        currency: repCurr,
        balanceText: "",
        asOfDate: defaultDate,
        statementDay: "",
        paymentDueDay: "",
      },
      credit_card: {
        kind: "credit_card",
        name: t("tour.accounts.kind.credit_card"),
        currency: repCurr,
        balanceText: "",
        asOfDate: defaultDate,
        statementDay: "",
        paymentDueDay: "",
      },
      cash: {
        kind: "cash",
        name: t("tour.accounts.kind.cash"),
        currency: repCurr,
        balanceText: "",
        asOfDate: defaultDate,
        statementDay: "",
        paymentDueDay: "",
      },
    }),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function toggleKind(kind: SetupAccountKind) {
    setError("");
    setSelectedKinds((prev) =>
      prev.includes(kind) ? prev.filter((k) => k !== kind) : [...prev, kind],
    );
  }

  function updateDraft(kind: SetupAccountKind, patch: Partial<AccountDraftRow>) {
    setError("");
    setDrafts((prev) => ({
      ...prev,
      [kind]: { ...prev[kind], ...patch },
    }));
  }

  async function handleSubmit() {
    setError("");
    if (selectedKinds.length === 0) {
      if (ledger.accounts.length > 0) {
        onContinue();
        return;
      }
      setError(t("tour.accounts.needOne"));
      return;
    }

    // Validate all rows before saving any.
    const payloads: Record<string, unknown>[] = [];
    try {
      for (const kind of selectedKinds) {
        const row = drafts[kind];
        const name = row.name.trim();
        if (!name || name.length > 80) {
          throw new Error("Enter an account name (1–80 characters).");
        }
        const curr = normalizeCurrencyCode(row.currency || repCurr);
        const balText = row.balanceText.trim();
        const asOf = row.asOfDate.trim() || defaultDate;
        if (balText && !isIsoCalendarDate(asOf)) {
          throw new Error("Choose a valid date for the balance.");
        }
        let statementDay = 0;
        let paymentDueDay = 0;
        if (kind === "credit_card") {
          if (row.statementDay.trim()) {
            const parsed = Number(row.statementDay.trim());
            if (!Number.isInteger(parsed) || parsed < 1 || parsed > 31) {
              throw new Error("Statement day must be between 1 and 31.");
            }
            statementDay = parsed;
          }
          if (row.paymentDueDay.trim()) {
            const parsed = Number(row.paymentDueDay.trim());
            if (!Number.isInteger(parsed) || parsed < 1 || parsed > 31) {
              throw new Error("Payment due day must be between 1 and 31.");
            }
            paymentDueDay = parsed;
          }
        }
        const meta = ACCOUNT_KIND_META[kind];
        payloads.push({
          name,
          type: kind as AccountType,
          currency: curr,
          opening_balance: balText ? parseCurrencyMinor(balText, curr) : 0,
          opening_date: balText ? openingDateFor(asOf) : NO_BALANCE_DATE,
          color: meta.color,
          emoji: meta.emoji,
          credit_limit: 0,
          statement_day: statementDay,
          payment_due_day: paymentDueDay,
          apr_bps: 0,
          minimum_payment: 0,
        });
      }
    } catch (e) {
      setError(errorMessage(e));
      return;
    }

    setSaving(true);
    try {
      for (const payload of payloads) {
        await onSaveAccount(payload);
      }
      onContinue();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  const kindOptions: Array<{
    kind: SetupAccountKind;
    icon: typeof Wallet;
    label: string;
  }> = [
    { kind: "current", icon: Landmark, label: t("tour.accounts.kind.current") },
    { kind: "savings", icon: PiggyBank, label: t("tour.accounts.kind.savings") },
    {
      kind: "credit_card",
      icon: CreditCard,
      label: t("tour.accounts.kind.credit_card"),
    },
    { kind: "cash", icon: Wallet, label: t("tour.accounts.kind.cash") },
  ];

  return (
    <div className="tour-form-body">
      {ledger.accounts.length > 0 && (
        <div className="tour-existing-note">
          <Check size={15} aria-hidden />
          <span>
            {ledger.accounts.length === 1
              ? t("tour.accounts.existingNoteOne")
              : t("tour.accounts.existingNote", {
                  count: ledger.accounts.length,
                })}
          </span>
        </div>
      )}

      <div className="tour-field">
        <span className="tour-field-label">{t("tour.accounts.pickKinds")}</span>
        <div className="tour-chip-grid">
          {kindOptions.map(({ kind, icon: Icon, label }) => {
            const active = selectedKinds.includes(kind);
            return (
              <button
                key={kind}
                type="button"
                className={`tour-chip ${active ? "is-selected" : ""}`}
                aria-pressed={active}
                disabled={saving || busy}
                onClick={() => toggleKind(kind)}
              >
                <Icon size={15} aria-hidden /> {label}
              </button>
            );
          })}
        </div>
      </div>

      {selectedKinds.length > 0 && (
        <div className="tour-inline-list">
          {selectedKinds.map((kind) => {
            const row = drafts[kind];
            return (
              <div className="tour-inline-card" key={kind}>
                <div className="tour-inline-card-head">
                  <strong>
                    {ACCOUNT_KIND_META[kind].emoji}{" "}
                    {t(`tour.accounts.kind.${kind}`)}
                  </strong>
                </div>
                <div className="tour-inline-grid">
                  <label className="tour-mini-field">
                    <span>{t("tour.accounts.name")}</span>
                    <input
                      type="text"
                      value={row.name}
                      maxLength={80}
                      disabled={saving || busy}
                      onChange={(e) =>
                        updateDraft(kind, { name: e.target.value })
                      }
                    />
                  </label>
                  <div className="tour-mini-field">
                    <span>{t("tour.accounts.currency")}</span>
                    <CurrencyPicker
                      compact
                      value={row.currency}
                      ariaLabel={`${row.name} ${t("tour.accounts.currency")}`}
                      disabled={saving || busy}
                      onChange={(nextCurr) =>
                        updateDraft(kind, { currency: nextCurr })
                      }
                    />
                  </div>
                  <label className="tour-mini-field">
                    <span>
                      {t("tour.accounts.openingBalance")} ({row.currency})
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="0.00"
                      value={row.balanceText}
                      disabled={saving || busy}
                      onChange={(e) =>
                        updateDraft(kind, { balanceText: e.target.value })
                      }
                    />
                  </label>
                  <label className="tour-mini-field">
                    <span>{t("tour.accounts.openingDate")}</span>
                    <input
                      type="date"
                      value={row.asOfDate}
                      disabled={saving || busy}
                      onChange={(e) =>
                        updateDraft(kind, { asOfDate: e.target.value })
                      }
                    />
                  </label>
                  {kind === "credit_card" && (
                    <>
                      <label className="tour-mini-field">
                        <span>{t("tour.accounts.statementDay")}</span>
                        <input
                          type="number"
                          min={1}
                          max={31}
                          placeholder="e.g. 20"
                          value={row.statementDay}
                          disabled={saving || busy}
                          onChange={(e) =>
                            updateDraft(kind, { statementDay: e.target.value })
                          }
                        />
                      </label>
                      <label className="tour-mini-field">
                        <span>{t("tour.accounts.dueDay")}</span>
                        <input
                          type="number"
                          min={1}
                          max={31}
                          placeholder="e.g. 10"
                          value={row.paymentDueDay}
                          disabled={saving || busy}
                          onChange={(e) =>
                            updateDraft(kind, { paymentDueDay: e.target.value })
                          }
                        />
                      </label>
                    </>
                  )}
                </div>
                {kind === "credit_card" && (
                  <small className="muted">{t("tour.accounts.creditHint")}</small>
                )}
              </div>
            );
          })}
        </div>
      )}

      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}

      <div className="tour-form-actions">
        <button
          type="button"
          className="text-button"
          disabled={saving || busy}
          onClick={onAddMyself}
        >
          {t("tour.accounts.addMyself")}
        </button>
        <button
          type="button"
          className="primary"
          disabled={
            saving ||
            busy ||
            (selectedKinds.length === 0 && ledger.accounts.length === 0)
          }
          onClick={() => void handleSubmit()}
        >
          {saving
            ? t("tour.accounts.saving")
            : selectedKinds.length > 0
              ? t("tour.accounts.createContinue")
              : t("tour.next")}
          <ArrowRight size={15} className="rtl-flip" aria-hidden />
        </button>
      </div>
    </div>
  );
}

interface CustomCategoryDraft {
  id: string;
  name: string;
  emoji: string;
  color: string;
}

const QUICK_EMOJIS = emojiGroups
  .flatMap((g) => g.items.slice(0, 4).map((i) => i.emoji))
  .slice(0, 18);

export function CategoriesSetupForm({
  ledger,
  owner,
  busy,
  onCreateCategoriesQueued,
  onContinue,
}: {
  ledger: Ledger;
  owner: string;
  busy: boolean;
  onCreateCategoriesQueued: (
    rows: Omit<Category, "id">[],
    label: string,
  ) => Promise<Category[]>;
  onContinue: () => void;
}) {
  const { t } = useLocale();
  const [choice, setChoice] = useState<"pick" | "recommended" | "custom">("pick");
  const [customRows, setCustomRows] = useState<CustomCategoryDraft[]>([
    { id: "r1", name: "", emoji: "🛒", color: RECOMMENDED_CATEGORY_PALETTE[0] },
    { id: "r2", name: "", emoji: "🍽️", color: RECOMMENDED_CATEGORY_PALETTE[1] },
    { id: "r3", name: "", emoji: "🚗", color: RECOMMENDED_CATEGORY_PALETTE[2] },
  ]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function addCustomRow() {
    const idx = customRows.length;
    setCustomRows((prev) => [
      ...prev,
      {
        id: `r-${Date.now()}-${idx}`,
        name: "",
        emoji: QUICK_EMOJIS[idx % QUICK_EMOJIS.length] ?? "🏷️",
        color:
          RECOMMENDED_CATEGORY_PALETTE[
            idx % RECOMMENDED_CATEGORY_PALETTE.length
          ],
      },
    ]);
  }

  async function saveCustom() {
    setError("");
    const nonEmpty = customRows
      .map((r) => ({ ...r, name: r.name.trim() }))
      .filter((r) => r.name.length > 0);
    if (nonEmpty.length === 0) {
      if (ledger.categories.length > 0) {
        onContinue();
        return;
      }
      setError("Add at least one category name to continue.");
      return;
    }
    setSaving(true);
    try {
      await onCreateCategoriesQueued(
        nonEmpty.map((r) => ({
          name: r.name,
          description: "",
          emoji: r.emoji,
          color: r.color,
        })),
        t("recCat.queueLabel", { count: nonEmpty.length }),
      );
      onContinue();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  if (choice === "recommended") {
    return (
      <div className="tour-form-body">
        <button
          type="button"
          className="text-button tour-back-link"
          onClick={() => setChoice("pick")}
        >
          ← {t("tour.categories.backToChoices")}
        </button>
        <RecommendedCategoriesChooser
          compact
          existingCategories={ledger.categories}
          owner={owner}
          busy={busy}
          onCreateCategories={onCreateCategoriesQueued}
          onDone={() => onContinue()}
        />
      </div>
    );
  }

  if (choice === "custom") {
    return (
      <div className="tour-form-body">
        <button
          type="button"
          className="text-button tour-back-link"
          onClick={() => setChoice("pick")}
        >
          ← {t("tour.categories.backToChoices")}
        </button>
        <p className="muted small">{t("tour.categories.customHint")}</p>
        <div className="tour-custom-cat-list">
          {customRows.map((row, idx) => (
            <div className="tour-custom-cat-row" key={row.id}>
              <select
                aria-label={`Emoji ${idx + 1}`}
                className="tour-emoji-select"
                value={row.emoji}
                onChange={(e) =>
                  setCustomRows((prev) =>
                    prev.map((r) =>
                      r.id === row.id ? { ...r, emoji: e.target.value } : r,
                    ),
                  )
                }
              >
                {QUICK_EMOJIS.map((em) => (
                  <option key={em} value={em}>
                    {em}
                  </option>
                ))}
              </select>
              <input
                type="text"
                maxLength={80}
                placeholder={t("tour.categories.namePlaceholder")}
                value={row.name}
                onChange={(e) =>
                  setCustomRows((prev) =>
                    prev.map((r) =>
                      r.id === row.id ? { ...r, name: e.target.value } : r,
                    ),
                  )
                }
              />
              <div className="tour-color-dots" role="group" aria-label="Color">
                {RECOMMENDED_CATEGORY_PALETTE.slice(0, 6).map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`tour-color-dot ${row.color === c ? "is-selected" : ""}`}
                    style={{ background: c }}
                    aria-label={`Color ${c}`}
                    aria-pressed={row.color === c}
                    onClick={() =>
                      setCustomRows((prev) =>
                        prev.map((r) =>
                          r.id === row.id ? { ...r, color: c } : r,
                        ),
                      )
                    }
                  />
                ))}
              </div>
              {customRows.length > 1 && (
                <button
                  type="button"
                  className="icon-button"
                  aria-label={t("tour.categories.removeRow")}
                  onClick={() =>
                    setCustomRows((prev) => prev.filter((r) => r.id !== row.id))
                  }
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          ))}
        </div>
        <button
          type="button"
          className="secondary"
          disabled={saving || busy}
          onClick={addCustomRow}
        >
          <Plus size={14} aria-hidden /> {t("tour.categories.addAnother")}
        </button>
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        <div className="tour-form-actions">
          <button
            type="button"
            className="primary"
            disabled={saving || busy}
            onClick={() => void saveCustom()}
          >
            {t("tour.categories.saveCustom")}{" "}
            <ArrowRight size={15} className="rtl-flip" aria-hidden />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="tour-form-body">
      {ledger.categories.length > 0 && (
        <div className="tour-existing-note">
          <Check size={15} aria-hidden />
          <span>
            {ledger.categories.length === 1
              ? t("tour.categories.existingNoteOne")
              : t("tour.categories.existingNote", {
                  count: ledger.categories.length,
                })}
          </span>
        </div>
      )}
      <div className="tour-choice-cards">
        <button
          type="button"
          className="tour-choice-card is-recommended"
          onClick={() => setChoice("recommended")}
        >
          <span className="tour-choice-icon" aria-hidden>
            <Sparkles size={20} />
          </span>
          <span className="tour-choice-text">
            <strong>{t("tour.categories.choiceRecommended")}</strong>
            <small className="muted">
              {t("tour.categories.choiceRecommendedDesc")}
            </small>
          </span>
        </button>

        <button
          type="button"
          className="tour-choice-card"
          onClick={() => setChoice("custom")}
        >
          <span className="tour-choice-icon" aria-hidden>
            <Tags size={20} />
          </span>
          <span className="tour-choice-text">
            <strong>{t("tour.categories.choiceCustom")}</strong>
            <small className="muted">
              {t("tour.categories.choiceCustomDesc")}
            </small>
          </span>
        </button>

        {ledger.categories.length > 0 && (
          <button
            type="button"
            className="tour-choice-card"
            onClick={onContinue}
          >
            <span className="tour-choice-icon" aria-hidden>
              <Check size={20} />
            </span>
            <span className="tour-choice-text">
              <strong>{t("tour.categories.choiceKeep")}</strong>
              <small className="muted">
                {t("tour.categories.choiceKeepDesc")}
              </small>
            </span>
          </button>
        )}
      </div>
    </div>
  );
}

export function BudgetsSetupForm({
  ledger,
  busy,
  onSaveBudget,
  onContinue,
}: {
  ledger: Ledger;
  busy: boolean;
  onSaveBudget: (draft: BudgetDraft) => Promise<void>;
  onContinue: () => void;
}) {
  const { t } = useLocale();
  const repCurr = reportingCurrency(ledger);
  const currentMonth = today().slice(0, 7);
  const existingByCat = useMemo(() => {
    const map = new Map<string, Budget>();
    for (const b of ledger.budgets ?? []) {
      if (
        b.start_month <= currentMonth &&
        (!b.end_month || b.end_month >= currentMonth)
      ) {
        map.set(b.category_id, b);
      }
    }
    return map;
  }, [ledger.budgets, currentMonth]);

  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSave() {
    setError("");
    const drafts: BudgetDraft[] = [];
    try {
      for (const cat of ledger.categories) {
        if (existingByCat.has(cat.id)) continue;
        const raw = (amounts[cat.id] ?? "").trim();
        if (!raw) continue;
        const minorAmt = parseCurrencyMinor(raw, repCurr);
        if (minorAmt <= 0) {
          throw new Error(`Budget for ${cat.name} must be greater than zero.`);
        }
        drafts.push({
          category_id: cat.id,
          amount: minorAmt,
          start_month: currentMonth,
          end_month: null,
        });
      }
    } catch (e) {
      setError(errorMessage(e));
      return;
    }

    if (drafts.length === 0) {
      onContinue();
      return;
    }

    setSaving(true);
    try {
      for (const draft of drafts) {
        await onSaveBudget(draft);
      }
      onContinue();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  const budgetsCount = (ledger.budgets ?? []).length;

  return (
    <div className="tour-form-body">
      {budgetsCount > 0 && (
        <div className="tour-existing-note">
          <Check size={15} aria-hidden />
          <span>
            {budgetsCount === 1
              ? t("tour.budgets.existingNoteOne")
              : t("tour.budgets.existingNote", { count: budgetsCount })}
          </span>
        </div>
      )}

      {ledger.categories.length === 0 ? (
        <p className="muted small">{t("tour.budgets.noCategories")}</p>
      ) : (
        <div className="tour-budget-list">
          {ledger.categories.map((cat) => {
            const existing = existingByCat.get(cat.id);
            return (
              <label className="tour-budget-row" key={cat.id}>
                <span className="tour-budget-cat">
                  <span
                    className="rec-cat-emoji"
                    style={{ background: `${cat.color}1f`, color: cat.color }}
                    aria-hidden
                  >
                    {cat.emoji || <Tags size={14} />}
                  </span>
                  <strong>{cat.name}</strong>
                </span>
                {existing ? (
                  <span className="rec-cat-badge">
                    <Check size={11} aria-hidden /> {t("recCat.alreadyHave")}
                  </span>
                ) : (
                  <span className="tour-budget-input-wrap">
                    <span className="muted small">{repCurr}</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={`${cat.name} ${t("tour.budgets.amountPlaceholder")}`}
                      placeholder={t("tour.budgets.amountPlaceholder")}
                      value={amounts[cat.id] ?? ""}
                      disabled={saving || busy}
                      onChange={(e) =>
                        setAmounts((prev) => ({
                          ...prev,
                          [cat.id]: e.target.value,
                        }))
                      }
                    />
                  </span>
                )}
              </label>
            );
          })}
        </div>
      )}

      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}

      <div className="tour-form-actions">
        <button
          type="button"
          className="text-button"
          disabled={saving || busy}
          onClick={onContinue}
        >
          {t("tour.budgets.skipForNow")}
        </button>
        <button
          type="button"
          className="primary"
          disabled={saving || busy}
          onClick={() => void handleSave()}
        >
          {saving ? t("tour.budgets.saving") : t("tour.budgets.saveContinue")}{" "}
          <ArrowRight size={15} className="rtl-flip" aria-hidden />
        </button>
      </div>
    </div>
  );
}

export function FinishSummaryForm({
  ledger,
  onGoOverview,
  onOpenHelp,
  onAddFirstTransaction,
}: {
  ledger: Ledger;
  onGoOverview: () => void;
  onOpenHelp: () => void;
  onAddFirstTransaction: () => void;
}) {
  const { t } = useLocale();
  const accountsCount = ledger.accounts.length;
  const categoriesCount = ledger.categories.length;
  const budgetsCount = (ledger.budgets ?? []).length;

  return (
    <div className="tour-form-body">
      <div className="tour-finish-stats">
        <div className="tour-finish-stat">
          <Wallet size={18} aria-hidden />
          <strong>
            {accountsCount === 1
              ? t("tour.finish.accountsCountOne")
              : t("tour.finish.accountsCount", { count: accountsCount })}
          </strong>
        </div>
        <div className="tour-finish-stat">
          <Tags size={18} aria-hidden />
          <strong>
            {categoriesCount === 1
              ? t("tour.finish.categoriesCountOne")
              : t("tour.finish.categoriesCount", { count: categoriesCount })}
          </strong>
        </div>
        <div className="tour-finish-stat">
          <PiggyBank size={18} aria-hidden />
          <strong>
            {budgetsCount === 1
              ? t("tour.finish.budgetsCountOne")
              : t("tour.finish.budgetsCount", { count: budgetsCount })}
          </strong>
        </div>
      </div>

      <div className="tour-finish-actions">
        <button type="button" className="primary" onClick={onAddFirstTransaction}>
          <Plus size={16} aria-hidden /> {t("tour.finish.addFirstTx")}
        </button>
        <button type="button" className="secondary" onClick={onGoOverview}>
          {t("tour.finish.goOverview")}
        </button>
        <button type="button" className="text-button" onClick={onOpenHelp}>
          {t("tour.finish.openHelp")}
        </button>
      </div>
    </div>
  );
}
