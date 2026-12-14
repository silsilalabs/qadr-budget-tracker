import { createContext, useContext, useEffect, useState } from "react";
import { formatLocalizedNumber, translateText as uiText } from "./i18n";

export type LoadStage = "accounts" | "transactions" | "household" | "finishing";

/** What the first workspace read is doing, and how much of it is done. */
export type LoadProgress = {
  /** From 0 to 1. */
  fraction: number;
  stage: LoadStage;
  /** Transactions read so far, once any have arrived. */
  transactions?: number;
};

export const LoadProgressContext = createContext<LoadProgress | null>(null);

export function useLoadProgress(): LoadProgress | null {
  return useContext(LoadProgressContext);
}

/**
 * Overall share done, from the parts of the first read.
 * Transactions are most of the wait, so they carry most of the bar.
 */
export function combineLoadProgress(parts: {
  transactions: number;
  transactionCount?: number;
  sideDone: number;
  sideTotal: number;
  coreDone: boolean;
}): LoadProgress {
  const tx = parts.coreDone ? 1 : Math.max(0, Math.min(1, parts.transactions));
  const side = parts.sideTotal ? parts.sideDone / parts.sideTotal : 1;
  const fraction = Math.min(0.98, 0.04 + 0.78 * tx + 0.16 * side);
  const stage: LoadStage = !parts.coreDone
    ? parts.transactionCount ? "transactions" : "accounts"
    : side < 1 ? "household" : "finishing";
  return { fraction, stage, transactions: parts.transactionCount };
}

export function loadStageLabel(stage: LoadStage): string {
  switch (stage) {
    case "accounts":
      return uiText("Loading your accounts…");
    case "transactions":
      return uiText("Loading your transactions…");
    case "household":
      return uiText("Loading your household…");
    default:
      return uiText("Getting your home page ready…");
  }
}

export function loadedCountLabel(count: number): string {
  return uiText("{count} loaded").replace("{count}", formatLocalizedNumber(count));
}

/**
 * A thin line along the top of the window while the workspace loads. It
 * fills from real loading stages and fades out once everything is in.
 */
export function LoadProgressBar({ progress }: { progress: LoadProgress | null }) {
  const [shown, setShown] = useState<LoadProgress | null>(progress);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (progress) {
      setShown(progress);
      setLeaving(false);
      return;
    }
    if (!shown) return;
    // Finish the line, then fade it out.
    setShown((p) => (p ? { ...p, fraction: 1 } : p));
    setLeaving(true);
    const timer = window.setTimeout(() => {
      setShown(null);
      setLeaving(false);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [progress]);
  if (!shown) return null;
  const percent = Math.round(shown.fraction * 100);
  return (
    <div
      className={leaving ? "load-progress is-leaving" : "load-progress"}
      role="progressbar"
      aria-label={loadStageLabel(shown.stage)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
    >
      <span className="load-progress-fill" style={{ inlineSize: `${percent}%` }} />
    </div>
  );
}
