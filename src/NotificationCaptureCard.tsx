import { useCallback, useEffect, useRef, useState } from "react";
import { BellRing } from "lucide-react";
import { translateText as uiText } from "./i18n";
import {
  CaptureDisclosure,
  mainButtonProps,
  quietButtonProps,
  type CaptureVariant,
} from "./CaptureDisclosure";
import { normalizeBankApps } from "./mobile/captureConsent";
import {
  platformBridge,
  type BuildFlavor,
  type NotificationBankApp,
  type NotificationCaptureStatus,
} from "./mobile/platformBridge";
import { Button } from "@silsilalabs/ui";

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Opt-in reader for bank notifications: bank SMS notifications and push
 * alerts from bank apps the person picks. Shown on Android only; renders
 * nothing where the native build doesn't support it.
 */
export function NotificationCaptureCard({
  variant,
  flavor,
  onBankAppsChange,
}: {
  variant: CaptureVariant;
  flavor?: BuildFlavor;
  onBankAppsChange?: (apps: NotificationBankApp[]) => void;
}) {
  const [status, setStatus] = useState<NotificationCaptureStatus | null>(null);
  const [showDisclosure, setShowDisclosure] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [installed, setInstalled] = useState<NotificationBankApp[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Kept in a ref so a new callback each render doesn't reload the status.
  const onBankAppsChangeRef = useRef(onBankAppsChange);
  onBankAppsChangeRef.current = onBankAppsChange;

  const refresh = useCallback(async () => {
    const next = await platformBridge.getNotificationCaptureStatus();
    setStatus(next);
    onBankAppsChangeRef.current?.(next.bankApps);
  }, []);

  useEffect(() => {
    void refresh();
    // Coming back from Android's settings screen: pick up the new access state.
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh]);

  if (!status?.supported) return null;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const acceptDisclosure = () =>
    run(async () => {
      const next = await platformBridge.setNotificationCaptureEnabled(true);
      setStatus(next);
      setShowDisclosure(false);
      if (!next.accessGranted) await platformBridge.openNotificationAccessSettings();
    });

  const turnOff = () =>
    run(async () => {
      const next = await platformBridge.setNotificationCaptureEnabled(false);
      setStatus(next);
      setPickerOpen(false);
    });

  const openPicker = () =>
    run(async () => {
      const apps = await platformBridge.listInstalledApps();
      const current = status.bankApps;
      const merged = [...current, ...apps.filter((a) => !current.some((c) => c.packageName === a.packageName))];
      setInstalled(merged);
      setPicked(new Set(current.map((a) => a.packageName)));
      setPickerOpen(true);
    });

  const savePicked = () =>
    run(async () => {
      const apps = normalizeBankApps(installed.filter((a) => picked.has(a.packageName)));
      const next = await platformBridge.setNotificationBankApps(apps);
      setStatus(next);
      onBankAppsChangeRef.current?.(next.bankApps);
      setPickerOpen(false);
    });

  function togglePicked(packageName: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(packageName)) next.delete(packageName);
      else next.add(packageName);
      return next;
    });
  }

  if (showDisclosure) {
    return (
      <CaptureDisclosure
        route="notification"
        variant={variant}
        busy={busy}
        onAccept={() => void acceptDisclosure()}
        onDecline={() => setShowDisclosure(false)}
      />
    );
  }

  const wrapperClass = variant === "mobile" ? "m-card capture-card" : "sms-info-card capture-card";
  const active = status.enabled && status.accessGranted;

  let summary: string;
  if (!status.enabled) {
    summary = status.smsRouteActive
      ? "SMS reading is already on, so only alerts from bank apps you pick are read from notifications."
      : "Read bank SMS notifications and bank app alerts as they arrive, without SMS access.";
  } else if (!status.accessGranted) {
    summary = "Allow notification access for {app} in Android settings to finish turning this on.";
  } else if (status.bankApps.length === 0) {
    summary = "On. Choose bank apps to read their alerts too, then link each one to an account.";
  } else {
    summary = "On. Link each bank app to an account under Linked accounts.";
  }

  return (
    <div className={wrapperClass}>
      <div className="capture-card-head">
        <BellRing size={18} aria-hidden="true" />
        <strong>{uiText("Bank alerts from notifications")}</strong>
        {active && <span className="capture-card-tag">{uiText("On")}</span>}
      </div>
      <p className="capture-card-text">{uiText(summary)}</p>
      {status.enabled && !status.accessGranted && flavor === "direct" && (
        <p className="capture-card-text">
          {uiText("If Android greys out the switch, open App Info → Allow restricted settings first.")}
        </p>
      )}
      {active && status.bankApps.length > 0 && (
        <p className="capture-card-text">
          {uiText("Bank apps:")} {status.bankApps.map((a) => a.label).join(", ")}
        </p>
      )}
      {error && (
        <p className="capture-card-text" role="alert">
          {error}
        </p>
      )}

      {pickerOpen ? (
        <div className="capture-app-picker">
          <p className="capture-card-text">
            {uiText(
              "If a bank sends both an SMS and an app alert for the same purchase, link only one of them to an account so it isn't added twice.",
            )}
          </p>
          {installed.length === 0 ? (
            <p className="capture-card-text">{uiText("No apps found on this phone.")}</p>
          ) : (
            <ul className="capture-app-list">
              {installed.map((app) => (
                <li key={app.packageName}>
                  <label className="capture-app-row">
                    <input
                      type="checkbox"
                      checked={picked.has(app.packageName)}
                      onChange={() => togglePicked(app.packageName)}
                    />
                    <span>{app.label}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          <div className="capture-actions">
            <Button
              type="button"
              {...quietButtonProps(variant)}
              disabled={busy}
              onClick={() => setPickerOpen(false)}
            >
              {uiText("Cancel")}
            </Button>
            <Button
              type="button"
              {...mainButtonProps(variant)}
              disabled={busy}
              onClick={() => void savePicked()}
            >
              {uiText("Save bank apps")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="capture-actions">
          {!status.enabled && (
            <Button
              type="button"
              {...mainButtonProps(variant)}
              disabled={busy}
              onClick={() => setShowDisclosure(true)}
            >
              {uiText("Turn on")}
            </Button>
          )}
          {status.enabled && !status.accessGranted && (
            <Button
              type="button"
              {...mainButtonProps(variant)}
              disabled={busy}
              onClick={() => void run(async () => void (await platformBridge.openNotificationAccessSettings()))}
            >
              {uiText("Open Android settings")}
            </Button>
          )}
          {active && (
            <Button
              type="button"
              {...mainButtonProps(variant)}
              disabled={busy}
              onClick={() => void openPicker()}
            >
              {uiText("Choose bank apps")}
            </Button>
          )}
          {status.enabled && (
            <Button
              type="button"
              {...quietButtonProps(variant)}
              disabled={busy}
              onClick={() => void turnOff()}
            >
              {uiText("Turn off")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
