import {
  Alert,
  Button,
  ChoiceCard,
  ChoiceCardGroup,
  TextField,
} from "@silsilalabs/ui";
import { BRAND } from "./brand.ts";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertCircle,
  CircleHelp,
  Compass,
  FlaskConical,
  Inbox,
  MessageSquareText,
  RotateCcw,
  Trash2,
  Wand2,
} from "lucide-react";
import {
  formatCurrencyInput,
  parseCurrencyMinor,
} from "./currency";
import { CurrencyPicker } from "./CurrencyPicker";
import { useDensity, type Density } from "./density";
import {
  defaultUserSettings,
  type ConfirmForeignMode,
  type UserSettings,
} from "./domain";
import { HelpContextButton } from "./help/ContextualHelp";
import { useLocale, type Locale } from "./i18n";
import type { InboxDryRunSenderStats } from "./mobile/platformBridge";
import type { ChapterId } from "./onboarding/onboardingState";
import { TOUR_CHAPTERS } from "./onboarding/tours";
import { Panel, PanelBody, PanelHeading } from "./ui/Card";

type SettingsSectionId =
  | "preferences"
  | "security"
  | "notifications"
  | "capture"
  | "connected"
  | "data"
  | "help"
  | "delete";

/**
 * The Settings page: appearance, currency, list layout, security,
 * notifications, capture, connected apps, data & backup, help, and account
 * deletion. Each group is its own card, with a section list beside them on
 * wide screens.
 */
