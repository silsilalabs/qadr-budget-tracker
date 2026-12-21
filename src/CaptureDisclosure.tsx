import { useId } from "react";
import { ShieldCheck } from "lucide-react";
import { Button, type ButtonProps } from "@silsilalabs/ui";
import { translateText as uiText } from "./i18n";
import { captureDisclosure, type CaptureRoute } from "./mobile/captureConsent";

export type CaptureVariant = "desktop" | "mobile";

type CaptureButtonProps = Pick<ButtonProps, "variant" | "size">;

/** Main button look for the desktop modal or the mobile app shell. */
export function mainButtonProps(variant: CaptureVariant): CaptureButtonProps {
  return { variant: "primary", size: variant === "mobile" ? "sm" : "md" };
}

/** Quiet (second) button look for the desktop modal or the mobile app shell. */
export function quietButtonProps(variant: CaptureVariant): CaptureButtonProps {
  return { variant: "secondary", size: variant === "mobile" ? "sm" : "md" };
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
        <Button
          type="button"
          {...quietButtonProps(variant)}
          disabled={busy}
          onClick={onDecline}
        >
          {uiText(content.declineLabel)}
        </Button>
        <Button
          type="button"
          {...mainButtonProps(variant)}
          disabled={busy}
          onClick={onAccept}
        >
          {uiText(content.acceptLabel)}
        </Button>
      </div>
    </section>
  );
}
