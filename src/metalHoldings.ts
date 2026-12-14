// Precious metals held by weight: a Net Worth item valued from grams, purity and the
// live metal price instead of a typed-in value. The arithmetic matches Zewar's, so a
// piece is worth the same in both apps.
//
// Money is in minor units (fils for AED) and weight in whole milligrams. Purity is
// fineness in parts per thousand: 22K gold is 916, sterling silver 925.

import { convertAmountToReporting } from "./multiCurrency.ts";

export const TROY_OUNCE_GRAMS = 31.1034768;
/** The UAE dirham has been pegged to the US dollar at this rate since 1997. */
export const AED_PER_USD = 3.6725;

export type Metal = "gold" | "silver" | "platinum" | "palladium";
export const METALS: readonly Metal[] = ["gold", "silver", "platinum", "palladium"];
export const METAL_NAMES: Record<Metal, string> = {
  gold: "Gold",
  silver: "Silver",
  platinum: "Platinum",
  palladium: "Palladium",
};

export interface MetalStandard {
  fineness: number;
  label: string;
}

/** Hallmarked purities by metal. Keep in step with Zewar and with qadr_is_metal_purity(). */
export const METAL_STANDARDS: Record<Metal, readonly MetalStandard[]> = {
  gold: [
    { fineness: 999, label: "24K" },
    { fineness: 916, label: "22K" },
    { fineness: 875, label: "21K" },
    { fineness: 750, label: "18K" },
    { fineness: 585, label: "14K" },
    { fineness: 375, label: "9K" },
  ],
  silver: [
    { fineness: 999, label: "999 fine" },
    { fineness: 958, label: "958 Britannia" },
    { fineness: 925, label: "925 sterling" },
    { fineness: 900, label: "900 coin" },
    { fineness: 800, label: "800" },
  ],
  platinum: [
    { fineness: 999, label: "999 fine" },
    { fineness: 950, label: "950" },
    { fineness: 900, label: "900" },
    { fineness: 850, label: "850" },
  ],
  palladium: [
    { fineness: 999, label: "999 fine" },
    { fineness: 950, label: "950" },
    { fineness: 500, label: "500" },
  ],
};

/** The purity a new holding starts at: 22K for gold, the usual fine grade otherwise. */
export function defaultFineness(metal: Metal): number {
  return metal === "gold" ? 916 : 999;
}

export function isMetal(value: unknown): value is Metal {
  return METALS.includes(value as Metal);
}

export function isMetalPurity(metal: Metal, fineness: unknown): boolean {
  return METAL_STANDARDS[metal].some((s) => s.fineness === fineness);
}

/** "22K", "925 sterling". */
export function purityLabel(metal: Metal, fineness: number): string {
  return METAL_STANDARDS[metal].find((s) => s.fineness === fineness)?.label ?? String(fineness);
}

/** One Net Worth item's metal: what it is and how much, plus what was paid if known. */
export interface MetalHolding {
  id?: string;
  item_id: string;
  metal: Metal;
  fineness: number;
  weight_mg: number;
  /** What was paid in total, in the same minor units as the item's value, if known. */
  cost: number | null;
}

export type MetalHoldingDraft = Omit<MetalHolding, "id">;
/** What the editor sends: the metal without the item it belongs to, which may not exist yet. */
export type MetalHoldingInput = Omit<MetalHoldingDraft, "item_id">;

function wholeOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : null;
}

export function normalizeMetalHolding(raw: Record<string, unknown>): MetalHolding | null {
  const metal = raw.metal;
  const fineness = Number(raw.fineness);
  const weight = wholeOrNull(raw.weight_mg);
  if (!isMetal(metal) || !isMetalPurity(metal, fineness) || !weight) return null;
  return {
    ...(typeof raw.id === "string" && raw.id ? { id: raw.id } : {}),
    item_id: String(raw.item_id ?? ""),
    metal,
    fineness,
    weight_mg: weight,
    cost: wholeOrNull(raw.cost),
  };
}

export function normalizeMetalHoldings(rows: readonly Record<string, unknown>[]): MetalHolding[] {
  return rows.map(normalizeMetalHolding).filter((h): h is MetalHolding => h !== null);
}

export function validateMetalHolding(draft: MetalHoldingDraft): void {
  if (!isMetal(draft.metal)) throw new Error("Choose a metal.");
  if (!isMetalPurity(draft.metal, draft.fineness)) throw new Error("Choose a purity.");
  if (!Number.isInteger(draft.weight_mg) || draft.weight_mg <= 0)
    throw new Error("Enter the weight in grams, like 12.5.");
  if (draft.weight_mg > 1_000_000_000) throw new Error("That weight looks too large.");
  if (draft.cost !== null && (!Number.isInteger(draft.cost) || draft.cost < 0))
    throw new Error("Enter what you paid as an amount, like 1250.50.");
}

