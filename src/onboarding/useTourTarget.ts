import { useEffect, useState } from "react";
import type { TourPlacement } from "./tourTypes";

export interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
}

export interface PopoverLayout {
  top: number;
  left: number;
  arrowSide: "top" | "bottom" | "left" | "right" | "none";
  arrowOffset: number;
  centered: boolean;
}

const TARGET_TIMEOUT_MS = 3000;
const SPOTLIGHT_PADDING = 8;
const VIEWPORT_MARGIN = 12;
const CARD_GAP = 14;

function isReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function measureElement(el: HTMLElement): TargetRect | null {
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return {
    top: r.top,
    left: r.left,
    width: r.width,
    height: r.height,
    right: r.right,
    bottom: r.bottom,
  };
}

function findVisibleTarget(targetId: string): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const escaped =
    typeof CSS !== "undefined" && typeof CSS.escape === "function"
      ? CSS.escape(targetId)
      : targetId.replace(/"/g, '\\"');
  const candidates = document.querySelectorAll<HTMLElement>(
    `[data-tour="${escaped}"]`,
  );
  for (const el of candidates) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

/**
 * Locates a `[data-tour="<targetId>"]` element, waiting up to 3 seconds after
 * page navigation, scrolls it into view, and tracks its bounding rect across
 * resize, scroll, orientationchange, and DOM mutations.
 */
export function useTourTarget(
  targetId: string | null,
  active: boolean,
): {
  element: HTMLElement | null;
  rect: TargetRect | null;
  searching: boolean;
  timedOut: boolean;
} {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [rect, setRect] = useState<TargetRect | null>(null);
  const [searching, setSearching] = useState(false);
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    if (!active || !targetId) {
      setElement(null);
      setRect(null);
      setSearching(false);
      setTimedOut(false);
      return;
    }

    let cancelled = false;
    let foundEl: HTMLElement | null = null;
    let resizeObs: ResizeObserver | null = null;
    let mutationObs: MutationObserver | null = null;
    let bodyObs: MutationObserver | null = null;
    let pollTimer: number | null = null;
    let timeoutTimer: number | null = null;
    let rafId: number | null = null;

    const updateRect = () => {
      if (cancelled || !foundEl) return;
      if (!foundEl.isConnected) {
        const next = findVisibleTarget(targetId);
        if (next) {
          foundEl = next;
          setElement(next);
        }
      }
      if (!foundEl) return;
      const measured = measureElement(foundEl);
      if (measured) setRect(measured);
    };

    const scheduleUpdate = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        updateRect();
      });
    };

    const attachObservers = (el: HTMLElement) => {
      foundEl = el;
      setElement(el);
      setSearching(false);
      setTimedOut(false);

      try {
        el.scrollIntoView({
          block: "center",
          inline: "nearest",
          behavior: isReducedMotion() ? "auto" : "smooth",
        });
      } catch {
        // Ignore in JSDOM or constrained environments.
      }

      updateRect();
      // Re-measure after smooth scroll settles.
      window.setTimeout(updateRect, 220);

      if (typeof ResizeObserver !== "undefined") {
        resizeObs = new ResizeObserver(scheduleUpdate);
        resizeObs.observe(el);
        if (el.parentElement) resizeObs.observe(el.parentElement);
      }
      if (typeof MutationObserver !== "undefined" && el.parentElement) {
        mutationObs = new MutationObserver(scheduleUpdate);
        mutationObs.observe(el.parentElement, {
          attributes: true,
          childList: true,
          subtree: true,
        });
      }
      window.addEventListener("resize", scheduleUpdate, { passive: true });
      window.addEventListener("scroll", scheduleUpdate, {
        capture: true,
        passive: true,
      });
      window.addEventListener("orientationchange", scheduleUpdate, {
        passive: true,
      });
    };

    const tryFind = (): boolean => {
      const el = findVisibleTarget(targetId);
      if (!el) return false;
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
      if (timeoutTimer !== null) {
        window.clearTimeout(timeoutTimer);
        timeoutTimer = null;
      }
      if (bodyObs) {
        bodyObs.disconnect();
        bodyObs = null;
      }
      attachObservers(el);
      return true;
    };

    if (!tryFind()) {
      setElement(null);
      setRect(null);
      setSearching(true);
      setTimedOut(false);

      if (typeof MutationObserver !== "undefined" && document.body) {
        bodyObs = new MutationObserver(() => {
          tryFind();
        });
        bodyObs.observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
        });
      }
      pollTimer = window.setInterval(tryFind, 120);
      timeoutTimer = window.setTimeout(() => {
        if (cancelled || foundEl) return;
        if (pollTimer !== null) window.clearInterval(pollTimer);
        if (bodyObs) bodyObs.disconnect();
        setSearching(false);
        setTimedOut(true);
        if (import.meta.env.DEV) {
          console.warn(
            `[Qadr tour] Target [data-tour="${targetId}"] did not appear within ${TARGET_TIMEOUT_MS}ms; showing centred card.`,
          );
        }
      }, TARGET_TIMEOUT_MS);
    }

    return () => {
      cancelled = true;
      if (pollTimer !== null) window.clearInterval(pollTimer);
      if (timeoutTimer !== null) window.clearTimeout(timeoutTimer);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      resizeObs?.disconnect();
      mutationObs?.disconnect();
      bodyObs?.disconnect();
      window.removeEventListener("resize", scheduleUpdate);
      window.removeEventListener("scroll", scheduleUpdate, true);
      window.removeEventListener("orientationchange", scheduleUpdate);
    };
  }, [targetId, active]);

  return { element, rect, searching, timedOut };
}

