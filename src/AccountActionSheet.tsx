import { useLayoutEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { translateText as uiText } from "./i18n";
import { IconButton } from "@silsilalabs/ui";

export function AccountActionSheet({
  name,
  description,
  onClose,
  children,
}: {
  name: string;
  description: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const trigger = document.activeElement;
    dialog.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus({ preventScroll: true });
      document.body.style.overflow = overflow;
    };
  }, []);
  return (
    <dialog
      ref={dialogRef}
      className="m-account-dialog"
      aria-label={name}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="m-sheet">
        <div className="m-sheet-handle" aria-hidden />
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ fontSize: 16, fontWeight: 800 }}>{name}</div>
            <div
              className="m-num"
              style={{ fontSize: 12.5, color: "var(--m-muted)" }}
            >
              {description}
            </div>
          </div>
          <IconButton
            icon={X}
            label={uiText("Close")}
            variant="ghost"
            size="sm"
            type="button"
            onClick={onClose}
          />
        </div>

        {children}
      </div>
    </dialog>
  );
}