export function SettingsPage({
  onDeleteAccount,
  onOpenRules,
  onOpenCaptureAlerts,
  onOpenSmsAutoCapture,
  onOpenUnparsedSms,
  onRunInboxDryRun,
  onOpenHelp,
  onOpenHelpArticle,
  onRestartWalkthrough,
  onStartChapter,
  pendingAlertCount = 0,
  unparsedSmsCount = 0,
  linkedSmsCount = 0,
  userSettings,
  onSaveUserSettings,
  security,
  notifications,
  smsSection,
  dataBackup,
  connectedApps,
}: {
  /** Only offered when signed in (not in the demo workspace). */
  onDeleteAccount?: () => void;
  onOpenRules?: () => void;
  onOpenCaptureAlerts?: () => void;
  onOpenSmsAutoCapture?: () => void;
  onOpenUnparsedSms?: () => void;
  onRunInboxDryRun?: () => Promise<{ supported: boolean; senders: InboxDryRunSenderStats[] }>;
  onOpenHelp?: () => void;
  onOpenHelpArticle?: (articleId: string) => void;
  onRestartWalkthrough?: () => void;
  onStartChapter?: (chapterId: ChapterId) => void;
  pendingAlertCount?: number;
  unparsedSmsCount?: number;
  linkedSmsCount?: number;
  userSettings?: UserSettings;
  onSaveUserSettings?: (next: UserSettings) => void;
  security?: ReactNode;
  notifications?: ReactNode;
  smsSection?: ReactNode;
  dataBackup?: ReactNode;
  connectedApps?: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [chapterPickerOpen, setChapterPickerOpen] = useState(false);
  const [density, setDensity] = useDensity();
  const { locale, setLocale, t } = useLocale();
  const activeSettings = userSettings ?? defaultUserSettings;
  const [thresholdText, setThresholdText] = useState(() =>
    formatCurrencyInput(
      activeSettings.confirm_foreign_threshold,
      activeSettings.reporting_currency,
    ),
  );
  useEffect(() => {
    setThresholdText(
      formatCurrencyInput(
        activeSettings.confirm_foreign_threshold,
        activeSettings.reporting_currency,
      ),
    );
  }, [
    activeSettings.confirm_foreign_threshold,
    activeSettings.reporting_currency,
  ]);
  const choices: { value: Density; title: string; text: string }[] = [
    {
      value: "compact",
      title: t("settings.compactTitle"),
      text: t("settings.compactText"),
    },
    {
      value: "relaxed",
      title: t("settings.relaxedTitle"),
      text: t("settings.relaxedText"),
    },
  ];
  const languages: { value: Locale; label: string }[] = [
    { value: "en", label: t("settings.langEn") },
    { value: "ar", label: t("settings.langAr") },
  ];
  const hasCapture = Boolean(
    onOpenRules ||
      onOpenSmsAutoCapture ||
      onOpenCaptureAlerts ||
      onOpenUnparsedSms ||
      smsSection ||
      onRunInboxDryRun,
  );
  const hasHelp = Boolean(onOpenHelp || onRestartWalkthrough || onStartChapter);
  const sections: { id: SettingsSectionId; label: string }[] = [
    { id: "preferences", label: t("settings.preferences") },
    ...(security ? [{ id: "security" as const, label: t("settings.security") }] : []),
    ...(notifications ? [{ id: "notifications" as const, label: t("settings.notifications") }] : []),
    ...(hasCapture ? [{ id: "capture" as const, label: t("settings.capture") }] : []),
    ...(connectedApps ? [{ id: "connected" as const, label: t("settings.connectedApps") }] : []),
    ...(dataBackup ? [{ id: "data" as const, label: t("settings.yourData") }] : []),
    ...(hasHelp ? [{ id: "help" as const, label: t("settings.help") }] : []),
    ...(onDeleteAccount ? [{ id: "delete" as const, label: t("settings.deleteAccountTitle") }] : []),
  ];
  const sectionKey = sections.map((s) => s.id).join(",");
  const [activeSection, setActiveSection] = useState<SettingsSectionId>("preferences");

  // Highlight the section being read in the list beside the cards.
  useEffect(() => {
    const host = root.current;
    if (!host || typeof IntersectionObserver === "undefined") return;
    const cards = Array.from(host.querySelectorAll<HTMLElement>("[data-settings-section]"));
    const visible = new Map<string, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.settingsSection!;
          if (entry.isIntersecting) visible.set(id, entry.boundingClientRect.top);
          else visible.delete(id);
        }
        const top = cards.find((card) => visible.has(card.dataset.settingsSection!));
        if (top) setActiveSection(top.dataset.settingsSection as SettingsSectionId);
      },
      { rootMargin: "-10% 0px -55% 0px" },
    );
    cards.forEach((card) => observer.observe(card));
    return () => observer.disconnect();
  }, [sectionKey]);

  // ?settings=notifications (from a notification email) lands on that card.
  useEffect(() => {
    if (
      new URLSearchParams(window.location.search).get("settings") !==
      "notifications"
    )
      return;
    root.current
      ?.querySelector("#settings-notifications")
      ?.scrollIntoView?.({ block: "start" });
    const url = new URL(window.location.href);
    url.searchParams.delete("settings");
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);
  }, []);

  const goTo = (id: SettingsSectionId) => {
    setActiveSection(id);
    const card = root.current?.querySelector<HTMLElement>(`#settings-${id}`);
    card?.scrollIntoView?.({ behavior: "smooth", block: "start" });
    card?.focus({ preventScroll: true });
  };

  const heading = (id: SettingsSectionId, title: string, text?: string) => (
    <PanelHeading>
      <div>
        <h2 id={`settings-${id}-title`}>{title}</h2>
        {text && <p>{text}</p>}
      </div>
    </PanelHeading>
  );
  const sectionProps = (id: SettingsSectionId) => ({
    id: `settings-${id}`,
    className: "settings-section",
    "data-settings-section": id,
    "aria-labelledby": `settings-${id}-title`,
    tabIndex: -1,
  });

  return (
    <div ref={root} className="settings-page">
      <nav className="settings-nav" aria-label={t("settings.sections")}>
        {sections.map((s) => (
          <button
            key={s.id}
            type="button"
            className={`settings-nav-item ${activeSection === s.id ? "is-active" : ""}`}
            aria-current={activeSection === s.id ? "true" : undefined}
            onClick={() => goTo(s.id)}
          >
            {s.label}
          </button>
        ))}
      </nav>
      <div className="settings-sections">
        <Panel {...sectionProps("preferences")}>
          {heading("preferences", t("settings.preferences"), t("settings.preferencesText"))}
          <PanelBody>
            {onSaveUserSettings && (
              <fieldset className="density-field">
                <legend style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                  <span>{t("fx.reportingCurrency")}</span>
                  {onOpenHelpArticle && (
                    <HelpContextButton
                      articleId="estimated-vs-confirmed"
                      topicLabel={t("fx.reportingCurrency")}
                      onOpenHelpArticle={onOpenHelpArticle}
                    />
                  )}
                </legend>
                <p className="muted small">{t("fx.reportingCurrencyHint")}</p>
                <div style={{ marginTop: "8px", marginBottom: "14px", maxWidth: "26rem" }}>
                  <CurrencyPicker
                    value={activeSettings.reporting_currency}
                    ariaLabel={t("fx.reportingCurrency")}
                    onChange={(nextCurr) =>
                      onSaveUserSettings({
                        ...activeSettings,
                        reporting_currency: nextCurr,
                      })
                    }
                  />
                </div>
                <ChoiceCardGroup
                  label={t("fx.confirmMode")}
                  hint={t("fx.confirmModeHint")}
                  name="confirm_foreign_mode"
                  minCardWidth="9rem"
                  value={activeSettings.confirm_foreign_mode}
                  onChange={(value) =>
                    onSaveUserSettings({
                      ...activeSettings,
                      confirm_foreign_mode: value as ConfirmForeignMode,
                    })
                  }
                >
                  {(
                    [
                      ["always", t("fx.confirmAlways")],
                      ["above_threshold", t("fx.confirmAbove")],
                      ["never", t("fx.confirmNever")],
                    ] as Array<[ConfirmForeignMode, string]>
                  ).map(([modeVal, label]) => (
                    <ChoiceCard key={modeVal} value={modeVal} title={label} />
                  ))}
                </ChoiceCardGroup>
                {activeSettings.confirm_foreign_mode === "above_threshold" && (
                  <div style={{ display: "block", marginTop: "10px" }}>
                    <TextField
                      label={<>{t("fx.confirmThreshold")} ({activeSettings.reporting_currency})</>}
                      type="text"
                      inputMode="decimal"
                      value={thresholdText}
                      onChange={(e) => setThresholdText(e.target.value)}
                      onBlur={() => {
                        try {
                          const minorVal = parseCurrencyMinor(
                            thresholdText,
                            activeSettings.reporting_currency,
                          );
                          if (minorVal >= 0) {
                            onSaveUserSettings({
                              ...activeSettings,
                              confirm_foreign_threshold: minorVal,
                            });
                          }
                        } catch {
                          setThresholdText(
                            formatCurrencyInput(
                              activeSettings.confirm_foreign_threshold,
                              activeSettings.reporting_currency,
                            ),
                          );
                        }
                      }}
                      style={{ marginTop: "4px", maxWidth: "180px" }}
                    />
                  </div>
                )}
              </fieldset>
            )}
            <fieldset className="density-field">
              <legend>
                {t("settings.appearance")} · {t("settings.language")}
              </legend>
              <p className="muted small">{t("settings.languageHint")}</p>
              <ChoiceCardGroup
                aria-label={t("settings.language")}
                name="locale"
                minCardWidth="9rem"
                value={locale}
                onChange={(value) => setLocale(value as Locale)}
              >
                {languages.map((lang) => (
                  <ChoiceCard key={lang.value} value={lang.value} title={lang.label} />
                ))}
              </ChoiceCardGroup>
            </fieldset>
            <fieldset className="density-field">
              <legend>{t("settings.layout")}</legend>
              <p className="muted small">{t("settings.layoutHint")}</p>
              <div className="density-options">
                {choices.map((c) => (
                  <label
                    key={c.value}
                    className={`density-option ${density === c.value ? "is-selected" : ""}`}
                  >
                    <input
                      type="radio"
                      name="density"
                      value={c.value}
                      checked={density === c.value}
                      onChange={() => setDensity(c.value)}
                    />
                    <span className={`density-preview ${c.value}`} aria-hidden>
                      {c.value === "compact" ? (
                        <>
                          <i />
                          <i />
                          <i />
                          <i />
                          <i />
                          <i />
                        </>
                      ) : (
                        <>
                          <em />
                          <b>
                            <span />
                            <span />
                          </b>
                          <b>
                            <span />
                            <span />
                          </b>
                        </>
                      )}
                    </span>
                    <strong>{c.title}</strong>
                    <small>{c.text}</small>
                  </label>
                ))}
              </div>
            </fieldset>
          </PanelBody>
        </Panel>
        {security && (
          <Panel {...sectionProps("security")}>
            {heading("security", t("settings.security"))}
            <PanelBody>{security}</PanelBody>
          </Panel>
        )}
        {notifications && (
          <Panel {...sectionProps("notifications")}>
            {heading("notifications", t("settings.notifications"))}
            <PanelBody>{notifications}</PanelBody>
          </Panel>
        )}
        {hasCapture && (
          <Panel {...sectionProps("capture")}>
            {heading("capture", t("settings.capture"), t("settings.captureSectionText"))}
            <PanelBody>
              {onOpenRules && (
                <div className="settings-danger">
                  <div>
                    <b>{t("settings.rulesTitle")}</b>
                    <p className="muted small">{t("settings.rulesText")}</p>
                  </div>
                  <Button variant="secondary" leadingIcon={Wand2} onClick={onOpenRules}>
                    {t("common.manageRules")}
                  </Button>
                </div>
              )}
              {onOpenSmsAutoCapture && (
                <div className="settings-danger">
                  <div>
                    <b>SMS Auto-Capture (Android)</b>
                    <p className="muted small">
                      Link accounts to bank SMS senders, backfill history, and configure
                      Android notification channels.
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    leadingIcon={MessageSquareText}
                    onClick={onOpenSmsAutoCapture}
                  >
                    Manage SMS{linkedSmsCount > 0 ? ` (${linkedSmsCount})` : ""}
                  </Button>
                </div>
              )}
              {onOpenCaptureAlerts && (
                <div className="settings-danger">
                  <div>
                    <b>{t("settings.captureTitle")}</b>
                    <p className="muted small">{t("settings.captureText")}</p>
                  </div>
                  <Button
                    variant="secondary"
                    leadingIcon={Inbox}
                    onClick={onOpenCaptureAlerts}
                  >
                    {t("settings.capturedAlerts")}
                    {pendingAlertCount > 0 ? ` (${pendingAlertCount})` : ""}
                  </Button>
                </div>
              )}
              {onOpenUnparsedSms && (
                <div className="settings-danger">
                  <div>
                    <b>Couldn&apos;t read (on-device SMS)</b>
                    <p className="muted small">
                      Messages from linked banks that {BRAND.name} couldn&apos;t read yet. Stored
                      only on this device.
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    leadingIcon={AlertCircle}
                    onClick={onOpenUnparsedSms}
                  >
                    Couldn&apos;t read
                    {unparsedSmsCount > 0 ? ` (${unparsedSmsCount})` : ""}
                  </Button>
                </div>
              )}
              {smsSection && <div className="settings-sms-formats">{smsSection}</div>}
              {onRunInboxDryRun && (
                <InboxDryRunSection onRun={onRunInboxDryRun} />
              )}
            </PanelBody>
          </Panel>
        )}
        {connectedApps && (
          <Panel {...sectionProps("connected")}>
            {heading("connected", t("settings.connectedApps"))}
            <PanelBody>{connectedApps}</PanelBody>
          </Panel>
        )}
        {dataBackup && (
          <Panel {...sectionProps("data")}>
            {heading("data", t("settings.yourData"), t("settings.yourDataText"))}
            <PanelBody>{dataBackup}</PanelBody>
          </Panel>
        )}
        {hasHelp && (
          <Panel {...sectionProps("help")}>
            {heading("help", t("tour.settingsTitle"), t("tour.settingsText"))}
            <PanelBody>
              <div className="settings-actions">
                {onOpenHelp && (
                  <Button variant="secondary" leadingIcon={CircleHelp} onClick={onOpenHelp}>
                    {t("tour.openHelp")}
                  </Button>
                )}
                {onRestartWalkthrough && (
                  <Button
                    variant="secondary"
                    leadingIcon={RotateCcw}
                    onClick={onRestartWalkthrough}
                  >
                    {t("tour.restart")}
                  </Button>
                )}
                {onStartChapter && (
                  <Button
                    variant="secondary"
                    leadingIcon={Compass}
                    aria-expanded={chapterPickerOpen}
                    onClick={() => setChapterPickerOpen((v) => !v)}
                  >
                    {t("tour.pickChapter")}
                  </Button>
                )}
              </div>
              {chapterPickerOpen && onStartChapter && (
                <div className="help-chapter-picker">
                  {TOUR_CHAPTERS.map((ch) => (
                    <Button
                      key={ch.id}
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setChapterPickerOpen(false);
                        onStartChapter(ch.id);
                      }}
                    >
                      {t(ch.titleKey)}
                    </Button>
                  ))}
                </div>
              )}
            </PanelBody>
          </Panel>
        )}
        {onDeleteAccount && (
          <Panel {...sectionProps("delete")}>
            {heading("delete", t("settings.deleteAccountTitle"), t("settings.deleteAccountText"))}
            <PanelBody>
              <Button variant="danger" leadingIcon={Trash2} onClick={onDeleteAccount}>
                {t("settings.deleteEllipsis")}
              </Button>
            </PanelBody>
          </Panel>
        )}
      </div>
    </div>
  );
}

