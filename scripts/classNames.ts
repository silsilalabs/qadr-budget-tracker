// Finds class names used in .tsx files that no stylesheet defines.
// Run with `npm run check:classes`; `tests/classNames.test.ts` runs the same check.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";

export type ClassUse = { name: string; file: string };

/** Every class selector (`.foo`) in a stylesheet, comments and strings ignored. */
export function cssClassSelectors(css: string): Set<string> {
  const stripped = css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/url\([^)]*\)/g, "")
    .replace(/"[^"]*"|'[^']*'/g, '""');
  const out = new Set<string>();
  // Only look at selector text, not declarations (which may contain numbers like `.5rem`).
  for (const block of stripped.split("}")) {
    const selector = block.split("{").slice(-2, -1)[0] ?? "";
    for (const m of selector.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) out.add(m[1]);
  }
  return out;
}

/** Returns the text of a balanced `{ ... }` expression that starts at `start` (the `{`). */
function balancedExpression(src: string, start: number): string {
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    const ch = src[i];
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return src.slice(start + 1, i);
    } else if (ch === "`" || ch === '"' || ch === "'") {
      i = skipString(src, i);
    }
  }
  return src.slice(start + 1);
}

function skipString(src: string, start: number): number {
  const quote = src[start];
  for (let i = start + 1; i < src.length; i++) {
    if (src[i] === "\\") {
      i++;
      continue;
    }
    if (quote === "`" && src[i] === "$" && src[i + 1] === "{") {
      // Jump to the `}` that closes the interpolation.
      i = i + 2 + balancedExpression(src, i + 1).length;
      continue;
    }
    if (src[i] === quote) return i;
  }
  return src.length;
}

const DYNAMIC = "\u0000";

/** Static class tokens inside a string or template literal body. */
function tokensFromLiteral(body: string): string[] {
  let text = "";
  const nested: string[] = [];
  for (let i = 0; i < body.length; i++) {
    if (body[i] === "$" && body[i + 1] === "{") {
      const expr = balancedExpression(body, i + 1);
      // Literals nested inside the interpolation (`${on ? "active" : ""}`) are class names too.
      nested.push(...tokensFromExpression(expr));
      text += DYNAMIC;
      i += expr.length + 2;
      continue;
    }
    text += body[i];
  }
  // A token glued to an interpolation (`is-${side}`) is built at runtime: skip it.
  const own = text
    .split(/\s+/)
    .filter((t) => t && !t.includes(DYNAMIC) && /^-?[_a-zA-Z][\w-]*$/.test(t));
  return [...own, ...nested];
}

/** String literals in a JSX expression, e.g. `cond ? "a b" : ""` or `["x", y && "z"].join(" ")`. */
function tokensFromExpression(expr: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      const end = skipString(expr, i);
      const body = expr.slice(i + 1, end);
      // Skip literals that are clearly not class names (e.g. `.join(" ")`, comparisons with ids).
      const prev = expr.slice(Math.max(0, i - 12), i);
      if (!/(===|!==|==|!=)\s*$/.test(prev) && !/join\(\s*$/.test(prev)) {
        out.push(...tokensFromLiteral(body));
      }
      i = end;
    }
  }
  return out;
}

/** Every static class token used in `className=` attributes of a .tsx source. */
export function classNamesInTsx(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/className=/g)) {
    const at = m.index! + m[0].length;
    const ch = src[at];
    if (ch === '"' || ch === "'") {
      const end = src.indexOf(ch, at + 1);
      out.push(...tokensFromLiteral(src.slice(at + 1, end)));
    } else if (ch === "{") {
      out.push(...tokensFromExpression(balancedExpression(src, at)));
    }
  }
  return out;
}

function walk(dir: string, ext: string, files: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path, ext, files);
    else if (entry.name.endsWith(ext)) files.push(path);
  }
  return files;
}

export type Allowlist = Record<string, string>;

export function findUnstyledClasses(root: string, allowlist: Allowlist) {
  const src = join(root, "src");
  const defined = new Set<string>();
  const uiCss = join(root, "node_modules/@silsilalabs/ui/dist/styles.css");
  try {
    for (const c of cssClassSelectors(readFileSync(uiCss, "utf8"))) defined.add(c);
  } catch {
    // @silsilalabs/ui stylesheet is optional in isolated fixtures
  }
  for (const file of walk(src, ".css")) {
    for (const c of cssClassSelectors(readFileSync(file, "utf8"))) defined.add(c);
  }
  const used = new Map<string, Set<string>>();
  for (const file of walk(src, ".tsx")) {
    const rel = relative(root, file).replaceAll("\\", "/");
    for (const name of classNamesInTsx(readFileSync(file, "utf8"))) {
      if (!used.has(name)) used.set(name, new Set());
      used.get(name)!.add(rel);
    }
  }
  const missing: { name: string; files: string[] }[] = [];
  for (const [name, files] of used) {
    if (!defined.has(name) && !(name in allowlist)) missing.push({ name, files: [...files].sort() });
  }
  const staleAllowlist = Object.keys(allowlist).filter((name) => !used.has(name) || defined.has(name));
  missing.sort((a, b) => a.name.localeCompare(b.name));
  return { missing, staleAllowlist };
}

export function loadAllowlist(root: string): Allowlist {
  const raw = JSON.parse(readFileSync(join(root, "tests/fixtures/class-allowlist.json"), "utf8"));
  const out: Allowlist = {};
  for (const [name, reason] of Object.entries(raw)) {
    if (name.startsWith("$")) continue;
    out[name] = String(reason);
  }
  return out;
}

export function formatReport(result: ReturnType<typeof findUnstyledClasses>): string {
  const lines: string[] = [];
  for (const { name, files } of result.missing) {
    lines.push(`class "${name}" used in ${files.join(", ")} has no CSS`);
  }
  for (const name of result.staleAllowlist) {
    lines.push(`allowlist entry "${name}" is no longer needed (unused, or now has CSS): remove it`);
  }
  return lines.join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.cwd();
  const result = findUnstyledClasses(root, loadAllowlist(root));
  const report = formatReport(result);
  if (report) {
    console.error(report);
    console.error(
      "\nEvery className needs a CSS selector. Reuse an existing class, add the CSS, or (for a pure hook) add it to tests/fixtures/class-allowlist.json with a reason.",
    );
    process.exit(1);
  }
  console.log("All class names have CSS.");
}
