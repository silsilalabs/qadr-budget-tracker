import { useCallback, useEffect, useRef, useState } from "react";
import type { QadrBackend } from "./backendTypes.ts";
import { MissingCollectionError } from "./backendTypes.ts";
import type { ZewarLinkAction, ZewarLinkStatus, ZewarMoveHolding } from "./zewarLink.ts";

export interface ZewarLinkState {
  /** Null until the first answer, and when this server has no Connect Zewar. */
  status: ZewarLinkStatus | null;
  /** False where the server has no zewar-link function deployed. */
  available: boolean;
  busy: boolean;
  error: string;
  refresh(force?: boolean): Promise<void>;
  connect(code: string): Promise<boolean>;
  attach(itemId: string): Promise<void>;
  move(holdings: ZewarMoveHolding[]): Promise<string[]>;
  disconnect(): Promise<void>;
  clearError(): void;
}

function message(e: unknown): string {
  return e instanceof Error && e.message ? e.message : "Zewar couldn't be reached just now.";
}

/**
 * The signed-in person's link to Zewar. Asks once when the app loads; the server fetches
 * Zewar's totals again only when its copy is more than 15 minutes old.
 */
export function useZewarLink(backend: QadrBackend | null, userId: string | null): ZewarLinkState {
  const [status, setStatus] = useState<ZewarLinkStatus | null>(null);
  const [available, setAvailable] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const owner = useRef<string | null>(null);
  owner.current = userId;

  const call = useCallback(
    async (request: ZewarLinkAction, quiet = false) => {
      if (!backend?.zewarLink || !userId) throw new Error("Sign in to connect Zewar.");
      const askedFor = userId;
      if (!quiet) setBusy(true);
      try {
        const next = await backend.zewarLink(request);
        if (owner.current !== askedFor) return null;
        setStatus(next.connected ? next : { connected: false, ...(next.ended ? { ended: true } : {}) });
        setAvailable(true);
        return next;
      } catch (e) {
        if (e instanceof MissingCollectionError) {
          if (owner.current === askedFor) {
            setAvailable(false);
            setStatus(null);
          }
          return null;
        }
        throw e;
      } finally {
        if (!quiet) setBusy(false);
      }
    },
    [backend, userId],
  );

  useEffect(() => {
    setStatus(null);
    setError("");
    setAvailable(Boolean(backend?.zewarLink));
    if (!backend?.zewarLink || !userId) return;
    call({ action: "status" }, true).catch(() => {
      // Net Worth keeps the last recorded Zewar value; Settings shows the error on use.
    });
  }, [backend, userId, call]);

  const run = useCallback(
    async <T,>(work: () => Promise<T>, fallback: T): Promise<T> => {
      setError("");
      try {
        return await work();
      } catch (e) {
        setError(message(e));
        return fallback;
      }
    },
    [],
  );

  return {
    status,
    available,
    busy,
    error,
    clearError: () => setError(""),
    refresh: (force = false) =>
      run(async () => {
        await call({ action: "status", refresh: force }, !force);
      }, undefined),
    connect: (code) =>
      run(async () => {
        const next = await call({ action: "connect", code });
        return Boolean(next?.connected);
      }, false),
    attach: (itemId) =>
      run(async () => {
        await call({ action: "attach", itemId }, true);
      }, undefined),
    move: (holdings) =>
      run(async () => {
        const next = await call({ action: "move", holdings });
        return next?.moved ?? [];
      }, [] as string[]),
    disconnect: () =>
      run(async () => {
        await call({ action: "disconnect" });
      }, undefined),
  };
}
