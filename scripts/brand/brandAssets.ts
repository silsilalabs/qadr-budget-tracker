// Builds every file that carries the app's name, logo or colours from the brand/ folder.
// `npm run brand` writes them (scripts/brand/apply-brand.ts); tests/brand.test.ts checks
// that the committed copies still match. See BRANDING.md.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const BRAND_DIR = join(ROOT, "brand");

export interface Brand {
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
  /** Shown on the public privacy policy page. Optional: the Contact section is left out without it. */
  contactEmail?: string;
}

export interface ThemeColors {
  primary: string;
  iconBg: string;
  canvas: string;
  canvasDark: string;
  text: string;
  muted: string;
  onPrimary: string;
}

const REQUIRED: (keyof Brand)[] = [
  "name",
  "nameAr",
  "fullName",
  "fullNameAr",
  "tagline",
  "description",
  "storeDescription",
  "siteUrl",
  "logo",
];

export function readBrand(root = ROOT): Brand {
  const raw = JSON.parse(readFileSync(join(root, "brand/brand.config.json"), "utf8"));
  for (const key of REQUIRED) {
    if (typeof raw[key] !== "string" || !raw[key].trim()) {
      throw new Error(`brand/brand.config.json needs a "${key}" value.`);
    }
  }
  const brand = { ...raw, logoMaskable: raw.logoMaskable || raw.logo } as Brand;
  for (const file of [brand.logo, brand.logoMaskable]) {
    if (!existsSync(join(root, "brand", file))) {
      throw new Error(`brand/${file} is named in brand.config.json but doesn't exist.`);
    }
  }
  return brand;
}

function block(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`brand/theme.css has no "${selector} {" block.`);
  return css.slice(start, css.indexOf("}", start));
}

function hex(cssBlock: string, token: string): string {
  const match = cssBlock.match(new RegExp(`${token}:\\s*(#[0-9a-fA-F]{6})\\b`));
  if (!match) {
    throw new Error(`brand/theme.css must set ${token} to a #RRGGBB colour (needed for the app icon and browser colours).`);
  }
  return match[1].toUpperCase();
}

export function readThemeColors(root = ROOT): ThemeColors {
  const css = readFileSync(join(root, "brand/theme.css"), "utf8");
  const light = block(css, ":root");
  const dark = block(css, ':root[data-theme="dark"]');
  return {
    primary: hex(light, "--sl-primary"),
    iconBg: hex(light, "--sl-icon-bg"),
    canvas: hex(light, "--sl-canvas"),
    canvasDark: hex(dark, "--sl-canvas"),
    text: hex(light, "--sl-text"),
    muted: hex(light, "--sl-muted"),
    onPrimary: hex(light, "--sl-on-primary"),
  };
}

function xml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "\\'");
}

/** Values the Vite plugin puts into index.html (%BRAND_…% placeholders). */
export function htmlValues(brand: Brand, colors: ThemeColors): Record<string, string> {
  const site = brand.siteUrl.replace(/\/+$/, "");
  return {
    BRAND_NAME: brand.name,
    BRAND_FULL_NAME: brand.fullName,
    BRAND_DESCRIPTION: `${brand.fullName}. ${brand.tagline} ${brand.description}`,
    BRAND_SITE_URL: `${site}/`,
    BRAND_OG_IMAGE: `${site}/og.png`,
    BRAND_THEME_COLOR: colors.primary,
  };
}

export function fillHtml(html: string, values: Record<string, string>): string {
  return html.replace(/%(BRAND_[A-Z_]+)%/g, (whole, key: string) => {
    const value = values[key];
    if (value === undefined) throw new Error(`index.html uses ${whole}, which the brand plugin doesn't know.`);
    return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
  });
}

function labelledSvg(svg: string, label: string): string {
  const safe = label.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
  if (/aria-label="[^"]*"/.test(svg)) return svg.replace(/aria-label="[^"]*"/, `aria-label="${safe}"`);
  return svg.replace(/<svg\b/, `<svg aria-label="${safe}"`);
}