export function metalHoldingPayload(draft: MetalHoldingDraft, userId: string): Record<string, unknown> {
  return {
    user_id: userId,
    item_id: draft.item_id,
    metal: draft.metal,
    fineness: draft.fineness,
    weight_mg: draft.weight_mg,
    cost: draft.cost,
  };
}

/** Parses grams typed by a person ("12.5", "12,5") into whole milligrams, or null. */
export function parseGrams(input: string): number | null {
  const text = input.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,3})?$/.test(text)) return null;
  const mg = Math.round(Number(text) * 1000);
  return mg > 0 ? mg : null;
}

export function formatGrams(weightMg: number): string {
  return `${Number((weightMg / 1000).toFixed(3))} g`;
}

// ---- Prices -------------------------------------------------------------------------

/**
 * Live prices in AED minor units (fils) per gram of fine metal. xaus.com serves them free,
 * with no key: gold in AED per gram and silver in US dollars per ounce from its spot
 * endpoint, platinum and palladium as daily closes from its chart endpoint. They are
 * indicative mid-market prices, not a shop's buy or sell price.
 */
export interface MetalPrices {
  filsPerFineGram: Partial<Record<Metal, number>>;
  fetchedAt: string;
  source: string;
}

export const METAL_SPOT_URL = "https://xaus.com/api/v1/spot?currency=AED&unit=gram";
export function metalChartUrl(symbol: "silver" | "platinum" | "palladium"): string {
  return `https://xaus.com/api/v1/chart?symbol=${symbol}&range=5d&interval=1d`;
}
/** How long fetched prices are used before asking again. */
export const METAL_PRICE_MAX_AGE_MS = 15 * 60 * 1000;
const PRICE_STORAGE_KEY = "qadr-metal-prices";

/** AED per gram of fine metal outside which a feed is plainly wrong. */
const SANE_AED_PER_GRAM: Record<Metal, [number, number]> = {
  gold: [50, 5000],
  silver: [0.5, 100],
  platinum: [20, 1000],
  palladium: [20, 1000],
};

