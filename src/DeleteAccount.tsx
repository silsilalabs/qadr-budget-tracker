import { Alert, Button, IconButton } from "@silsilalabs/ui";
import { translateText as uiText } from "./i18n";
import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { errorMessage } from "./domain";

const CONFIRM_WORD = "DELETE";

export function DeleteAccountDialog({
  email,
  onClose,
  onDelete,
}: {
  email: string;
  onClose: () => void;
  onDelete: (progress: (step: string) => void) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const close = () => {
    if (!busy) onClose();
  };
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (typed.trim() !== CONFIRM_WORD) return;
    setBusy(true);
    setError("");
    try {
      await onDelete(setStep);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
      setStep("");
    }
  }
  return (
    <dialog
      ref={dialog}
      className="modal"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      aria-labelledby="delete-account-title"
    >
      <div className="modal-head">
        <div>
          <span className="eyebrow">{uiText("ACCOUNT")}</span>
          <h2 id="delete-account-title">{uiText("Delete my account")}</h2>
        </div>
        <IconButton
          icon={X}
          label={uiText("Close dialog")}
          variant="text"
          size="sm"
          disabled={busy}
          className="icon-button"
          onClick={close}
        />
      </div>
      <form onSubmit={submit}>
        <Alert tone="danger">
          {uiText("This permanently deletes")} <b>{email}</b>{" "}
          {uiText(
            "and everything in it: accounts, categories, transactions, recurring schedules, budgets, CSV presets and AI suggestion data. It can't be undone.",
          )}
        </Alert>
        <label>
          {" "}
          {uiText("Type")} {CONFIRM_WORD} {uiText("to confirm")}{" "}
          <input
            autoFocus
            autoComplete="off"
            value={typed}
            disabled={busy}
            onChange={(e) => setTyped(e.target.value)}
          />
        </label>
        {step && <p className="form-hint">{step}</p>}
        {error && <Alert tone="danger">{error}</Alert>}
        <div className="modal-actions">
          <Button variant="secondary" disabled={busy} onClick={close}>
            {uiText("Cancel")}
          </Button>
          <Button
            type="submit"
            variant="danger"
            loading={busy}
            disabled={busy || typed.trim() !== CONFIRM_WORD}
          >
            {busy ? uiText("Deleting…") : uiText("Delete everything")}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
