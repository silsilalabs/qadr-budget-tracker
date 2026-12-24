import { formatCurrency, mainCurrency } from "./currency.ts";

// The current language and what depends only on it. Kept apart from i18n.ts, which brings
// React and every translation, so the server's `api` function can use the money logic alone.

export type Locale = "en" | "ar";

/** Read-only for others: change it with setCurrentLocale (or setGlobalLocale in i18n.ts). */
export let currentLocale: Locale = "en";

export function setCurrentLocale(locale: Locale): void {
  currentLocale = locale;
}

export function formatLocalizedCurrency(
  minorUnits: number,
  currency: string = mainCurrency(),
  locale: Locale = currentLocale,
): string {
  return formatCurrency(minorUnits, currency, locale === "ar" ? "ar-AE" : "en-AE");
}