function InboxDryRunSection({
  onRun,
}: {
  onRun: () => Promise<{ supported: boolean; senders: InboxDryRunSenderStats[] }>;
}) {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<{
    supported: boolean;
    senders: InboxDryRunSenderStats[];
  } | null>(null);
  const [err, setErr] = useState("");

  async function handleRun() {
    setRunning(true);
    setErr("");
    try {
      const res = await onRun();
      setResult(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Dry run failed");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="settings-danger" style={{ display: "grid", gap: "10px" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <div>
          <b>Test parser on my inbox (debug)</b>
          <p className="muted small">
            Dry-runs the last 500 SMS from linked senders locally. Shows counts
            only — no message text, no writes, nothing sent.
          </p>
        </div>
        <Button
          variant="secondary"
          leadingIcon={FlaskConical}
          loading={running}
          disabled={running}
          onClick={() => void handleRun()}
        >
          {running ? "Testing…" : "Test parser on my inbox"}
        </Button>
      </div>
      {err && <Alert tone="danger">{err}</Alert>}
      {result && (
        <div style={{ fontSize: "0.84rem" }}>
          {!result.supported ? (
            <p className="muted small">
              Available in debug Android builds with SMS permission granted.
            </p>
          ) : result.senders.length === 0 ? (
            <p className="muted small">
              No messages found for your currently linked senders.
            </p>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ textAlign: "left", borderBottom: "1px solid var(--border)" }}>
                  <th style={{ padding: "4px 6px" }}>Sender</th>
                  <th style={{ padding: "4px 6px", textAlign: "right" }}>Parsed</th>
                  <th style={{ padding: "4px 6px", textAlign: "right" }}>Review</th>
                  <th style={{ padding: "4px 6px", textAlign: "right" }}>Couldn&apos;t read</th>
                  <th style={{ padding: "4px 6px", textAlign: "right" }}>Skipped</th>
                </tr>
              </thead>
              <tbody>
                {result.senders.map((s) => (
                  <tr key={s.sender} style={{ borderBottom: "1px solid var(--border)" }}>
                    <td style={{ padding: "4px 6px", fontWeight: 600 }}>{s.sender}</td>
                    <td style={{ padding: "4px 6px", textAlign: "right" }}>{s.parsed}</td>
                    <td style={{ padding: "4px 6px", textAlign: "right" }}>{s.review}</td>
                    <td style={{ padding: "4px 6px", textAlign: "right" }}>{s.unparsed}</td>
                    <td style={{ padding: "4px 6px", textAlign: "right" }}>{s.skipped}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
