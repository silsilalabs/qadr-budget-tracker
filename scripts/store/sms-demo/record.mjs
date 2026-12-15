// Drives the Play flavor on an Android emulator for the Play SMS declaration video
// (store/play-sms-declaration.md). Run by scripts/store/sms-demo/run.sh, which starts
// and stops the screen recording around the "scenes" step.
//
//   node scripts/store/sms-demo/record.mjs signin   # before recording
//   node scripts/store/sms-demo/record.mjs scenes   # while recording
//
// Sign-in details come from REVIEWER_EMAIL / REVIEWER_PASSWORD and are never printed.
// Without them the app is opened in demo mode, which is enough to check the script.
// Every SMS sent here is made up.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { _android as android } from "@playwright/test";

const PKG = "com.silsilalabs.budget";
const ACTIVITY = `${PKG}/com.silsilalabs.qadr.MainActivity`;
const OUT = process.env.DEMO_OUT || "store/out/sms-demo";
const BANK_SENDER = process.env.DEMO_BANK_SENDER || "+971500000101";
const OTHER_SENDER = process.env.DEMO_OTHER_SENDER || "+971500000202";
const ALERT = "Purchase of AED 42.50 with Debit Card ending 1234 at EXAMPLE CAFE, DUBAI. Avl Bal is AED 3,200.50";
const OLD_ALERT = "Purchase of AED 118.00 with Debit Card ending 1234 at SAMPLE GROCERY, DUBAI. Avl Bal is AED 3,243.00";
const OTHER_TEXT = "Your parcel is out for delivery today. Track it in the courier app.";

mkdirSync(OUT, { recursive: true });
const step = process.argv[2];
let shot = 0;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (msg) => console.log(`[demo] ${msg}`);

function adb(...args) {
  return execFileSync("adb", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}
const sh = (cmd) => adb("shell", cmd);

async function screenshot(name) {
  shot += 1;
  const file = `${OUT}/${step}-${String(shot).padStart(2, "0")}-${name}.png`;
  try {
    execFileSync("bash", ["-c", `adb exec-out screencap -p > '${file}'`]);
  } catch {
    log(`screenshot ${name} failed`);
  }
}

// Native UI (permission dialog, Settings) is read from a uiautomator dump, so no extra
// test app has to be installed on the emulator.
function dumpUi() {
  for (let i = 0; i < 3; i += 1) {
    let out = "";
    try {
      out = sh("rm -f /sdcard/ui.xml; uiautomator dump --compressed /sdcard/ui.xml 2>&1; cat /sdcard/ui.xml 2>/dev/null; true");
    } catch (err) {
      out = String(err?.stdout ?? err?.message ?? err);
    }
    const start = out.indexOf("<?xml");
    if (start >= 0) return out.slice(start);
    log(`uiautomator dump failed: ${out.trim().slice(0, 160)}`);
  }
  return "";
}
function findNode(xml, test) {
  for (const m of xml.matchAll(/<node [^>]*>/g)) {
    const node = m[0];
    const attr = (name) => node.match(new RegExp(` ${name}="([^"]*)"`))?.[1] ?? "";
    if (test(attr)) {
      const [, x1, y1, x2, y2] = attr("bounds").match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/).map(Number);
      return { x1, y1, x2, y2, text: attr("text") };
    }
  }
  return null;
}
// The emulator is slow, so Android sometimes asks whether to close an app that isn't
// responding. Keep waiting instead.
function dismissNotResponding(xml) {
  const wait = findNode(xml, (a) => a("resource-id") === "android:id/aerr_wait");
  if (!wait) return false;
  sh(`input tap ${Math.round((wait.x1 + wait.x2) / 2)} ${Math.round((wait.y1 + wait.y2) / 2)}`);
  log("dismissed an app-not-responding dialog");
  return true;
}

async function nativeTap(label, test, timeoutMs = 15000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const xml = dumpUi();
    if (dismissNotResponding(xml)) {
      await sleep(800);
      continue;
    }
    const node = findNode(xml, test);
    if (node) {
      sh(`input tap ${Math.round((node.x1 + node.x2) / 2)} ${Math.round((node.y1 + node.y2) / 2)}`);
      log(`tapped ${label}`);
      return true;
    }
    await sleep(700);
  }
  const xml = dumpUi();
  const seen = [...xml.matchAll(/ (?:text|resource-id|content-desc)="([^"]+)"/g)].map((m) => m[1]).slice(0, 40);
  log(`could not find ${label} on screen. Seen: ${seen.join(" | ")}`);
  return false;
}
const byText = (re) => (attr) => re.test(attr("text")) || re.test(attr("content-desc"));