function positive(value: unknown): number | null {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function sane(metal: Metal, aedPerGram: number | null): number | null {
  if (aedPerGram === null) return null;
  const [low, high] = SANE_AED_PER_GRAM[metal];
  return aedPerGram >= low && aedPerGram <= high ? Math.round(aedPerGram * 100) : null;
}

const usdOunceToAedGram = (usd: number) => (usd * AED_PER_USD) / TROY_OUNCE_GRAMS;

/** Reads a xaus.com spot response into gold and, when present, silver prices. */
export function parseMetalSpot(body: unknown): Partial<Record<Metal, number>> | null {
  const root = asRecord(body);
  if (!root || asRecord(root.data_state)?.status === "unavailable") return null;
  const xau = asRecord(root.xau);
  let aedPerGram: number | null = null;
  if (xau && String(xau.currency).toUpperCase() === "AED" && String(xau.unit).toLowerCase() === "gram")
    aedPerGram = positive(xau.price);
  if (aedPerGram === null) {
    const usdGram = positive(root.per_gram_usd);
    const usdOunce = positive(root.spot_usd_oz);
    if (usdGram !== null) aedPerGram = usdGram * AED_PER_USD;
    else if (usdOunce !== null) aedPerGram = usdOunceToAedGram(usdOunce);
  }
  const gold = sane("gold", aedPerGram);
  if (gold === null) return null;
  const prices: Partial<Record<Metal, number>> = { gold };
  const silverOunce = positive(root.silver_usd_oz);
  const silver = sane("silver", silverOunce === null ? null : usdOunceToAedGram(silverOunce));
  if (silver !== null) prices.silver = silver;
  return prices;
}

/** Reads a xaus.com chart response: the last daily close, in US dollars per ounce. */
export function parseMetalChart(body: unknown, metal: Metal): number | null {
  const root = asRecord(body);
  if (!root || asRecord(root.data_state)?.status === "unavailable") return null;
  if (root.currency !== undefined && String(root.currency).toUpperCase() !== "USD") return null;
  if (!Array.isArray(root.points)) return null;
  for (let i = root.points.length - 1; i >= 0; i--) {
    const close = positive(asRecord(root.points[i])?.c);
    if (close !== null) return sane(metal, usdOunceToAedGram(close));
  }
  return null;
}

/** Keeps a metal's last known price when this fetch couldn't price it. */
export function mergeMetalPrices(previous: MetalPrices | null, next: MetalPrices): MetalPrices {
  if (!previous) return next;
  return {
    ...next,
    filsPerFineGram: { ...previous.filsPerFineGram, ...next.filsPerFineGram },
  };
}

export function readCachedMetalPrices(): MetalPrices | null {
  try {
    const raw = asRecord(JSON.parse(globalThis.localStorage?.getItem(PRICE_STORAGE_KEY) ?? "null"));
    const prices = asRecord(raw?.filsPerFineGram);
    if (!raw || !prices || typeof raw.fetchedAt !== "string") return null;
    const clean: Partial<Record<Metal, number>> = {};
    for (const metal of METALS) {
      const value = positive(prices[metal]);
      if (value !== null) clean[metal] = Math.round(value);
    }
    return { filsPerFineGram: clean, fetchedAt: raw.fetchedAt, source: String(raw.source ?? "xaus.com") };
  } catch {
    return null;
  }
}

export function writeCachedMetalPrices(prices: MetalPrices): void {
  try {
    globalThis.localStorage?.setItem(PRICE_STORAGE_KEY, JSON.stringify(prices));
  } catch {
    // Storage full or blocked: prices are fetched again next time.
  }
}

export function areMetalPricesFresh(prices: MetalPrices | null, now: Date): boolean {
  return Boolean(prices) && now.getTime() - Date.parse(prices!.fetchedAt) < METAL_PRICE_MAX_AGE_MS;
}

async function getJson(url: string, fetcher: typeof fetch): Promise<unknown> {
  const response = await fetcher(url, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`The metal price service answered ${response.status}.`);
  return response.json();
}

/** Gold must load; the other metals are added when their prices load too. */
export async function fetchMetalPrices(
  fetcher: typeof fetch = fetch,
  now: Date = new Date(),
): Promise<MetalPrices> {
  const [spot, platinum, palladium] = await Promise.allSettled([
    getJson(METAL_SPOT_URL, fetcher),
    getJson(metalChartUrl("platinum"), fetcher),
    getJson(metalChartUrl("palladium"), fetcher),
  ]);
  if (spot.status === "rejected") throw spot.reason;
  const prices = parseMetalSpot(spot.value);
  if (!prices) throw new Error("The metal price service sent no usable gold price.");
  if (platinum.status === "fulfilled") {
    const p = parseMetalChart(platinum.value, "platinum");
    if (p !== null) prices.platinum = p;
  }
  if (palladium.status === "fulfilled") {
    const p = parseMetalChart(palladium.value, "palladium");
    if (p !== null) prices.palladium = p;
  }
  if (prices.silver === undefined) {
    try {
      const p = parseMetalChart(await getJson(metalChartUrl("silver"), fetcher), "silver");
      if (p !== null) prices.silver = p;
    } catch {
      // Silver stays unpriced this time.
    }
  }
  return { filsPerFineGram: prices, fetchedAt: now.toISOString(), source: "xaus.com" };
}

/** Value in AED minor units at today's price, or null when the metal has no price yet. */
export function holdingValueAed(
  holding: Pick<MetalHolding, "metal" | "fineness" | "weight_mg">,
  prices: MetalPrices | null,
): number | null {
  const perFineGram = prices?.filsPerFineGram[holding.metal];
  if (!perFineGram) return null;
  return Math.round((holding.weight_mg / 1000) * (holding.fineness / 1000) * perFineGram);
}

/** Gain or loss against what was paid, in the item's minor units, or null when the cost isn't known. */
export function holdingGain(value: number, cost: number | null): number | null {
  return cost === null ? null : value - cost;
}

/** Items valued from weight whose last valuation is from an earlier day, with today's value. */
export function holdingsToReprice<T extends { id: string; current_value: number; as_of_date: string }>(
  items: readonly T[],
  holdings: readonly MetalHolding[],
  valueFor: (holding: MetalHolding) => number | null,
  today: string,
): { item: T; holding: MetalHolding; value: number }[] {
  const byItem = new Map(holdings.map((h) => [h.item_id, h]));
  const out: { item: T; holding: MetalHolding; value: number }[] = [];
  for (const item of items) {
    const holding = byItem.get(item.id);
    if (!holding) continue;
    const value = valueFor(holding);
    if (value === null || value <= 0) continue;
    // Once a day is enough: an item already valued today keeps that valuation.
    if (item.as_of_date >= today) continue;
    out.push({ item, holding, value });
  }
  return out;
}

/** Today's value in the given currency's minor units, or null when there is no price or rate. */
export function holdingValueIn(
  holding: Pick<MetalHolding, "metal" | "fineness" | "weight_mg">,
  prices: MetalPrices | null,
  currency: string,
  date: string,
): number | null {
  const aed = holdingValueAed(holding, prices);
  if (aed === null) return null;
  const converted = convertAmountToReporting(aed, "AED", currency, date);
  return converted.unavailable ? null : converted.amount;
}
