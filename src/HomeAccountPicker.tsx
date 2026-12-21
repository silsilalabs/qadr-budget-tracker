import { useState } from "react";
import type { Account } from "./domain";
import { useLocale } from "./i18n";
import { Button } from "@silsilalabs/ui";

/** Two full rows of four on a wide screen. */
export const HOME_ACCOUNT_LIMIT = 8;
/** Shown until the user picks their own. */
const HOME_ACCOUNT_DEFAULT = 4;

function readPicks(key: string): string[] | null {
  if (!key) return null;
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    if (Array.isArray(parsed))
      return [
        ...new Set(parsed.filter((id): id is string => typeof id === "string")),
      ].slice(0, HOME_ACCOUNT_LIMIT);
  } catch {
    // A blocked or stale local preference should never prevent opening Home.
  }
  return null;
}

export function useHomeAccountPicks(accounts: Account[], ownerScope: string) {
  const key = ownerScope ? `qadr.home.accounts.${ownerScope}` : "";
  const [override, setOverride] = useState<{
    key: string;
    ids: string[];
  } | null>(null);
  const saved = override?.key === key ? override.ids : readPicks(key);
  const ids = (
    saved ?? accounts.slice(0, HOME_ACCOUNT_DEFAULT).map((a) => a.id)
  ).filter((id) => accounts.some((a) => a.id === id));
  return {
    ids,
    picked: ids.flatMap((id) => accounts.find((a) => a.id === id) ?? []),
    save: (next: string[]) => {
      const ids = next.slice(0, HOME_ACCOUNT_LIMIT);
      setOverride({ key, ids });
      try {
        if (key) localStorage.setItem(key, JSON.stringify(ids));
      } catch {
        // Remain editable for this visit even when storage is unavailable.
      }
    },
  };
}

export function HomeAccountPicker({
  accounts,
  initial,
  onSave,
  onCancel,
}: {
  accounts: Account[];
  initial: string[];
  onSave: (ids: string[]) => void;
  onCancel: () => void;
}) {
  const { t } = useLocale();
  const [picks, setPicks] = useState(initial);
  return (
    <fieldset className="home-account-picker">
      <legend>{t("home.pickAccounts")}</legend>
      <p>{t("home.pickLimit", { count: picks.length, limit: HOME_ACCOUNT_LIMIT })}</p>
      <div className="home-account-picker-list">
        {accounts.map((a) => (
          <label key={a.id}>
            <input
              type="checkbox"
              checked={picks.includes(a.id)}
              disabled={
                !picks.includes(a.id) && picks.length >= HOME_ACCOUNT_LIMIT
              }
              onChange={(event) =>
                setPicks(
                  event.currentTarget.checked
                    ? [...picks, a.id]
                    : picks.filter((id) => id !== a.id),
                )
              }
            />
            <bdi>{a.name}</bdi>
          </label>
        ))}
      </div>
      <div className="home-account-actions">
        <Button variant="secondary" type="button" onClick={onCancel}>
          {t("home.cancel")}
        </Button>
        <Button variant="primary" type="button" onClick={() => onSave(picks)}>
          {t("home.save")}
        </Button>
      </div>
    </fieldset>
  );
}