function manifest(brand: Brand, colors: ThemeColors): string {
  const data = {
    id: "/",
    name: brand.fullName,
    short_name: brand.name,
    description: brand.storeDescription,
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: colors.canvas,
    theme_color: colors.primary,
    icons: [
      { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      {
        name: "Add transaction",
        short_name: "Quick add",
        description: "Quickly log an expense or income in AED",
        url: "/?quickadd=1",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
    share_target: {
      action: "/",
      method: "GET",
      params: { title: "title", text: "text", url: "url" },
    },
  };
  return `${JSON.stringify(data, null, 2)}\n`;
}

const GENERATED = "Written by `npm run brand` from the brand/ folder. Edit brand/brand.config.json instead.";

function androidStrings(brand: Brand, packageName: string): string {
  return `<?xml version='1.0' encoding='utf-8'?>
<!-- ${GENERATED} -->
<resources>
    <string name="app_name">${xml(brand.fullName)}</string>
    <string name="title_activity_main">${xml(brand.fullName)}</string>
    <string name="brand_name">${xml(brand.name)}</string>
    <string name="package_name">${packageName}</string>
    <string name="custom_url_scheme">${packageName}</string>
</resources>
`;
}

function androidColors(colors: ThemeColors): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<!-- Written by \`npm run brand\` from brand/theme.css. -->
<resources>
    <color name="colorPrimary">${colors.primary}</color>
    <color name="colorPrimaryDark">${colors.iconBg}</color>
    <color name="colorAccent">${colors.primary}</color>
</resources>
`;
}

function androidLauncherBackground(colors: ThemeColors): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<!-- Written by \`npm run brand\` from the icon background colour in brand/theme.css. -->
<resources>
    <color name="ic_launcher_background">${colors.iconBg}</color>
</resources>
`;
}

function edgeBrand(brand: Brand, colors: ThemeColors): string {
  return `// ${GENERATED}
export const BRAND_NAME = ${JSON.stringify(brand.name)};
export const BRAND_FULL_NAME = ${JSON.stringify(brand.fullName)};
/** Light theme colours from brand/theme.css, for emails. */
export const BRAND_COLORS = {
  primary: "${colors.primary}",
  text: "${colors.text}",
  muted: "${colors.muted}",
};
`;
}

const SW_LINE = /^const BRAND_NAME = .*$/m;

function serviceWorker(current: string, brand: Brand): string {
  if (!SW_LINE.test(current)) throw new Error("public/sw.js lost its `const BRAND_NAME = …` line.");
  return current.replace(SW_LINE, `const BRAND_NAME = ${JSON.stringify(brand.name)}; // Written by \`npm run brand\`.`);
}

export const ANDROID_PACKAGE = "com.silsilalabs.budget";

/** Every text file that carries the brand, keyed by path from the repo root. */
export function textOutputs(root = ROOT): Map<string, string> {
  const brand = readBrand(root);
  const colors = readThemeColors(root);
  const read = (path: string) => readFileSync(join(root, path), "utf8");
  return new Map([
    ["public/icons/icon.svg", labelledSvg(read(`brand/${brand.logo}`), brand.name)],
    ["public/icons/icon-maskable.svg", labelledSvg(read(`brand/${brand.logoMaskable}`), brand.name)],
    ["public/manifest.webmanifest", manifest(brand, colors)],
    ["public/sw.js", serviceWorker(read("public/sw.js"), brand)],
    ["supabase/functions/_shared/brand.ts", edgeBrand(brand, colors)],
    ["android/app/src/main/res/values/strings.xml", androidStrings(brand, ANDROID_PACKAGE)],
    ["android/app/src/main/res/values/colors.xml", androidColors(colors)],
    ["android/app/src/main/res/values/ic_launcher_background.xml", androidLauncherBackground(colors)],
  ]);
}

/** Changes whenever anything that the PNG icons, splash screens or link preview show changes. */
export function rasterInputsHash(root = ROOT): string {
  const brand = readBrand(root);
  const colors = readThemeColors(root);
  const hash = createHash("sha256");
  hash.update(readFileSync(join(root, "brand", brand.logo)));
  hash.update(readFileSync(join(root, "brand", brand.logoMaskable)));
  hash.update(JSON.stringify([brand.fullName, colors.canvas, colors.iconBg, RASTER_VERSION]));
  return hash.digest("hex");
}

/** Bump when the drawing code in apply-brand.ts changes, so the images get redrawn. */
export const RASTER_VERSION = 1;
export const STAMP_PATH = "brand/.generated-images";
