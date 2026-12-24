import { useState } from "react";
import { X } from "lucide-react";
import { Button, IconButton } from "@silsilalabs/ui";
import { translateText as uiText } from "./i18n";
import { SelectField } from "./ui/SelectField";
import type { ZewarInvestment } from "./zewarLink";
import { zewarItemName, type ZewarLookalikes, type ZewarReviewChoice } from "./zewarInvestments";

export interface ZewarReviewEntry {
  entry: ZewarInvestment;
  /** Zewar's value in the main currency. */
  value: number;
  lookalikes: ZewarLookalikes;
  /** Whether a debt that could be a mortgage is already recorded. */
  mortgage: boolean;
}

function encode(choice: ZewarReviewChoice): string {
  if (choice.kind === "replace") return `replace:${choice.itemId}`;
  if (choice.kind === "account") return `account:${choice.accountId}`;
  return choice.kind;
}

function decode(value: string): ZewarReviewChoice {
  if (value.startsWith("replace:")) return { kind: "replace", itemId: value.slice(8) };
  if (value.startsWith("account:")) return { kind: "account", accountId: value.slice(8) };
  return value === "skip" ? { kind: "skip" } : { kind: "add" };
}

/**
 * New investments and property from Zewar that may already be counted here. Nothing is
 * matched on its own: the person says, for each, whether it is new or the same as something here.
 */
export function ZewarReviewDialog({
  entries,
  concealed,
  busy,
  onClose,
  onApply,
}: {
  entries: readonly ZewarReviewEntry[];
  concealed: (value: number) => string;
  busy: boolean;
  onClose: () => void;
  onApply: (choices: Map<string, ZewarReviewChoice>) => Promise<void>;
}) {
  const [choices, setChoices] = useState(() => new Map<string, ZewarReviewChoice>());

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal zewar-review-modal"
        role="dialog"
        aria-modal="true"
        aria-label={uiText("New from Zewar")}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <h2>{uiText("New from Zewar")}</h2>
          <IconButton icon={X} label={uiText("Close")} variant="text" size="sm" type="button" onClick={onClose} />
        </div>
        <form
          className="form-grid"
          onSubmit={(e) => {
            e.preventDefault();
            void onApply(choices);
          }}
        >
          <p className="muted">
            {uiText(
              "These may already be counted here. For each one, choose whether it's new or takes the place of something you have, so nothing is counted twice.",
            )}
          </p>
          {entries.map(({ entry, value, lookalikes, mortgage }) => {
            const choice = choices.get(entry.id) ?? { kind: "add" };
            return (
              <div key={entry.id} className="zewar-review-entry">
                <p>
                  <strong>{zewarItemName(entry.name)}</strong>
                  <span className="muted">
                    {" · "}
                    {entry.kind === "property" ? uiText("Property") : uiText("Investment")}
                    {" · "}
                    {concealed(value)}
                  </span>
                </p>
                <SelectField
                  label={uiText("In Net Worth")}
                  value={encode(choice)}
                  onChange={(event) => {
                    const next = new Map(choices);
                    next.set(entry.id, decode(event.target.value));
                    setChoices(next);
                  }}
                >
                  <option value="add">{uiText("Add it as new")}</option>
                  {lookalikes.items.map((item) => (
                    <option key={item.id} value={`replace:${item.id}`}>
                      {uiText("Add it, replacing {name} from today").replace("{name}", item.name)}
                    </option>
                  ))}
                  {lookalikes.accounts.map((account) => (
                    <option key={account.id} value={`account:${account.id}`}>
                      {uiText("Add it in place of the {name} balance").replace("{name}", account.name)}
                    </option>
                  ))}
                  <option value="skip">{uiText("Don't add it")}</option>
                </SelectField>
                {choice.kind === "replace" && (
                  <p className="muted small">
                    {uiText("The old item keeps its past values and counts as zero from today.")}
                  </p>
                )}
                {choice.kind === "account" && (
                  <p className="muted small">
                    {uiText("The account's balance is left out of Net Worth, in past months too.")}
                  </p>
                )}
                {entry.kind === "property" && !mortgage && choice.kind !== "skip" && (
                  <p className="muted small">
                    {uiText("Zewar counts the full value of a property. If it has a mortgage, add the mortgage here as a debt.")}
                  </p>
                )}
              </div>
            );
          })}
          <p className="muted small zewar-review-entry">
            {uiText("Apps you've given an API key with Net Worth access will see these too.")}
          </p>
          <div className="modal-actions">
            <Button variant="secondary" type="button" onClick={onClose}>
              {uiText("Not now")}
            </Button>
            <Button variant="primary" type="submit" disabled={busy}>
              {busy ? uiText("Saving…") : uiText("Save")}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
