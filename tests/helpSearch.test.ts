import { test } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  getHelpArticleById,
  HELP_ARTICLES,
  parseHelpDeepLink,
  searchHelpArticles,
} from "../src/help/articles.ts";
import {
  collectAllTourTargets,
  isValidTourId,
  SHORT_TOURS,
} from "../src/onboarding/tours.ts";

async function collectTsxFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectTsxFiles(full)));
    } else if (entry.name.endsWith(".tsx")) {
      files.push(full);
    }
  }
  return files;
}

test("Help search matches English titles, summaries, bodies, and tags case- and accent-insensitively", () => {
  const all = searchHelpArticles("", "en");
  assert.equal(all.length, HELP_ARTICLES.length);

  const budgetHits = searchHelpArticles("BUDGET", "en");
  assert.ok(budgetHits.some((a) => a.id === "budgets"));
  assert.ok(budgetHits.some((a) => a.id === "budgets-vs-actual"));

  const accentHits = searchHelpArticles("café", "en");
  assert.equal(accentHits.length, 0); // no article mentions café directly
  const presetHits = searchHelpArticles("CSV présèt", "en");
  assert.ok(presetHits.some((a) => a.id === "csv-pdf-import"));

  const fxHits = searchHelpArticles("estimated exchange", "en");
  assert.ok(fxHits.some((a) => a.id === "estimated-vs-confirmed"));

  const none = searchHelpArticles("xyznonexistentterm123", "en");
  assert.equal(none.length, 0);
});

test("Help search works in Arabic with diacritic and alef normalization", () => {
  const budgetAr = searchHelpArticles("الميزانيات", "ar");
  assert.ok(budgetAr.some((a) => a.id === "budgets"));
  assert.ok(budgetAr.some((a) => a.id === "budgets-vs-actual"));

  const smsAr = searchHelpArticles("رسائل البنك", "ar");
  assert.ok(smsAr.some((a) => a.id === "android-sms-capture"));

  // Normalized alef / diacritics
  const lockAr = searchHelpArticles("قُفْل التطبيق", "ar");
  assert.ok(lockAr.some((a) => a.id === "app-lock"));
});

test("Help deep link parser returns valid article ids and rejects unknown ones", () => {
  assert.equal(parseHelpDeepLink("?help=budgets"), "budgets");
  assert.equal(parseHelpDeepLink("?apk=1&help=inbox-triage"), "inbox-triage");
  assert.equal(parseHelpDeepLink("?help=does-not-exist"), null);
  assert.equal(parseHelpDeepLink(""), null);
});

test("every Help article tourId exists in tours.ts and every related id exists", () => {
  const ids = new Set(HELP_ARTICLES.map((a) => a.id));
  assert.equal(ids.size, HELP_ARTICLES.length, "Article IDs must be unique");

  const faqCount = HELP_ARTICLES.filter((a) => a.section === "faq").length;
  assert.ok(
    faqCount >= 10 && faqCount <= 15,
    `Expected 10-15 FAQ articles, found ${faqCount}`,
  );

  for (const article of HELP_ARTICLES) {
    if (article.tourId) {
      assert.ok(
        isValidTourId(article.tourId),
        `Article "${article.id}" references unknown tourId "${article.tourId}"`,
      );
      assert.ok(
        SHORT_TOURS[article.tourId].length > 0,
        `Tour "${article.tourId}" referenced by "${article.id}" has no steps`,
      );
    }
    for (const rel of article.related) {
      assert.ok(
        getHelpArticleById(rel),
        `Article "${article.id}" references unknown related article "${rel}"`,
      );
    }
  }
});

test("every data-tour target named in tours.ts appears in at least one .tsx file", async () => {
  const srcDir = fileURLToPath(new URL("../src", import.meta.url));
  const tsxFiles = await collectTsxFiles(srcDir);
  const sources = await Promise.all(
    tsxFiles.map((file) => readFile(file, "utf8")),
  );
  const combined = sources.join("\n");

  const targets = collectAllTourTargets();
  assert.ok(targets.length > 0, "Expected at least one data-tour target");

  for (const target of targets) {
    const found =
      combined.includes(`"${target}"`) ||
      combined.includes(`'${target}'`) ||
      combined.includes(`\`${target}\``);
    assert.ok(
      found,
      `data-tour target "${target}" from src/onboarding/tours.ts was not found in any src/**/*.tsx file`,
    );
  }
});
