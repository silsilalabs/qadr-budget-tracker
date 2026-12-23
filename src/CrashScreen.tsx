import { useState, type ErrorInfo, type ReactNode } from "react";
import { Button, ErrorBoundary, ErrorState } from "@silsilalabs/ui";
import { Copy, Home, RefreshCw } from "lucide-react";
import { translateText as uiText } from "./i18n";

/**
 * True when the error came from downloading a part of the app that loads on
 * demand: offline, or a deploy replaced the file the old page asked for.
 */
export function isLoadFailure(error: unknown): boolean {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? "");
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported|ChunkLoadError|Unable to preload CSS/i.test(
    text,
  );
}

function errorDetails(error: unknown, componentStack?: string): string {
  const head =
    error instanceof Error ? `${error.name}: ${error.message}\n${error.stack ?? ""}` : String(error);
  return [head.trim(), componentStack?.trim()].filter(Boolean).join("\n\nComponent stack:\n");
}

function reloadApp() {
  window.location.reload();
}

export function CrashFallback({
  error,
  reset,
  onGoHome,
  fullPage = false,
  componentStack,
}: {
  error: unknown;
  reset: () => void;
  onGoHome?: () => void;
  fullPage?: boolean;
  componentStack?: string;
}) {
  const [copied, setCopied] = useState(false);
  const loadFailure = isLoadFailure(error);
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  const details = errorDetails(error, componentStack);

  const title = loadFailure
    ? uiText("This part of the app couldn't load")
    : uiText("Something went wrong");
  const description = loadFailure
    ? offline
      ? uiText("You're offline and this part isn't saved on this device yet. Reconnect and try again.")
      : uiText("Check your connection and try again. If the app was just updated, reload to get the new version.")
    : fullPage
      ? uiText("The app hit a problem and stopped. Your saved data is safe. Reload to carry on.")
      : uiText("This page hit a problem. Your saved data is safe. Try again, or go to another page.");

  const copy = () => {
    void navigator.clipboard?.writeText(details).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };

  const box = (
    <ErrorState
      className="crash-state"
      variant={loadFailure && offline ? "offline" : "generic"}
      headingLevel={fullPage ? 1 : 2}
      title={title}
      description={description}
      onRetry={fullPage ? undefined : reset}
      retryLabel={uiText("Try again")}
      action={
        <>
          {fullPage ? (
            <Button variant="primary" leadingIcon={RefreshCw} onClick={reloadApp}>
              {uiText("Reload app")}
            </Button>
          ) : (
            <>
              {onGoHome && (
                <Button
                  variant="secondary"
                  leadingIcon={Home}
                  onClick={() => {
                    onGoHome();
                    reset();
                  }}
                >
                  {uiText("Go to Home")}
                </Button>
              )}
              <Button variant="secondary" leadingIcon={RefreshCw} onClick={reloadApp}>
                {uiText("Reload app")}
              </Button>
            </>
          )}
        </>
      }
    />
  );

  return (
    <div className={fullPage ? "crash-screen crash-screen-full" : "crash-screen"}>
      {box}
      {!loadFailure && (
        <details className="crash-details">
          <summary>{uiText("Error details")}</summary>
          <pre dir="ltr">{details}</pre>
          <Button variant="ghost" size="sm" leadingIcon={Copy} onClick={copy}>
            {copied ? uiText("Copied") : uiText("Copy details")}
          </Button>
        </details>
      )}
    </div>
  );
}

/**
 * Shows a recovery screen instead of a blank page when something below it
 * crashes while drawing. `resetKeys` (such as the current page) clear the error
 * by themselves when they change.
 */
export function CrashBoundary({
  children,
  resetKeys,
  onGoHome,
  fullPage = false,
}: {
  children: ReactNode;
  resetKeys?: readonly unknown[];
  onGoHome?: () => void;
  fullPage?: boolean;
}) {
  const [componentStack, setComponentStack] = useState<string | undefined>();
  return (
    <ErrorBoundary
      resetKeys={resetKeys}
      onError={(error: unknown, info: ErrorInfo) => {
        setComponentStack(info.componentStack ?? undefined);
        console.error("[crash]", error);
      }}
      fallback={({ error, reset }) => (
        <CrashFallback
          error={error}
          reset={reset}
          onGoHome={onGoHome}
          fullPage={fullPage}
          componentStack={componentStack}
        />
      )}
    >
      {children}
    </ErrorBoundary>
  );
}
