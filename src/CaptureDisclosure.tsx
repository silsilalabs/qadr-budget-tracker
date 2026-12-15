import { useId } from "react";
import { ShieldCheck } from "lucide-react";
import { translateText as uiText } from "./i18n";
import { captureDisclosure, type CaptureRoute } from "./mobile/captureConsent";

export type CaptureVariant = "desktop" | "mobile";

/** Main button class for the desktop modal or the mobile app shell. */
export function mainButtonClass(variant: CaptureVariant): string {
  return variant === "mobile" ? "m-pill-btn is-brand" : "primary";
}

/** Quiet (second) button class for the desktop modal or the mobile app shell. */
export function quietButtonClass(variant: CaptureVariant): string {
  return variant === "mobile" ? "m-pill-btn is-soft" : "secondary";
}

/**
 * The disclosure Google Play asks for: shown in the app, before Android's own
 * permission prompt, saying what is read, what is kept and what leaves the
 * phone. Nothing is requested until the person presses the main button.
 */
export function CaptureDisclosure({
  route,
  variant,
  busy = false,
  onAccept,
  onDecline,
}: {
  route: CaptureRoute;
  variant: CaptureVariant;
  busy?: boolean;
  onAccept: () => void;
  onDecline: () => void;
}) {
  const content = captureDisclosure(route);
  const titleId = useId();
  return (
    <section className={`capture-disclosure is-${variant}`} aria-labelledby={titleId}>
      <div className="capture-disclosure-head">
        <ShieldCheck size={18} aria-hidden="true" />
        <strong id={titleId}>{uiText(content.title)}</strong>
      </div>
      <p className="capture-disclosure-intro">{uiText(content.intro)}</p>
      <ul className="capture-disclosure-points">
        {content.points.map((point) => (
          <li key={point}>{uiText(point)}</li>
        ))}
      </ul>
      <div className="capture-actions">
        <button
          type="button"
          className={quietButtonClass(variant)}
          disabled={busy}
          onClick={onDecline}
        >
          {uiText(content.declineLabel)}
        </button>
        <button
          type="button"
          className={mainButtonClass(variant)}
          disabled={busy}
          onClick={onAccept}
        >
          {uiText(content.acceptLabel)}
        </button>
      </div>
    </section>
  );
}
