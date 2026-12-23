import { useMemo, useState } from "react";
import {
  mainCurrency,
  DEFAULT_RECENT_CURRENCIES,
  getCurrencyMeta,
  normalizeCurrencyCode,
  SUPPORTED_CURRENCIES,
  type CurrencyMeta,
} from "./currency";
import { translateText as uiText } from "./i18n";
import { SelectField } from "./ui/SelectField";

const RECENT_STORAGE_KEY = "qadr.recent_currencies";
const MAX_RECENT = 8;

export function loadRecentCurrencies(): string[] {
  try {
    const raw =
      typeof localStorage !== "undefined"
        ? localStorage.getItem(RECENT_STORAGE_KEY)
        : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const clean = parsed
          .filter((c): c is string => typeof c === "string" && /^[A-Z]{3}$/.test(c))
          .slice(0, MAX_RECENT);
        if (clean.length > 0) return clean;
      }
    }
  } catch {
    // Ignore storage errors in restricted environments.
  }
  return [...DEFAULT_RECENT_CURRENCIES];
}

export function recordRecentCurrency(code: string): string[] {
  const norm = normalizeCurrencyCode(code);
  const current = loadRecentCurrencies();
  const next = [norm, ...current.filter((c) => c !== norm)].slice(0, MAX_RECENT);
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage errors.
  }
  return next;
}

export function CurrencyPicker({
  value,
  onChange,
  disabled = false,
  id,
  name,
  ariaLabel,
  compact = false,
}: {
  value: string;
  onChange: (code: string) => void;
  disabled?: boolean;
  id?: string;
  name?: string;
  ariaLabel?: string;
  compact?: boolean;
}) {
  const code = normalizeCurrencyCode(value || mainCurrency());
  const [recents, setRecents] = useState<string[]>(() => loadRecentCurrencies());
  // The same searchable dropdown as accounts and categories: recent currencies
  // first, then the rest, each as "AED · UAE Dirham" so a code or a name finds it.
  const recentMetas = useMemo(
    () =>
      recents
        .map((c) => getCurrencyMeta(c))
        .filter((m): m is CurrencyMeta => Boolean(m)),
    [recents],
  );
  const recentSet = useMemo(() => new Set(recentMetas.map((m) => m.code)), [recentMetas]);
  const label = (m: CurrencyMeta) => `${m.code} · ${m.name}`;
  const known = SUPPORTED_CURRENCIES.some((c) => c.code === code);
  return (
    <SelectField
      className={`currency-picker${compact ? " currency-picker-compact" : ""}`}
      aria-label={ariaLabel ?? uiText("Currency")}
      searchable
      value={code}
      disabled={disabled}
      {...(id ? { id } : {})}
      {...(name ? { name } : {})}
      onChange={(e) => {
        const next = e.target.value;
        if (!next) return;
        setRecents(recordRecentCurrency(next));
        onChange(next);
      }}
    >
      {!known && <option value={code}>{code}</option>}
      {recentMetas.length > 0 && (
        <optgroup label={uiText("Recent")}>
          {recentMetas.map((m) => (
            <option key={`recent-${m.code}`} value={m.code}>
              {label(m)}
            </option>
          ))}
        </optgroup>
      )}
      <optgroup label={uiText("All currencies")}>
        {SUPPORTED_CURRENCIES.filter((c) => !recentSet.has(c.code)).map((m) => (
          <option key={m.code} value={m.code}>
            {label(m)}
          </option>
        ))}
      </optgroup>
    </SelectField>
  );
}
