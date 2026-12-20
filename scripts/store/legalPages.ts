// Builds the public privacy policy and account deletion pages from the Markdown in store/.
// `vite build` writes them to dist/privacy/index.html and dist/delete-account/index.html,
// so the web app serves them at /privacy and /delete-account as plain HTML: no sign-in,
// no JavaScript, and nothing from the app's own code. Google Play links to both.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readBrand, ROOT, type Brand } from "../brand/brandAssets.ts";

export interface LegalPage {
  /** Path inside dist/, e.g. "privacy/index.html". */
  file: string;
  /** Markdown source inside the repository. */
  source: string;
}

export const LEGAL_PAGES: LegalPage[] = [
  { file: "privacy/index.html", source: "store/privacy-policy.md" },
  { file: "delete-account/index.html", source: "store/account-deletion.md" },
];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Bold, italic and links, on text that is already HTML-escaped. */
function inline(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[\s(])_(.+?)_(?=[\s.,;:)]|$)/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_match, label: string, href: string) => {
      const safe = /^(\/|https:\/\/|mailto:)/.test(href) ? href : "#";
      return `<a href="${safe}">${label}</a>`;
    });
}

/**
 * The small part of Markdown the store documents use: # and ## headings, paragraphs,
 * "- " and "1. " lists (an item can wrap onto indented lines), **bold**, _italic_
 * and [links](/path).
 */
export function markdownToHtml(markdown: string): string {
  const out: string[] = [];
  let paragraph: string[] = [];
  let list: { tag: "ul" | "ol"; items: string[] } | null = null;

  const flushParagraph = () => {
    if (paragraph.length) out.push(`<p>${inline(escapeHtml(paragraph.join(" ")))}</p>`);
    paragraph = [];
  };
  const flushList = () => {
    if (list) {
      const items = list.items.map((item) => `  <li>${inline(escapeHtml(item))}</li>`).join("\n");
      out.push(`<${list.tag}>\n${items}\n</${list.tag}>`);
    }
    list = null;
  };

  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trimEnd();
    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    const bullet = line.match(/^(-|\d+\.)\s+(.*)$/);
    if (!line.trim()) {
      flushParagraph();
      flushList();
    } else if (heading) {
      flushParagraph();
      flushList();
      const level = heading[1].length;
      out.push(`<h${level}>${inline(escapeHtml(heading[2]))}</h${level}>`);
    } else if (bullet) {
      flushParagraph();
      const tag = bullet[1] === "-" ? "ul" : "ol";
      if (list && list.tag !== tag) flushList();
      if (!list) list = { tag, items: [] };
      list.items.push(bullet[2]);
    } else if (list && /^\s+\S/.test(line)) {
      list.items[list.items.length - 1] += ` ${line.trim()}`;
    } else {
      flushList();
      paragraph.push(line.trim());
    }
  }
  flushParagraph();
  flushList();
  return out.join("\n");
}

