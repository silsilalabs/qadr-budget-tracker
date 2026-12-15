import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NATIVE_AUTH_REDIRECT } from "../src/supabaseBackend.ts";

// Every Android build signs in through sifr://. The manifest keeps qadr:// so
// older links and in-app notification links still open the app.
test("the Android sign-in return address uses the sifr scheme", () => {
  assert.equal(NATIVE_AUTH_REDIRECT, "sifr://auth-callback");
});

test("the Android manifest registers both the sifr and qadr schemes", () => {
  const manifest = readFileSync(
    new URL("../android/app/src/main/AndroidManifest.xml", import.meta.url),
    "utf8",
  );
  assert.match(manifest, /<data android:scheme="sifr"\s*\/>/);
  assert.match(manifest, /<data android:scheme="qadr"\s*\/>/);
});

test("the native plugin accepts sign-in links on the sifr scheme", () => {
  const plugin = readFileSync(
    new URL(
      "../android/app/src/main/java/com/silsilalabs/qadr/sms/QadrSmsPlugin.kt",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(plugin, /APP_SCHEMES\s*=\s*setOf\("sifr",\s*"qadr"\)/);
});
