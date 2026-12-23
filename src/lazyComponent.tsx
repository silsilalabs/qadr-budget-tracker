import { Suspense, lazy, type ComponentProps, type ComponentType, type ReactNode } from "react";
import { translateText as uiText } from "./i18n";

/** Shown in place of a page while its code downloads. */
export function PageLoading() {
  return <div className="loading-inline">{uiText("Loading…")}</div>;
}

/**
 * A component that loads its code the first time it is shown, so it stays out of
 * the first download. It brings its own Suspense boundary, so callers render it
 * like any other component.
 *
 * If the download fails (offline, or an old build's file was replaced by a new
 * deploy), the failure goes to the nearest error boundary, and the next render
 * tries the download again instead of reusing the failed attempt.
 *
 *     const HelpPage = lazyComponent(() => import("./HelpPage").then((m) => m.HelpPage));
 */
export function lazyComponent<C extends ComponentType<any>>(
  load: () => Promise<C>,
  fallback: ReactNode = null,
): ComponentType<ComponentProps<C>> & { preload: () => Promise<unknown> } {
  let pending: Promise<C> | null = null;
  const fetchOnce = () => {
    pending ??= load().catch((error: unknown) => {
      pending = null;
      Lazy = makeLazy();
      throw error;
    });
    return pending;
  };
  const makeLazy = () => lazy(() => fetchOnce().then((component) => ({ default: component })));
  let Lazy = makeLazy();

  function LazyComponent(props: ComponentProps<C>) {
    const Current = Lazy as unknown as ComponentType<ComponentProps<C>>;
    return (
      <Suspense fallback={fallback}>
        <Current {...props} />
      </Suspense>
    );
  }
  LazyComponent.preload = () => fetchOnce().catch(() => undefined);
  return LazyComponent;
}

/** Starts downloading the given lazy parts once the browser is idle. */
export function preloadWhenIdle(parts: { preload: () => Promise<unknown> }[]): void {
  if (typeof window === "undefined") return;
  const run = () => {
    for (const part of parts) void part.preload();
  };
  const idle = (window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  }).requestIdleCallback;
  if (idle) idle(run, { timeout: 4000 });
  else setTimeout(run, 2000);
}
