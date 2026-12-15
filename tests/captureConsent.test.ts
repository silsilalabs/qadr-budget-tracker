import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  appSender,
  appSenderPackage,
  bankAppSenderEntries,
  captureDisclosure,
  isAppSender,
  mixesSmsAndAppSenders,
  normalizeBankApps,
  senderDisplayName,
  smsPermissionDeniedMessage,
} from "../src/mobile/captureConsent.ts";
import { normalizeSender } from "../src/mobile/smsLinks.ts";
import { getGlobalLocale, setGlobalLocale, translateText } from "../src/i18n.ts";

const BANK_APPS = [
  { packageName: "com.example.bank", label: "Example Bank" },
  { packageName: "com.example.wallet", label: "Example Wallet" },
];

test("the SMS disclosure says what is read, what is kept and what leaves the phone", () => {
  const text = [captureDisclosure("sms").intro, ...captureDisclosure("sms").points].join(" ");
  assert.match(text, /bank senders you link/);
  assert.match(text, /never stored/);
  assert.match(text, /stays on this device/);
  assert.match(text, /transaction details/);
  assert.match(text, /never sends SMS/);
  assert.match(text, /turn off SMS access/);
});

test("the notification disclosure explains what it can't read", () => {
  const points = captureDisclosure("notification").points.join(" ");
  assert.match(points, /bank apps you pick/);
  assert.match(points, /Only new notifications/);
  assert.match(points, /one-time codes/);
  assert.equal(captureDisclosure("notification").acceptLabel, "Continue to Android settings");
});

test("the Play build's denial message doesn't point to a sideloaded APK", () => {
  assert.match(smsPermissionDeniedMessage("direct"), /Allow restricted settings/);
  assert.doesNotMatch(smsPermissionDeniedMessage("play"), /sideload|APK|restricted/i);
  assert.match(smsPermissionDeniedMessage("play"), /notifications/);
});

test("bank app senders round-trip through link normalization", () => {
  const stored = normalizeSender(appSender("com.example.bank"));
  assert.equal(stored, "APP:COM.EXAMPLE.BANK");
  assert.ok(isAppSender(stored));
  assert.ok(!isAppSender("ADCBALERT"));
  assert.equal(appSenderPackage(stored), "com.example.bank");
  assert.equal(appSenderPackage("ADCB"), null);
  assert.equal(senderDisplayName(stored, BANK_APPS), "Example Bank");
  assert.equal(senderDisplayName("APP:COM.OTHER.APP", BANK_APPS), "com.other.app");
  assert.equal(senderDisplayName("ADCB", BANK_APPS), "ADCB");
});

test("picked bank apps join the sender picker once", () => {
  const first = bankAppSenderEntries(BANK_APPS);
  assert.equal(first.length, 2);
  assert.equal(first[0].address, "Example Bank");
  assert.equal(first[0].messageCount, 0);
  const again = bankAppSenderEntries(BANK_APPS, first);
  assert.equal(again.length, 0);
});

test("linking a bank's SMS and its app together is flagged", () => {
  assert.ok(mixesSmsAndAppSenders(["ADCB", "APP:COM.EXAMPLE.BANK"]));
  assert.ok(!mixesSmsAndAppSenders(["ADCB", "ENBD"]));
  assert.ok(!mixesSmsAndAppSenders(["APP:COM.EXAMPLE.BANK"]));
});

test("picked bank apps are de-duplicated, trimmed and capped", () => {
  const many = Array.from({ length: 25 }, (_, i) => ({
    packageName: `com.example.app${i}`,
    label: ` App ${i} `,
  }));
  const tidy = normalizeBankApps([
    { packageName: "com.example.bank", label: "" },
    { packageName: "com.example.bank", label: "Duplicate" },
    ...many,
  ]);
  assert.equal(tidy.length, 20);
  assert.deepEqual(tidy[0], { packageName: "com.example.bank", label: "com.example.bank" });
  assert.equal(tidy[1].label, "App 0");
});

function userFacingPhrases(): string[] {
  const phrases = new Set<string>();
  for (const route of ["sms", "notification"] as const) {
    const c = captureDisclosure(route);
    for (const p of [c.title, c.intro, ...c.points, c.acceptLabel, c.declineLabel]) phrases.add(p);
  }
  phrases.add(smsPermissionDeniedMessage("direct"));
  phrases.add(smsPermissionDeniedMessage("play"));
  for (const file of ["../src/CaptureDisclosure.tsx", "../src/NotificationCaptureCard.tsx"]) {
    const src = readFileSync(new URL(file, import.meta.url), "utf8");
    for (const m of src.matchAll(/uiText\(\s*"([^"]+)"/g)) phrases.add(m[1]);
    // Status sentences picked into a variable before uiText.
    for (const m of src.matchAll(/summary\s*=\s*"([^"]+)"|\?\s*"([^"]+)"\s*:\s*"([^"]+)"/g)) {
      for (const g of m.slice(1)) if (g && /^[A-Z{]/.test(g) && /\s/.test(g)) phrases.add(g);
    }
  }
  return [...phrases];
}

test("every capture phrase has an Arabic translation", () => {
  const before = getGlobalLocale();
  setGlobalLocale("ar");
  try {
    const phrases = userFacingPhrases();
    assert.ok(phrases.length > 30);
    const missing = phrases.filter((p) => !/[\u0600-\u06FF]/.test(translateText(p)));
    assert.deepEqual(missing, []);
  } finally {
    setGlobalLocale(before);
  }
});
