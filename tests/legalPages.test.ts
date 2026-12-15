import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readBrand, ROOT } from "../scripts/brand/brandAssets.ts";
import {
  buildLegalPages,
  fillLegalMarkdown,
  legalPageTheme,
  markdownToHtml,
} from "../scripts/store/legalPages.ts";

const brand = readBrand();

test("the privacy and account deletion pages are built for /privacy and /delete-account", () => {
  const files = buildLegalPages().map(([file]) => file);
  assert.deepEqual(files, ["privacy/index.html", "delete-account/index.html"]);
});

test("published pages have no draft notes, placeholders or unfilled brackets", () => {
  for (const [file, html] of buildLegalPages()) {
    const text = html.replace(/<style>[\s\S]*?<\/style>/, "");
    assert.doesNotMatch(text, /\{app\}|\{contactEmail\}/, `${file} still has a placeholder.`);
    assert.doesNotMatch(text, /\[[^\]]*\]/, `${file} still has a [bracketed] part to fill in.`);
    assert.doesNotMatch(text, /Draft/i, `${file} still has its draft note.`);
    assert.match(text, new RegExp(brand.name), `${file} should name the app.`);
  }
});

test("pages load nothing that needs a sign-in or a script", () => {
  for (const [file, html] of buildLegalPages()) {
    assert.doesNotMatch(html, /<script/i, `${file} should be plain HTML.`);
    assert.doesNotMatch(html, /supabase\.co|pocketbase|pb\./i, `${file} should not reach the backend.`);
  }
});

test("the policy page covers SMS and notification reading for the Play declaration", () => {
  const privacy = buildLegalPages().find(([file]) => file.startsWith("privacy/"))![1];
  assert.match(privacy, /Bank SMS and notifications/);
  assert.match(privacy, /never sends text messages/);
  assert.match(privacy, /href="\/delete-account"/);
  if (brand.contactEmail) assert.match(privacy, new RegExp(`mailto:${brand.contactEmail}`));
});

test("markdown lists keep wrapped lines with their item", () => {
  const html = markdownToHtml("- **One:** first line\n  carries on\n- Two\n\n1. Step");
  assert.equal(
    html,
    "<ul>\n  <li><strong>One:</strong> first line carries on</li>\n  <li>Two</li>\n</ul>\n<ol>\n  <li>Step</li>\n</ol>",
  );
});

test("markdown escapes HTML and only links to safe addresses", () => {
  assert.equal(markdownToHtml("a <b> & [x](javascript:void)"), '<p>a &lt;b&gt; &amp; <a href="#">x</a></p>');
  assert.equal(markdownToHtml("[home](/)"), '<p><a href="/">home</a></p>');
});

test("the Contact section shows the contact email, or is left out without one", () => {
  const md = "# T\n\n## Changes\n\nText.\n\n## Contact\n\nWrite to {contactEmail}\n";
  const without = fillLegalMarkdown(md, { ...brand, contactEmail: "" });
  assert.doesNotMatch(without, /Contact/);
  assert.match(without, /## Changes\n\nText\./);
  const withEmail = fillLegalMarkdown(md, { ...brand, contactEmail: "help@example.com" });
  assert.match(withEmail, /\[help@example\.com\]\(mailto:help@example\.com\)/);
});

test("the page follows the brand theme in light and dark mode", () => {
  const theme = legalPageTheme(readFileSync(join(ROOT, "brand/theme.css"), "utf8"));
  assert.match(theme, /--sl-primary/);
  assert.match(theme, /@media \(prefers-color-scheme: dark\)/);
});