function logNotifications() {
  const xml = dumpUi();
  const texts = [...xml.matchAll(/<node [^>]*>/g)]
    .map((m) => [m[0].match(/ text="([^"]*)"/)?.[1] ?? "", m[0].match(/ package="([^"]*)"/)?.[1] ?? ""])
    .filter(([t]) => /AED|Sifr|CAFE|Cafe|review|added/i.test(t))
    .map(([t, p]) => `${p}: ${t}`);
  log(`notification shade: ${texts.slice(0, 6).join(" | ") || "nothing from Sifr"}`);
}

function sendSms(from, text) {
  const out = adb("emu", "sms", "send", from, text);
  log(`sms from ${from}: ${out.trim().split("\n").pop()}`);
}

async function connect() {
  const [device] = await android.devices({ omitDriverInstall: true });
  if (!device) throw new Error("No emulator found");
  const webview = await device.webView({ pkg: PKG }, { timeout: 90000 });
  const page = await webview.page();
  page.setDefaultTimeout(20000);
  return { device, page };
}

let webviewBounds = null;
function webviewNode() {
  webviewBounds ??= findNode(dumpUi(), (a) => a("class") === "android.webkit.WebView" && a("package") === PKG);
  return webviewBounds;
}

// Real taps through adb, so the touch dots show in the video.
// Waits for screen transitions to finish so the tap lands where the element ends up.
async function stableBox(el) {
  let last = await el.boundingBox();
  for (let i = 0; i < 20; i += 1) {
    await sleep(120);
    const box = await el.boundingBox();
    if (box && last && Math.abs(box.x - last.x) < 1 && Math.abs(box.y - last.y) < 1) return box;
    last = box;
  }
  return last;
}

async function tap(page, locator, label, expect) {
  const el = locator.first();
  await el.waitFor({ state: "visible" });
  await el.evaluate((node) => node.scrollIntoView({ block: "nearest" }));
  const box = await stableBox(el);
  const view = webviewNode();
  const width = await page.evaluate(() => window.innerWidth);
  if (box && view) {
    const scale = (view.x2 - view.x1) / width;
    const x = Math.round(view.x1 + (box.x + box.width / 2) * scale);
    const y = Math.round(view.y1 + (box.y + box.height / 2) * scale);
    sh(`input tap ${x} ${y}`);
  } else {
    await el.click();
  }
  log(`tapped ${label}`);
  await sleep(700);
  if (expect && !(await expect.first().waitFor({ timeout: 3000 }).then(() => true, () => false))) {
    log(`${label} did not respond to the tap, clicking it`);
    await el.click({ timeout: 5000 });
    await expect.first().waitFor({ timeout: 5000 });
  }
}

async function caption(page, text) {
  await page
    .evaluate((t) => {
      let el = document.getElementById("sms-demo-caption");
      if (!el) {
        el = document.createElement("div");
        el.id = "sms-demo-caption";
        el.setAttribute("aria-hidden", "true");
        Object.assign(el.style, {
          position: "fixed", left: "12px", right: "12px", top: "10px", zIndex: "2147483647",
          padding: "10px 14px", borderRadius: "12px", background: "rgba(17,24,39,0.88)", color: "#fff",
          font: "600 15px/1.35 system-ui, sans-serif", textAlign: "center", pointerEvents: "none",
        });
        document.body.appendChild(el);
      }
      el.textContent = t;
      el.style.display = t ? "block" : "none";
    }, text)
    .catch(() => {});
  if (text) log(`caption: ${text}`);
}

async function describe(page, label) {
  const text = await page.evaluate(() => document.body.innerText.replace(/\s+/g, " ").slice(0, 300)).catch(() => "");
  log(`${label}: ${text}`);
}

async function openTab(page, name) {
  const tab = page.getByRole("tab", { name });
  await tab.first().waitFor();
  if ((await tab.first().getAttribute("aria-selected")) === "true") return;
  await tap(page, tab, `${name} tab`);
  if ((await tab.first().getAttribute("aria-selected")) !== "true") {
    log(`${name} tab did not open from the tap, clicking it`);
    await tab.first().click();
    await sleep(500);
  }
}

async function openMore(page) {
  await tap(page, page.locator(".m-dock-pill").getByText("More", { exact: true }), "More");
}

