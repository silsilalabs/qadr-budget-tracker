// Connect Zewar: the browser's side. Zewar sends totals for each metal and purity; this
// app values them with its own live metal price, so a gram is worth the same here whether
// it was typed in here or comes from Zewar. Investments and property come already valued
// by Zewar and are used as sent. Money from Zewar is in AED fils.

import { convertAmountToReporting } from "./multiCurrency.ts";
import {
  holdingValueIn,
  isMetal,
  type MetalHolding,
  type MetalPrices,
  type Metal,
} from "./metalHoldings.ts";

export interface ZewarHolding {
  metal: Metal;
  fineness: number;
  pieceCount: number;
  weightMg: number;
  stonesFils: number;
  costFils: number;
}

export type ZewarInvestmentKind = "stock" | "etf" | "property";

/** One investment or property in Zewar. valueFils is null while Zewar has no price for it. */
export interface ZewarInvestment {
  id: string;
  kind: ZewarInvestmentKind;
  name: string;
  valueFils: number | null;
  costFils: number;
  priceAt: string | null;
}

/** Which kinds the person shares from Zewar. Null: an older Zewar, which shares jewellery only. */
export interface ZewarShares {
  jewellery: boolean;
  investments: boolean;
  property: boolean;
}

/** The jewellery item's place in the hidden list; every other entry is a Zewar id. */
export const ZEWAR_JEWELLERY_LINE = "jewellery";

export type ZewarLinkStatus =
  | { connected: false; ended?: boolean }
  | {
      connected: true;
      itemId: string | null;
      holdings: ZewarHolding[];
      canImport: boolean;
      syncedAt: string | null;
      /** False until Zewar has sent its first totals; until then holdings is empty and means nothing. */
      ready: boolean;
      /** True when Zewar couldn't be reached and these are the last totals it sent. */
      stale?: boolean;
      shares: ZewarShares | null;
      /** Each shared investment and property, for the kinds that are shared. */
      investments: ZewarInvestment[];
      /** Zewar lines removed here, which aren't added again. */
      hidden: string[];
      /** False until the server can keep removed lines (and on an older server). */
      canHide: boolean;
    };

export type ZewarLinkAction =
  | { action: "status"; refresh?: boolean }
  | { action: "connect"; code: string }
  | { action: "attach"; itemId: string }
  | { action: "move"; holdings: ZewarMoveHolding[] }
  | { action: "hide"; ids: string[] }
  | { action: "disconnect" };

export interface ZewarMoveHolding {
  id: string;
  name: string;
  metal: Metal;
  fineness: number;
  weightMg: number;
  costFils: number | null;
}

const CODE_LETTERS = /^[2-9A-HJ-NP-Z]{12}$/;

/** "zw abcd efgh jkmn" -> "ZW-ABCD-EFGH-JKMN", or null when it can't be a Zewar code. */
export function normalizeZewarCode(input: string): string | null {
  const letters = input.toUpperCase().replace(/[^0-9A-Z]/g, "");
  const body = letters.startsWith("ZW") ? letters.slice(2) : letters;
  return CODE_LETTERS.test(body) ? `ZW-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8)}` : null;
}

function whole(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

/** Reads the zewar-link function's answer. Anything unexpected reads as not connected. */
export function parseZewarStatus(body: unknown): ZewarLinkStatus & { moved?: string[] } {
  if (!body || typeof body !== "object") return { connected: false };
  const root = body as Record<string, unknown>;
  const moved = Array.isArray(root.moved) ? root.moved.filter((id): id is string => typeof id === "string") : undefined;
  if (root.connected !== true) return { connected: false, ...(root.ended === true ? { ended: true } : {}), ...(moved ? { moved } : {}) };
  const holdings: ZewarHolding[] = [];
  for (const raw of Array.isArray(root.holdings) ? root.holdings : []) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const fineness = whole(r.fineness);
    const weightMg = whole(r.weightMg);
    if (!isMetal(r.metal) || !fineness || fineness > 1000 || weightMg === null) continue;
    holdings.push({
      metal: r.metal,
      fineness,
      pieceCount: whole(r.pieceCount) ?? 0,
      weightMg,
      stonesFils: whole(r.stonesFils) ?? 0,
      costFils: whole(r.costFils) ?? 0,
    });
  }
  let shares: ZewarShares | null = null;
  if (root.shares && typeof root.shares === "object") {
    const r = root.shares as Record<string, unknown>;
    shares = { jewellery: r.jewellery === true, investments: r.investments === true, property: r.property === true };
  }
  const investments: ZewarInvestment[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(root.investments) ? root.investments : []) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const kind = r.kind === "stock" || r.kind === "etf" || r.kind === "property" ? r.kind : null;
    const id = typeof r.id === "string" && r.id ? r.id : null;
    const valueFils = r.valueFils === null ? null : whole(r.valueFils);
    if (!kind || !id || seen.has(id) || typeof r.name !== "string" || (r.valueFils !== null && valueFils === null)) continue;
    seen.add(id);
    investments.push({
      id,
      kind,
      name: r.name,
      valueFils,
      costFils: whole(r.costFils) ?? 0,
      priceAt: typeof r.priceAt === "string" && r.priceAt ? r.priceAt : null,
    });
  }
  return {
    connected: true,
    itemId: typeof root.itemId === "string" && root.itemId ? root.itemId : null,
    holdings,
    canImport: root.canImport === true,
    syncedAt: typeof root.syncedAt === "string" ? root.syncedAt : null,
    ready: typeof root.syncedAt === "string" && root.syncedAt !== "",
    shares,
    investments,
    hidden: Array.isArray(root.hidden) ? root.hidden.filter((id): id is string => typeof id === "string") : [],
    canHide: root.canHide === true,
    ...(root.stale === true ? { stale: true } : {}),
    ...(moved ? { moved } : {}),
  };
}

