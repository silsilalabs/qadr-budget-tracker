import { useEffect, useRef, useState } from "react";
import { errorMessage, type Account, type Category, type Transaction } from "./domain";
import { translateText as uiText } from "./i18n";
import { CategoryOptions } from "./CategoryOptions";
import { CATEGORY_EMPTY_LABELS } from "./categoryOptions";
import { Button } from "@silsilalabs/ui";
import { SelectField } from "./ui/SelectField";

export function ownedExpenseHome(tx: Transaction, account?: Account): string | null {
  return tx.id && (tx.type === "expense" || tx.type === "income") && tx.account_id === account?.id &&
    account.household_owned === true && !tx.to_account_id && !tx.share_household_id &&
    !(tx.splits?.length) ? account.household_id ?? null : null;
}

export function OwnedExpenseCategoryDialog({ transaction, categories, save, close }: {
  transaction: Transaction;
  categories: Category[];
  save: (category: Category | null) => Promise<void>;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const current = categories.find((c) => c.id === transaction.category_id);
  const [selected, setSelected] = useState(current?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} className="modal" aria-labelledby="owned-expense-category-title"
      onCancel={(event) => { event.preventDefault(); if (!busy) close(); }}>
      <div className="modal-head"><h2 id="owned-expense-category-title">{uiText("Household category")}</h2></div>
      <form onSubmit={async (event) => {
        event.preventDefault();
        if (busy || selected === (current?.id ?? "")) return;
        const category = categories.find((c) => c.id === selected);
        if (!category && (selected || !current)) return;
        setBusy(true);
        setError("");
        try {
          await save(category ?? null);
          close();
        } catch (err) {
          setError(errorMessage(err));
          setBusy(false);
        }
      }}>
        <p className="muted small">{uiText("Only the category changes. The amount, account and history stay the same.")}</p>
        <SelectField
          label={uiText("Choose a household category")}
          value={selected}
          disabled={busy}
          onChange={(ev) => setSelected(ev.target.value)}
        >
          <option value="" disabled={!current}>{uiText(current ? "Remove household category" : CATEGORY_EMPTY_LABELS.choose)}</option>
          <CategoryOptions categories={categories} includeOwned />
        </SelectField>
        {error && <p role="alert">{error}</p>}
        <div className="modal-actions">
          <Button variant="secondary" type="button" disabled={busy} onClick={close}>{uiText("Cancel")}</Button>
          <Button
            variant="primary"
            type="submit"
            disabled={busy || selected === (current?.id ?? "")}
          >{uiText("Save category")}</Button>
        </div>
      </form>
    </dialog>
  );
}
