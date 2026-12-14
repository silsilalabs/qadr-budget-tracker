// The app's name and identity, read from brand/brand.config.json (see BRANDING.md).
// UI text writes the name as {app} (short name) or {appFull} (full name); t() and
// translateText() fill both in, so a rename never touches the translation tables.
import config from "../brand/brand.config.json" with { type: "json" };

export interface BrandConfig {
  name: string;
  nameAr: string;
  fullName: string;
  fullNameAr: string;
  tagline: string;
  description: string;
  storeDescription: string;
  siteUrl: string;
  logo: string;
  logoMaskable: string;
}

export const BRAND: BrandConfig = config;

/** Public path of the logo that `npm run brand` copies from brand/. */
export const BRAND_LOGO_SRC = "/icons/icon.svg";

export function brandName(locale: "en" | "ar" = "en"): string {
  return locale === "ar" ? BRAND.nameAr : BRAND.name;
}

export function brandFullName(locale: "en" | "ar" = "en"): string {
  return locale === "ar" ? BRAND.fullNameAr : BRAND.fullName;
}

/** Fills {app} and {appFull} in a UI string. */
export function withBrand(text: string, locale: "en" | "ar" = "en"): string {
  if (!text.includes("{app")) return text;
  return text
    .replaceAll("{appFull}", brandFullName(locale))
    .replaceAll("{app}", brandName(locale));
}

/** File-name prefix for downloads, from the brand name (e.g. "sifr"). */
export function brandFilePrefix(): string {
  return BRAND.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "export";
}