export function computePopoverLayout(params: {
  targetRect: TargetRect | null;
  cardWidth: number;
  cardHeight: number;
  placement: TourPlacement;
  rtl: boolean;
  viewportWidth: number;
  viewportHeight: number;
}): PopoverLayout {
  const { targetRect, cardWidth, cardHeight, placement, rtl, viewportWidth, viewportHeight } =
    params;

  const maxLeft = Math.max(VIEWPORT_MARGIN, viewportWidth - cardWidth - VIEWPORT_MARGIN);
  const maxTop = Math.max(VIEWPORT_MARGIN, viewportHeight - cardHeight - VIEWPORT_MARGIN);
  const clamp = (val: number, min: number, max: number) =>
    Math.min(Math.max(val, min), max);

  if (!targetRect) {
    return {
      top: clamp((viewportHeight - cardHeight) / 2, VIEWPORT_MARGIN, maxTop),
      left: clamp((viewportWidth - cardWidth) / 2, VIEWPORT_MARGIN, maxLeft),
      arrowSide: "none",
      arrowOffset: 0,
      centered: true,
    };
  }

  const holeTop = targetRect.top - SPOTLIGHT_PADDING;
  const holeBottom = targetRect.bottom + SPOTLIGHT_PADDING;
  const holeLeft = targetRect.left - SPOTLIGHT_PADDING;
  const holeRight = targetRect.right + SPOTLIGHT_PADDING;
  const holeCenterX = (holeLeft + holeRight) / 2;
  const holeCenterY = (holeTop + holeBottom) / 2;

  // Resolve logical start/end to physical left/right.
  type PhysicalSide = "top" | "bottom" | "left" | "right";
  const resolved: PhysicalSide[] = [];
  if (placement === "top") resolved.push("top", "bottom", "right", "left");
  else if (placement === "bottom") resolved.push("bottom", "top", "right", "left");
  else if (placement === "start") {
    resolved.push(rtl ? "right" : "left", rtl ? "left" : "right", "bottom", "top");
  } else if (placement === "end") {
    resolved.push(rtl ? "left" : "right", rtl ? "right" : "left", "bottom", "top");
  } else {
    resolved.push("bottom", "top", rtl ? "left" : "right", rtl ? "right" : "left");
  }

  const space = {
    top: holeTop - VIEWPORT_MARGIN,
    bottom: viewportHeight - holeBottom - VIEWPORT_MARGIN,
    left: holeLeft - VIEWPORT_MARGIN,
    right: viewportWidth - holeRight - VIEWPORT_MARGIN,
  };

  let chosen: PhysicalSide | null = null;
  for (const side of resolved) {
    if (
      (side === "top" || side === "bottom") &&
      space[side] >= cardHeight + CARD_GAP
    ) {
      chosen = side;
      break;
    }
    if (
      (side === "left" || side === "right") &&
      space[side] >= cardWidth + CARD_GAP &&
      viewportWidth >= 640
    ) {
      chosen = side;
      break;
    }
  }

  if (!chosen) {
    // Pick the side with the most vertical space (better on narrow phones).
    chosen = space.bottom >= space.top ? "bottom" : "top";
  }

  if (chosen === "bottom") {
    const top = clamp(holeBottom + CARD_GAP, VIEWPORT_MARGIN, maxTop);
    const left = clamp(holeCenterX - cardWidth / 2, VIEWPORT_MARGIN, maxLeft);
    return {
      top,
      left,
      arrowSide: "top",
      arrowOffset: clamp(holeCenterX - left, 24, cardWidth - 24),
      centered: false,
    };
  }
  if (chosen === "top") {
    const top = clamp(holeTop - cardHeight - CARD_GAP, VIEWPORT_MARGIN, maxTop);
    const left = clamp(holeCenterX - cardWidth / 2, VIEWPORT_MARGIN, maxLeft);
    return {
      top,
      left,
      arrowSide: "bottom",
      arrowOffset: clamp(holeCenterX - left, 24, cardWidth - 24),
      centered: false,
    };
  }
  if (chosen === "right") {
    const left = clamp(holeRight + CARD_GAP, VIEWPORT_MARGIN, maxLeft);
    const top = clamp(holeCenterY - cardHeight / 2, VIEWPORT_MARGIN, maxTop);
    return {
      top,
      left,
      arrowSide: "left",
      arrowOffset: clamp(holeCenterY - top, 24, cardHeight - 24),
      centered: false,
    };
  }
  const left = clamp(holeLeft - cardWidth - CARD_GAP, VIEWPORT_MARGIN, maxLeft);
  const top = clamp(holeCenterY - cardHeight / 2, VIEWPORT_MARGIN, maxTop);
  return {
    top,
    left,
    arrowSide: "right",
    arrowOffset: clamp(holeCenterY - top, 24, cardHeight - 24),
    centered: false,
  };
}

export { SPOTLIGHT_PADDING };
