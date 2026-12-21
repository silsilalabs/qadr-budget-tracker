import { translateText as uiText } from "./i18n";
import React, { useEffect, useRef, useState } from "react";
import { Check, Pencil, Plus, Power, Trash2, Wand2, X } from "lucide-react";
import {
  errorMessage,
  money,
  reportingCurrency,
  type Ledger,
  type RuleMatchField,
  type RuleMatchType,
  type TransactionRule,
} from "./domain";
import { collectLedgerTags } from "./enrichment";
import { sortRules, validateRule } from "./rules";
import { TagInput } from "./TagInput";
import { CategoryOptions } from "./CategoryOptions";
import { CATEGORY_EMPTY_LABELS } from "./categoryOptions";
import { confirmDialog } from "./dialogStore";
import { formatCurrencyInput, parseCurrencyMinor } from "./currency";
import { Button, IconButton } from "@silsilalabs/ui";

type RuleDraft = Omit<TransactionRule, "id">;

function emptyDraft(): RuleDraft {
  return {
    name: "",
    enabled: true,
    priority: 100,
    match_field: "either",
    match_type: "contains",
    pattern: "",
    min_amount: null,
    max_amount: null,
    set_category_id: null,
    add_tags: [],
    set_payee: "",
  };
}

export function RulesManagerModal({
  ledger,
  busy,
  onClose,
  onSaveRule,
  onDeleteRule,
}: {
  ledger: Ledger;
  busy: boolean;
  onClose: () => void;
  onSaveRule: (rule: RuleDraft, id?: string) => Promise<void>;
  onDeleteRule: (id: string) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const rules = sortRules(ledger.rules ?? []);
  // Limits are kept in the reporting currency; other currencies are converted before matching.
  const limitCurrency = reportingCurrency(ledger);
  const tagSuggestions = collectLedgerTags(ledger);

  const [editingId, setEditingId] = useState<string | "new" | null>(null);
  const [name, setName] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [priority, setPriority] = useState("100");
  const [matchField, setMatchField] = useState<RuleMatchField>("either");
  const [matchType, setMatchType] = useState<RuleMatchType>("contains");
  const [pattern, setPattern] = useState("");
  const [minAmount, setMinAmount] = useState("");
  const [maxAmount, setMaxAmount] = useState("");
  const [setCategoryId, setSetCategoryId] = useState("");
  const [addTags, setAddTags] = useState<string[]>([]);
  const [setPayee, setSetPayee] = useState("");
  const [error, setError] = useState("");

  // Asks first, like every other delete, and shows a failure instead of dropping it.
  async function deleteRule(id: string, name: string) {
    const ok = await confirmDialog({
      title: uiText("Delete this rule?"),
      message: `${uiText("Transactions it already changed stay as they are.")} (${name})`,
      confirmLabel: uiText("Delete rule"),
      tone: "danger",
    });
    if (!ok) return;
    setError("");
    try {
      await onDeleteRule(id);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function startEdit(rule?: TransactionRule) {
    setError("");
    if (!rule) {
      const d = emptyDraft();
      setEditingId("new");
      setName(d.name);
      setEnabled(d.enabled);
      setPriority(String(d.priority));
      setMatchField(d.match_field);
      setMatchType(d.match_type);
      setPattern(d.pattern);
      setMinAmount("");
      setMaxAmount("");
      setSetCategoryId("");
      setAddTags([]);
      setSetPayee("");
      return;
    }
    setEditingId(rule.id);
    setName(rule.name);
    setEnabled(rule.enabled);
    setPriority(String(rule.priority));
    setMatchField(rule.match_field);
    setMatchType(rule.match_type);
    setPattern(rule.pattern);
    setMinAmount(
      rule.min_amount != null && rule.min_amount > 0
        ? formatCurrencyInput(rule.min_amount, limitCurrency)
        : "",
    );
    setMaxAmount(
      rule.max_amount != null && rule.max_amount > 0
        ? formatCurrencyInput(rule.max_amount, limitCurrency)
        : "",
    );
    setSetCategoryId(rule.set_category_id ?? "");
    setAddTags(rule.add_tags ?? []);
    setSetPayee(rule.set_payee ?? "");
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const parsedPriority = Number.parseInt(priority.trim(), 10);
      const draft: RuleDraft = {
        name: name.trim(),
        enabled,
        priority: Number.isFinite(parsedPriority) ? parsedPriority : 100,
        match_field: matchField,
        match_type: matchType,
        pattern: pattern.trim(),
        min_amount: minAmount.trim()
          ? parseCurrencyMinor(minAmount.trim(), limitCurrency)
          : null,
        max_amount: maxAmount.trim()
          ? parseCurrencyMinor(maxAmount.trim(), limitCurrency)
          : null,
        set_category_id: setCategoryId || null,
        add_tags: addTags,
        set_payee: setPayee.trim(),
      };
      validateRule(draft, ledger.categories);
      await onSaveRule(draft, editingId === "new" ? undefined : editingId!);
      setEditingId(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function handleToggle(rule: TransactionRule) {
    setError("");
    try {
      const { id, ...rest } = rule;
      await onSaveRule({ ...rest, enabled: !rule.enabled }, id);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <dialog
      ref={dialog}
      className="modal rules-modal"
      aria-labelledby="rules-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-head">
        <div>
          <span className="eyebrow">{uiText("AUTOMATION")}</span>
          <h2 id="rules-modal-title">{uiText("Transaction rules")}</h2>
        </div>
        <IconButton
          icon={X}
          label={uiText("Close")}
          variant="text"
          size="sm"
          type="button"
          disabled={busy}
          onClick={onClose}
        />
      </div>

      <p className="muted small">
        {" "}
        {uiText(
          "Rules run deterministically in priority order (lowest number first) on imports and when you click Apply Rules in the editor.",
        )}{" "}
      </p>

      {editingId ? (
        <form className="rules-form" onSubmit={handleSave}>
          <div className="form-row">
            <label>
              {" "}
              {uiText("Rule name")}{" "}
              <input
                required
                autoFocus
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={uiText("e.g. Carrefour groceries")}
              />
            </label>
            <label>
              {" "}
              {uiText("Priority")}{" "}
              <input
                type="number"
                min={0}
                max={10000}
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
              />
            </label>
          </div>

          <div className="form-row">
            <label>
              {" "}
              {uiText("Match field")}{" "}
              <select
                value={matchField}
                onChange={(e) =>
                  setMatchField(e.target.value as RuleMatchField)
                }
              >
                <option value="either">{uiText("Payee or notes")}</option>
                <option value="payee">{uiText("Payee only")}</option>
                <option value="notes">{uiText("Notes only")}</option>
              </select>
            </label>
            <label>
              {" "}
              {uiText("Match type")}{" "}
              <select
                value={matchType}
                onChange={(e) => setMatchType(e.target.value as RuleMatchType)}
              >
                <option value="contains">{uiText("Contains")}</option>
                <option value="starts_with">{uiText("Starts with")}</option>
                <option value="exact">{uiText("Exact match")}</option>
                <option value="regex">
                  {uiText("Regex (case-insensitive)")}
                </option>
              </select>
            </label>
          </div>

          <label>
            {" "}
            {uiText("Pattern")}{" "}
            <input
              required
              maxLength={200}
              value={pattern}
              onChange={(e) => setPattern(e.target.value)}
              placeholder={
                matchType === "regex"
                  ? "e.g. ^carrefour|spinneys"
                  : "e.g. carrefour"
              }
            />
          </label>

          <div className="form-row">
            <label>
              {" "}
              {uiText("Min amount")} ({limitCurrency}){" "}
              <span className="muted">{uiText("Optional")}</span>
              <input
                inputMode="decimal"
                value={minAmount}
                onChange={(e) => setMinAmount(e.target.value)}
                placeholder={formatCurrencyInput(0, limitCurrency)}
              />
            </label>
            <label>
              {" "}
              {uiText("Max amount")} ({limitCurrency}){" "}
              <span className="muted">{uiText("Optional")}</span>
              <input
                inputMode="decimal"
                value={maxAmount}
                onChange={(e) => setMaxAmount(e.target.value)}
                placeholder={uiText("No limit")}
              />
            </label>
          </div>

          <div className="form-row">
            <label>
              {" "}
              {uiText("Set category")}{" "}
              <span className="muted">{uiText("Optional")}</span>
              <select
                value={setCategoryId}
                onChange={(e) => setSetCategoryId(e.target.value)}
              >
                <option value="">{uiText(CATEGORY_EMPTY_LABELS.dontChange)}</option>
                <CategoryOptions categories={ledger.categories} />
              </select>
            </label>
            <label>
              {" "}
              {uiText("Set payee")}{" "}
              <span className="muted">{uiText("Optional")}</span>
              <input
                maxLength={160}
                value={setPayee}
                onChange={(e) => setSetPayee(e.target.value)}
                placeholder={uiText("Clean merchant name")}
              />
            </label>
          </div>

          <div className="field-block">
            <span className="field-label">
              {" "}
              {uiText("Add tags")}{" "}
              <span className="muted">{uiText("Optional")}</span>
            </span>
            <TagInput
              tags={addTags}
              onChange={setAddTags}
              suggestions={tagSuggestions}
              disabled={busy}
            />
          </div>

          <label className="checkbox-inline">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />{" "}
            {uiText("Rule enabled")}{" "}
          </label>

          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}

          <div className="modal-actions">
            <Button
              variant="secondary"
              type="button"
              disabled={busy}
              onClick={() => {
                setEditingId(null);
                setError("");
              }}
            >
              {" "}
              {uiText("Back")}{" "}
            </Button>
            <Button variant="primary" type="submit" disabled={busy}>
              <Check size={15} />{" "}
              {editingId === "new"
                ? uiText("Create rule")
                : uiText("Save rule")}
            </Button>
          </div>
        </form>
      ) : (
        <>
          <div className="rules-toolbar">
            <span className="muted small">
              {rules.length} {rules.length === 1 ? "rule" : "rules"}
            </span>
            <Button
              variant="primary"
              size="sm"
              type="button"
              disabled={busy}
              onClick={() => startEdit()}
            >
              <Plus size={14} /> {uiText("New rule")}{" "}
            </Button>
          </div>

          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}

          {rules.length === 0 ? (
            <div className="notice">
              <Wand2 size={16} />{" "}
              {uiText(
                "No rules yet. Create one to auto-categorize and tag transactions.",
              )}{" "}
            </div>
          ) : (
            <ul className="rules-list">
              {rules.map((r) => {
                const cat = ledger.categories.find(
                  (c) => c.id === r.set_category_id,
                );
                return (
                  <li
                    key={r.id}
                    className={`rule-row ${r.enabled ? "" : "is-disabled"}`}
                  >
                    <div className="rule-main">
                      <div className="rule-title">
                        <b>{r.name}</b>
                        <span className="rule-badge">P{r.priority}</span>
                        {!r.enabled && (
                          <span className="rule-badge muted">
                            {uiText("Paused")}
                          </span>
                        )}
                      </div>
                      <small className="muted">
                        {r.match_field} {r.match_type.replace("_", " ")} "
                        {r.pattern}"
                        {r.min_amount ? ` · min ${money(r.min_amount, limitCurrency)}` : ""}
                        {r.max_amount ? ` · max ${money(r.max_amount, limitCurrency)}` : ""}
                      </small>
                      <div className="rule-actions-summary">
                        {cat && <span className="tag-badge">→ {cat.name}</span>}
                        {r.set_payee && (
                          <span className="tag-badge">
                            {uiText("Payee:")} {r.set_payee}
                          </span>
                        )}
                        {(r.add_tags ?? []).map((t) => (
                          <span className="tag-badge" key={t}>
                            #{t}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="rule-btns">
                      <IconButton
                        icon={Power}
                        label={
                          r.enabled ? `Pause ${r.name}` : `Enable ${r.name}`
                        }
                        variant="text"
                        size="sm"
                        type="button"
                        disabled={busy}
                        title={
                          r.enabled
                            ? uiText("Pause rule")
                            : uiText("Enable rule")
                        }
                        onClick={() => void handleToggle(r)}
                      />
                      <IconButton
                        icon={Pencil}
                        label={`Edit ${r.name}`}
                        variant="text"
                        size="sm"
                        type="button"
                        disabled={busy}
                        onClick={() => startEdit(r)}
                      />
                      <IconButton
                        icon={Trash2}
                        label={`Delete ${r.name}`}
                        variant="text"
                        size="sm"
                        className="delete"
                        type="button"
                        disabled={busy}
                        onClick={() => void deleteRule(r.id, r.name)}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="modal-actions">
            <Button variant="primary" type="button" onClick={onClose}>
              {" "}
              {uiText("Done")}{" "}
            </Button>
          </div>
        </>
      )}
    </dialog>
  );
}