export function zewarPieceCount(holdings: readonly ZewarHolding[]): number {
  return holdings.reduce((sum, h) => sum + h.pieceCount, 0);
}

/**
 * Today's value of everything in Zewar, in the given currency's minor units: each metal at
 * the live price plus the stones Zewar holds a value for. Null while a metal has no price or
 * a rate is missing, so a half-priced total is never recorded.
 */
export function zewarValueIn(
  holdings: readonly ZewarHolding[],
  prices: MetalPrices | null,
  currency: string,
  date: string,
): number | null {
  let total = 0;
  for (const h of holdings) {
    if (h.weightMg > 0) {
      const metal = holdingValueIn({ metal: h.metal, fineness: h.fineness, weight_mg: h.weightMg }, prices, currency, date);
      if (metal === null) return null;
      total += metal;
    }
    if (h.stonesFils > 0) {
      const stones = convertAmountToReporting(h.stonesFils, "AED", currency, date);
      if (stones.unavailable) return null;
      total += stones.amount;
    }
  }
  return total;
}

/** What was paid for everything in Zewar, in the given currency, or null without a rate. */
export function zewarCostIn(holdings: readonly ZewarHolding[], currency: string, date: string): number | null {
  const fils = holdings.reduce((sum, h) => sum + h.costFils, 0);
  const converted = convertAmountToReporting(fils, "AED", currency, date);
  return converted.unavailable ? null : converted.amount;
}

/** A short fingerprint of the totals, so the item is valued again as soon as they change. */
export function zewarHoldingsKey(holdings: readonly ZewarHolding[]): string {
  return holdings
    .map((h) => `${h.metal}:${h.fineness}:${h.pieceCount}:${h.weightMg}:${h.stonesFils}`)
    .sort()
    .join("|");
}

/**
 * Whether the linked item should take today's value: once a day, and again whenever the
 * pieces in Zewar change. `recorded` is the key last recorded for this item on this device.
 */
export function zewarNeedsValuation(
  item: { current_value: number; as_of_date: string },
  value: number,
  today: string,
  key: string,
  recorded: string | null,
): boolean {
  if (item.as_of_date < today) return true;
  if (item.current_value === value) return false;
  return recorded !== `${today}|${key}`;
}

/**
 * This app's metal holdings, ready to move into Zewar. Each keeps its Net Worth item's id,
 * so moving again can't add a piece twice. What was paid goes over in dirhams, or not at all
 * when there's no rate for it.
 */
export function zewarMoveHoldings(
  holdings: readonly MetalHolding[],
  names: ReadonlyMap<string, string>,
  currency: string,
  date: string,
): ZewarMoveHolding[] {
  return holdings.map((h) => {
    let costFils: number | null = null;
    if (h.cost !== null) {
      const converted = convertAmountToReporting(h.cost, currency, "AED", date);
      costFils = converted.unavailable ? null : converted.amount;
    }
    return {
      id: h.item_id,
      name: names.get(h.item_id) ?? "",
      metal: h.metal,
      fineness: h.fineness,
      weightMg: h.weight_mg,
      costFils,
    };
  });
}

const VALUED_KEY_PREFIX = "sifr-zewar-valued:";

export function readZewarValuedKey(itemId: string): string | null {
  try {
    return globalThis.localStorage?.getItem(VALUED_KEY_PREFIX + itemId) ?? null;
  } catch {
    return null;
  }
}

export function writeZewarValuedKey(itemId: string, today: string, key: string): void {
  try {
    globalThis.localStorage?.setItem(VALUED_KEY_PREFIX + itemId, `${today}|${key}`);
  } catch {
    // Storage blocked: the item is valued again next time, which does no harm.
  }
}