/** Fills {app} and {contactEmail}. With no contact email set, the Contact section is left out. */
export function fillLegalMarkdown(markdown: string, brand: Brand): string {
  const email = (brand.contactEmail ?? "").trim();
  let text = markdown;
  if (email) {
    text = text.replace(/\{contactEmail\}/g, `[${email}](mailto:${email})`);
  } else {
    text = text.replace(/^## Contact\n[\s\S]*?(?=^## |(?![\s\S]))/m, "");
  }
  return text.replace(/\{app\}/g, brand.name);
}

/** The theme's light colours, plus its dark colours for devices set to dark mode. */
export function legalPageTheme(themeCss = "", root = ROOT): string {
  const tokens = JSON.parse(
    readFileSync(join(root, "node_modules/@silsilalabs/tokens/tokens.json"), "utf8"),
  ) as {
    shared: Record<string, string>;
    modes: { light: Record<string, string>; dark: Record<string, string> };
    brands: { sifr: { light: Record<string, string>; dark: Record<string, string> } };
  };
  const lightTokens = { ...tokens.modes.light, ...tokens.brands.sifr.light };
  const darkTokens = { ...tokens.modes.dark, ...tokens.brands.sifr.dark };
  const lightVars = [
    `  --sl-font-ui: ${tokens.shared["font-ui"]};`,
    `  --sl-radius-control: ${tokens.shared["radius-control"]};`,
    `  --sl-radius-card: ${tokens.shared["radius-card"]};`,
    ...Object.entries(lightTokens).map(([k, v]) => `  --sl-${k}: ${v};`),
  ].join("\n");
  const darkVars = Object.entries(darkTokens)
    .map(([k, v]) => `    --sl-${k}: ${v};`)
    .join("\n");
  const extraLight = themeCss.match(/:root\s*\{([\s\S]*?)\}/)?.[1] ?? "";
  const extraDark = themeCss.match(/:root\[data-theme="dark"\]\s*\{([\s\S]*?)\}/)?.[1] ?? "";
  return `:root {\n${lightVars}${extraLight ? `\n${extraLight}` : ""}\n}\n@media (prefers-color-scheme: dark) {\n  :root {\n${darkVars}${extraDark ? `\n${extraDark}` : ""}\n  }\n}`;
}

const PAGE_CSS = `
* { box-sizing: border-box; }
body {
  margin: 0;
  background: var(--sl-canvas);
  color: var(--sl-text);
  font-family: var(--sl-font-ui);
  font-size: 16px;
  line-height: 1.6;
}
.legal-top {
  display: flex;
  align-items: center;
  gap: 12px;
  max-width: 760px;
  margin: 0 auto;
  padding: 20px 20px 0;
}
.legal-top img { width: 36px; height: 36px; border-radius: 10px; }
.legal-top a {
  color: var(--sl-text);
  font-weight: 700;
  text-decoration: none;
}
.legal-top .legal-open {
  margin-left: auto;
  padding: 8px 14px;
  border-radius: var(--sl-radius-control);
  background: var(--sl-primary);
  color: var(--sl-on-primary);
  font-size: 14px;
  font-weight: 600;
}
main {
  max-width: 760px;
  margin: 20px auto 48px;
  padding: 28px 24px;
  background: var(--sl-surface);
  border: 1px solid var(--sl-line);
  border-radius: var(--sl-radius-card);
}
h1 { margin: 0 0 12px; font-size: 28px; line-height: 1.25; }
h2 { margin: 32px 0 8px; font-size: 19px; }
p, li { color: var(--sl-text); }
ul, ol { padding-left: 22px; }
li { margin: 6px 0; }
a { color: var(--sl-primary); }
footer {
  max-width: 760px;
  margin: 0 auto 32px;
  padding: 0 20px;
  color: var(--sl-muted);
  font-size: 14px;
}
@media (max-width: 600px) {
  main { margin: 12px 8px 32px; padding: 20px 16px; }
  h1 { font-size: 24px; }
}`;

export function legalPageHtml(markdown: string, brand: Brand, themeCss: string): string {
  const body = markdownToHtml(fillLegalMarkdown(markdown, brand));
  const title = markdown.match(/^#\s+(.*)$/m)?.[1]?.replace(/\{app\}/g, brand.name) ?? brand.name;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="index, follow" />
    <title>${escapeHtml(title)}</title>
    <link rel="icon" href="/icons/icon.svg" type="image/svg+xml" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap" />
    <style>
${legalPageTheme(themeCss)}
${PAGE_CSS}
    </style>
  </head>
  <body>
    <header class="legal-top">
      <img src="/icons/icon.svg" alt="" />
      <a href="/">${escapeHtml(brand.fullName)}</a>
      <a class="legal-open" href="/">Open ${escapeHtml(brand.name)}</a>
    </header>
    <main>
${body}
    </main>
    <footer>${escapeHtml(brand.name)} is made by Silsila Labs.</footer>
  </body>
</html>
`;
}

/** Every legal page as [path inside dist/, HTML]. */
export function buildLegalPages(root = ROOT): [string, string][] {
  const brand = readBrand(root);
  const themeCss = readFileSync(join(root, "brand/theme.css"), "utf8");
  return LEGAL_PAGES.map(({ file, source }) => [
    file,
    legalPageHtml(readFileSync(join(root, source), "utf8"), brand, themeCss),
  ]);
}