async function signIn() {
  for (const perm of ["android.permission.POST_NOTIFICATIONS"]) sh(`pm grant ${PKG} ${perm} || true`);
  sh(`am start -W -n ${ACTIVITY}`);
  const { page } = await connect();
  const signedIn = page.locator(".m-dock-pill");
  const form = page.locator("#m-email");
  await Promise.race([signedIn.first().waitFor({ timeout: 90000 }), form.waitFor({ timeout: 90000 })]).catch(() => {});
  if (await signedIn.first().isVisible()) {
    log("already signed in");
  } else if (await form.isVisible()) {
    const email = process.env.REVIEWER_EMAIL;
    const password = process.env.REVIEWER_PASSWORD;
    if (email && password) {
      await form.fill(email);
      await page.locator("#m-password").fill(password);
      await page.locator(".m-primary-btn").first().click();
      log("signed in with the reviewer account");
    } else {
      await page.locator(".m-demo-pill").first().click();
      log("no reviewer secrets, opened demo mode");
    }
    await signedIn.first().waitFor({ timeout: 60000 }).catch(async () => {
      await screenshot("signin-failed");
      await describe(page, "screen after sign-in");
      throw new Error("Did not reach Home after signing in. Check the REVIEWER_EMAIL and REVIEWER_PASSWORD secrets.");
    });
  } else {
    await screenshot("unknown-start");
    await describe(page, "start screen");
    throw new Error("Neither the sign-in screen nor Home showed up");
  }
  await sleep(3000);
  await screenshot("home");
  // An older alert from the bank sender, so it shows up in the sender list.
  sendSms(BANK_SENDER, OLD_ALERT);
  await sleep(2000);
  sh("cmd statusbar collapse || true");
}

let currentPage = null;
let recorder = null;
async function startRecording() {
  sh("rm -f /sdcard/sms-demo.mp4");
  recorder = spawn("adb", ["shell", "screenrecord", "--bit-rate", "6000000", "--time-limit", "175", "/sdcard/sms-demo.mp4"], { stdio: "ignore" });
  await sleep(1500);
}
async function stopRecording() {
  if (!recorder) return;
  const done = new Promise((r) => recorder.once("exit", r));
  sh("pkill -INT screenrecord || true");
  await Promise.race([done, sleep(10000)]);
  await sleep(1500);
  recorder = null;
}

