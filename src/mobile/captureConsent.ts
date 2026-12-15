/**
 * Plain content and helpers for the two ways the Android app can capture
 * bank transactions:
 *
 * - "sms": reads bank SMS directly (direct APK, and the Play build when it
 *   ships with the SMS permissions under Google Play's SMS-based money
 *   management exception).
 * - "notification": an opt-in notification reader that sees bank SMS
 *   notifications and push alerts from bank apps the user picks.
 *
 * Google Play requires a prominent disclosure, shown in the app before the
 * runtime request, that says what is read, what is kept and what leaves the
 * device. The wording lives here so both screens (desktop modal and mobile
 * inbox) show the same text and tests can check it. Strings are English and
 * pass through uiText at render time; Arabic lives in src/arabicUi.ts.
 */
import type { BuildFlavor, NotificationBankApp } from "./platformBridge.ts";
import { normalizeSender, type DiscoveredSmsSender } from "./smsLinks.ts";

export type CaptureRoute = "sms" | "notification";

export interface CaptureDisclosureContent {
  title: string;
  intro: string;
  points: string[];
  acceptLabel: string;
  declineLabel: string;
}

const SMS_DISCLOSURE: CaptureDisclosureContent = {
  title: "Before {app} reads your SMS",
  intro:
    "{app} can read bank SMS on this phone so your spending is added for you, without typing it in.",
  points: [
    "Only messages from the bank senders you link to an account are processed. Every other SMS is skipped and never stored.",
    "Bank messages are read on this phone. The full message text stays on this device, unless you choose to encrypt a sample to teach {app} a new format.",
    "Only the transaction details (amount, date, merchant and the last 4 card digits) are saved to your {app} account. Messages that need a check sync as masked previews.",
    "{app} never sends SMS, and your messages are never shared or used for advertising.",
    "You can unlink a sender here, or turn off SMS access in Android settings, at any time.",
  ],
  acceptLabel: "Continue",
  declineLabel: "Not now",
};

const NOTIFICATION_DISCLOSURE: CaptureDisclosureContent = {
  title: "Read bank alerts from notifications",
  intro:
    "{app} can read the bank notifications that appear on this phone, both bank SMS notifications and alerts from bank apps you pick.",
  points: [
    "Only notifications from the bank senders you link and the bank apps you pick are processed. Every other notification is skipped and never stored.",
    "Alerts are read on this phone. The full text stays on this device (unless you choose to encrypt a sample to teach a new format), and only the transaction details are saved to your {app} account.",
    "Only new notifications are read. Older messages can't be imported this way.",
    "Android may hide the text of some notifications, such as one-time codes, so those can't be read.",
    "You can turn this off here, or in Android's notification access settings, at any time.",
  ],
  acceptLabel: "Continue to Android settings",
  declineLabel: "Not now",
};

export function captureDisclosure(route: CaptureRoute): CaptureDisclosureContent {
  return route === "sms" ? SMS_DISCLOSURE : NOTIFICATION_DISCLOSURE;
}

/** Message shown when Android didn't grant the SMS permission. */
export function smsPermissionDeniedMessage(flavor: BuildFlavor | undefined): string {
  if (flavor === "direct") {
    return "SMS permission was not granted. On Android 13+, sideloaded APKs require enabling 'Allow restricted settings' in App Info first.";
  }
  return "SMS permission was not granted. You can allow it later in Android settings, or read bank alerts from notifications instead.";
}

/** Bank app alerts are stored as link senders named "app:<package>". */
export const APP_SENDER_PREFIX = "app:";

export function appSender(packageName: string): string {
  return `${APP_SENDER_PREFIX}${packageName.trim()}`;
}

export function isAppSender(sender: string | null | undefined): boolean {
  return String(sender ?? "")
    .trim()
    .toLowerCase()
    .startsWith(APP_SENDER_PREFIX);
}

/** Package name of an app sender, lower-cased the way Android reports it. */
export function appSenderPackage(sender: string | null | undefined): string | null {
  if (!isAppSender(sender)) return null;
  const pkg = String(sender).trim().slice(APP_SENDER_PREFIX.length).trim().toLowerCase();
  return pkg || null;
}

/** Readable name for a link sender: the bank app's label for app senders. */
export function senderDisplayName(
  sender: string,
  bankApps: NotificationBankApp[],
): string {
  const pkg = appSenderPackage(sender);
  if (!pkg) return sender;
  const app = bankApps.find((a) => a.packageName.toLowerCase() === pkg);
  return app?.label?.trim() || pkg;
}

/**
 * Picked bank apps as entries for the sender picker, skipping any that are
 * already in the list.
 */
export function bankAppSenderEntries(
  bankApps: NotificationBankApp[],
  existing: DiscoveredSmsSender[] = [],
): DiscoveredSmsSender[] {
  const seen = new Set(existing.map((s) => s.normalized));
  const out: DiscoveredSmsSender[] = [];
  for (const app of bankApps) {
    if (!app.packageName.trim()) continue;
    const normalized = normalizeSender(appSender(app.packageName));
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    out.push({
      address: app.label.trim() || app.packageName,
      normalized,
      messageCount: 0,
      latestTimestamp: 0,
      sampleMasked: "",
      detectedBank: null,
      detectedCardLast4s: [],
    });
  }
  return out;
}

/**
 * A bank's SMS and its app usually report the same purchase in different
 * words, so linking both to one account can add it twice.
 */
export function mixesSmsAndAppSenders(senders: string[]): boolean {
  let sms = false;
  let app = false;
  for (const s of senders) {
    if (!s.trim()) continue;
    if (isAppSender(s)) app = true;
    else sms = true;
  }
  return sms && app;
}

/** Keeps a picked app list tidy: unique packages, trimmed labels, at most 20. */
export function normalizeBankApps(apps: NotificationBankApp[]): NotificationBankApp[] {
  const seen = new Set<string>();
  const out: NotificationBankApp[] = [];
  for (const app of apps) {
    const packageName = app.packageName.trim();
    if (!packageName || seen.has(packageName)) continue;
    seen.add(packageName);
    out.push({ packageName, label: app.label.trim() || packageName });
    if (out.length >= 20) break;
  }
  return out;
}
