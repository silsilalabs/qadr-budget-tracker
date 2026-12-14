import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  fillHtml,
  htmlValues,
  rasterInputsHash,
  readBrand,
  readThemeColors,
  ROOT,
  STAMP_PATH,
  textOutputs,
} from "../scripts/brand/brandAssets.ts";
import { BRAND, withBrand } from "../src/brand.ts";
import { MESSAGES, t } from "../src/i18n.ts";

const FIX = "Run `npm run brand` (or push the branch and let the Brand assets workflow redraw the images).";

test("files written from the brand folder are up to date", () => {
  for (const [path, expected] of textOutputs()) {
    const actual = existsSync(join(ROOT, path)) ? readFileSync(join(ROOT, path), "utf8") : "(missing)";
    assert.equal(actual, expected, `${path} is out of date. ${FIX}`);
  }
});

test("generated Android XML has no double dash inside comments", () => {
  for (const [path, text] of textOutputs()) {
    if (!path.endsWith(".xml")) continue;
    for (const [, body] of text.matchAll(/<!--([\s\S]*?)-->/g)) {
      assert.doesNotMatch(body, /--/, `${path} has "--" in a comment, which Android's resource build rejects.`);
    }
  }
});

test("PNG icons were drawn from the current logo, name and colours", () => {
  const stamp = join(ROOT, STAMP_PATH);
  const actual = existsSync(stamp) ? readFileSync(stamp, "utf8").trim() : "(missing)";
  assert.equal(actual, rasterInputsHash(), `The app icons are out of date. ${FIX}`);
});

test("index.html takes its name, description and colours from the brand folder", () => {
  const html = readFileSync(join(ROOT, "index.html"), "utf8");
  const filled = fillHtml(html, htmlValues(readBrand(), readThemeColors()));
  assert.doesNotMatch(filled, /%BRAND_/);
  assert.match(filled, new RegExp(`<title>${BRAND.fullName}</title>`));
  assert.throws(() => fillHtml("%BRAND_NOPE%", {}), /BRAND_NOPE/);
});

test("withBrand fills the app name into English and Arabic text", () => {
  assert.equal(withBrand("Open {app}"), `Open ${BRAND.name}`);
  assert.equal(withBrand("Welcome to {appFull}"), `Welcome to ${BRAND.fullName}`);
  assert.equal(withBrand("افتح {app}", "ar"), `افتح ${BRAND.nameAr}`);
  assert.equal(t("brand.name", undefined, "en"), BRAND.name);
  assert.equal(t("brand.name", undefined, "ar"), BRAND.nameAr);
});

test("user-facing text names the app only through {app}", () => {
  const sources = [
    "src/i18n.ts",
    "src/arabicUi.ts",
    "src/help/helpI18n.ts",
    "src/onboarding/onboardingI18n.ts",
  ];
  for (const file of sources) {
    const code = readFileSync(join(ROOT, file), "utf8")
      .split("\n")
      .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
      .join("\n");
    assert.doesNotMatch(code, /\bQadr\b/, `${file} hard-codes "Qadr"; use {app} instead.`);
    assert.doesNotMatch(code, /(?<![؀-ۿ])ل?قدر(?![؀-ۿ])/, `${file} hard-codes قدر; use {app} instead.`);
  }
  for (const value of [...Object.values(MESSAGES.en), ...Object.values(MESSAGES.ar)]) {
    assert.doesNotMatch(value, /\bQadr\b/);
  }
});