async function scenes() {
  const { page } = await connect();
  currentPage = page;
  sh("settings put system show_touches 1");
  sh(`am start -n ${ACTIVITY}`);
  await sleep(1500);
  webviewNode();
  await startRecording();
  const started = Date.now();
  process.on("exit", () => log(`scenes took ${Math.round((Date.now() - started) / 1000)}s`));

  // 1. Home, signed in.
  await caption(page, "Sifr: a personal budget app. Signed in to a test account.");
  await sleep(3000);

  // 2. More > SMS Inbox & Auto-Capture > Bank Links.
  await caption(page, "SMS capture is off until the user turns it on.");
  await openMore(page);
  await tap(page, page.getByText("SMS Inbox & Auto-Capture", { exact: true }), "SMS Inbox");
  await openTab(page, /Bank Links/);
  await screenshot("bank-links");

  // 3. Disclosure before any permission prompt.
  await tap(page, page.locator(".m-pill-btn.is-brand").getByText("Enable", { exact: true }), "Enable");
  await caption(page, "");
  await page.getByText(/reads your SMS/).first().waitFor();
  await screenshot("disclosure");
  await sleep(9000);
  await tap(page, page.getByRole("button", { name: "Continue", exact: true }), "Continue");

  // 4. Android's own permission prompt.
  await sleep(1500);
  await screenshot("permission-prompt");
  await sleep(1500);
  await nativeTap("Allow", (a) => a("resource-id") === "com.android.permissioncontroller:id/permission_allow_button" || /^Allow$/i.test(a("text")));
  await sleep(1500);

  // 5. Link one bank sender to one account.
  await caption(page, "Only senders the user links are read. Here: one test bank sender.");
  // After the permission is granted the screen reloads and can jump back to Review,
  // so wait for it to settle and try again if the form doesn't open.
  await page.getByText(/Permissions granted/).first().waitFor({ timeout: 10000 }).catch(() => log("permission status not shown yet"));
  await sleep(1500);
  for (let attempt = 1; ; attempt += 1) {
    try {
      await openTab(page, /Bank Links/);
      await tap(page, page.getByText("Link bank sender", { exact: true }), "Link bank sender", page.locator(".sms-form select"));
      break;
    } catch (err) {
      if (attempt >= 3) throw err;
      log(`link form did not open (try ${attempt}), trying again`);
      await sleep(1000);
    }
  }
  const select = page.locator(".sms-form select").first();
  const everyday = select.locator("option", { hasText: "Everyday account" }).first();
  const value = (await everyday.count()) ? await everyday.getAttribute("value") : null;
  if (value) await select.selectOption(value, { timeout: 5000 }).catch(() => log("could not pick Everyday account"));
  else log("kept the default account");
  await sleep(600);
  const sender = page.locator(".sms-sender-option").filter({ hasText: BANK_SENDER.replace(/^\+/, "") });
  if (await sender.count()) {
    await tap(page, sender, "bank sender");
  } else {
    await describe(page, "sender list");
    const custom = page.getByPlaceholder(/Or type a sender ID/);
    await custom.fill(BANK_SENDER);
    await tap(page, page.getByRole("button", { name: "Add", exact: true }), "Add sender");
  }
  await screenshot("link-form");
  await sleep(1000);
  await tap(page, page.getByRole("button", { name: "Save link only", exact: true }), "Save link only");
  await sleep(1200);
  await screenshot("linked");

  // 6. A new bank alert arrives from the linked sender.
  await caption(page, "A test bank alert arrives from the linked sender.");
  sendSms(BANK_SENDER, ALERT);
  await sleep(4000);
  sh("cmd statusbar expand-notifications");
  await sleep(2500);
  await screenshot("notification");
  logNotifications();
  sh("cmd statusbar collapse");
  await sleep(1000);

  // 7. It shows up as a transaction to review.
  await caption(page, "Sifr turns it into a transaction: amount, merchant and account.");
  // A confident match is added straight to Activity; anything else waits in Review.
  const reviewLabel = (await page.getByRole("tab", { name: /Review/ }).first().textContent()) ?? "";
  if (/\(\s*[1-9]/.test(reviewLabel)) {
    await openTab(page, /Review/);
  } else {
    await tap(page, page.getByRole("button", { name: "Back" }), "Back");
    await tap(page, page.locator(".m-dock-pill").getByText("Activity", { exact: true }), "Activity");
    await page.getByText(/Example Cafe/i).first().waitFor({ timeout: 8000 }).catch(() => log("Example Cafe not in Activity yet"));
  }
  await describe(page, "after the alert");
  await screenshot("transaction");
  await sleep(4000);

  // 8. A message from a sender that isn't linked is left alone.
  await caption(page, "A message from a sender that isn't linked is ignored.");
  sendSms(OTHER_SENDER, OTHER_TEXT);
  await sleep(4500);
  await describe(page, "after the unlinked message");
  await screenshot("unlinked-ignored");

  // 9. How to turn it off: remove the link, then Android's permission screen.
  await caption(page, "To stop: remove the link in Sifr...");
  sh(`am start -n ${ACTIVITY}`);
  await sleep(800);
  await openMore(page);
  await tap(page, page.getByText("SMS Inbox & Auto-Capture", { exact: true }), "SMS Inbox");
  await openTab(page, /Bank Links/);
  await tap(page, page.getByRole("button", { name: "Remove", exact: true }), "Remove");
  await tap(page, page.getByRole("button", { name: "Remove link", exact: true }), "Remove link");
  await sleep(1500);
  await screenshot("link-removed");
  await caption(page, "...or turn off SMS in Android Settings > Apps > Sifr > Permissions.");
  await sleep(2000);
  sh(`am start -a android.settings.APPLICATION_DETAILS_SETTINGS -d package:${PKG}`);
  await sleep(1500);
  await nativeTap("Permissions", byText(/^Permissions$/));
  await sleep(1500);
  await nativeTap("SMS", byText(/^SMS$/));
  await sleep(1500);
  await screenshot("android-sms-permission");
  await sleep(2500);
}

try {
  if (step === "signin") await signIn();
  else if (step === "scenes") {
    try {
      await scenes();
    } finally {
      await stopRecording();
    }
  }
  else throw new Error("Use: record.mjs signin | scenes");
  log(`${step} done`);
  process.exit(0);
} catch (err) {
  console.error(`[demo] ${step} failed: ${err?.message ?? err}`);
  if (currentPage) await describe(currentPage, "screen when it failed");
  await screenshot(`${step}-error`);
  process.exit(1);
}
