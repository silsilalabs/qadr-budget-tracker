// Connect Zewar: investments and property. Each one Zewar shares becomes its own read-only
// Net Worth item here, tied to it by zewar_id. Zewar values them; this app uses the value as
// sent (AED fils), converted only when the main currency isn't AED.
//
// What happens to each Zewar line:
//   shared, priced, no item yet   -> added, after asking about lookalikes already here
//   shared, priced, item here     -> takes Zewar's value when it changes
//   shared, no price yet          -> nothing; an item keeps its last value
//   kind no longer shared         -> the item keeps its last value, marked as no longer shared
//   gone from a kind that's shared -> sold, removed or kept out in Zewar: zero from today
//   removed here                  -> hidden on the link, so it isn't added again

import type { Account } from "./domain.ts";
import { convertAmountToReporting } from "./multiCurrency.ts";
import { isOffBudget } from "./offBudget.ts";
import { countsInNetWorth, NET_WORTH_CATEGORIES, type NetWorthCategory, type NetWorthItem } from "./netWorth.ts";
import type { ZewarInvestment, ZewarInvestmentKind, ZewarShares } from "./zewarLink.ts";

/** Net Worth items allow 80 characters; Zewar names run to 120. */
export const ZEWAR_ITEM_NAME_MAX = 80;

export function zewarCategory(kind: ZewarInvestmentKind): NetWorthCategory {
  return kind === "property" ? "property" : "investment";
}

export function zewarItemName(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, " ");
  if (!trimmed) return "Zewar investment";
  return trimmed.length > ZEWAR_ITEM_NAME_MAX ? `${trimmed.slice(0, ZEWAR_ITEM_NAME_MAX - 1).trimEnd()}…` : trimmed;
}

/** Whether Zewar shares this kind. An older Zewar (no shares) shares jewellery only. */
export function zewarKindShared(shares: ZewarShares | null, kind: ZewarInvestmentKind): boolean {
  if (!shares) return false;
  return kind === "property" ? shares.property : shares.investments;
}

/** The kind an item made for a Zewar line stands for, read from its category. */
function itemKind(item: NetWorthItem): ZewarInvestmentKind {
  return item.category === "property" ? "property" : "stock";
}

/** A Zewar value in the main currency's minor units, or null without a rate. */
export function zewarValueInCurrency(valueFils: number, currency: string, date: string): number | null {
  const converted = convertAmountToReporting(valueFils, "AED", currency, date);
  return converted.unavailable ? null : converted.amount;
}

export interface ZewarLinkView {
  shares: ZewarShares | null;
  investments: readonly ZewarInvestment[];
  hidden: readonly string[];
  /** False while the server can't keep removed lines. */
  canHide?: boolean;
}

export interface ZewarInvestmentPlan {
  /** Items to give Zewar's latest value. */
  revalue: { item: NetWorthItem; value: number }[];
  /** Items whose name changed in Zewar. */
  rename: { item: NetWorthItem; name: string }[];
  /** Items whose line left a kind that is still shared: zero from today. */
  gone: NetWorthItem[];
  /** Priced lines with no item yet, with their value here. */
  fresh: { entry: ZewarInvestment; value: number }[];
  /** Shared lines with no item and no price yet, so not counted. */
  unpriced: ZewarInvestment[];
}

export function planZewarInvestments(
  link: ZewarLinkView,
  items: readonly NetWorthItem[],
  currency: string,
  date: string,
): ZewarInvestmentPlan {
  const plan: ZewarInvestmentPlan = { revalue: [], rename: [], gone: [], fresh: [], unpriced: [] };
  const hidden = new Set(link.hidden);
  const byZewarId = new Map<string, NetWorthItem>();
  for (const item of items) if (item.zewar_id) byZewarId.set(item.zewar_id, item);
  const sent = new Set<string>();

  for (const entry of link.investments) {
    if (!zewarKindShared(link.shares, entry.kind)) continue;
    sent.add(entry.id);
    const item = byZewarId.get(entry.id);
    if (!item && hidden.has(entry.id)) continue;
    const value = entry.valueFils === null ? null : zewarValueInCurrency(entry.valueFils, currency, date);
    if (!item) {
      if (entry.valueFils === null) plan.unpriced.push(entry);
      else if (value !== null) plan.fresh.push({ entry, value });
      continue;
    }
    const name = zewarItemName(entry.name);
    if (name !== item.name) plan.rename.push({ item, name });
    if (value !== null && value !== item.current_value) plan.revalue.push({ item, value });
  }

  for (const item of byZewarId.values()) {
    if (sent.has(item.zewar_id!)) continue;
    if (!zewarKindShared(link.shares, itemKind(item))) continue;
    if (item.current_value !== 0) plan.gone.push(item);
  }
  return plan;
}

export type ZewarLineState = "shared" | "not_shared" | "gone" | "disconnected";

/** How an item made for a Zewar line stands now, for its card. */
export function zewarLineState(item: NetWorthItem, link: ZewarLinkView | null): ZewarLineState {
  if (!link) return "disconnected";
  if (!zewarKindShared(link.shares, itemKind(item))) return "not_shared";
  return link.investments.some((e) => e.id === item.zewar_id) ? "shared" : "gone";
}

function words(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length >= 2),
  );
}

/** How alike two names look: the words they share. Only used to put likely matches first. */
export function nameLikeness(a: string, b: string): number {
  const left = words(a);
  let shared = 0;
  for (const w of words(b)) if (left.has(w)) shared += 1;
  return shared;
}

export interface ZewarLookalikes {
  /** Items typed in here, in the same category, that may be the same thing. */
  items: NetWorthItem[];
  /** Tracking accounts that may hold the same shares. */
  accounts: Account[];
}

/**
 * What this app already counts that could be the same as a new Zewar line. Nothing is
 * matched on its own: these are offered, likeliest first.
 */
export function zewarLookalikes(
  entry: ZewarInvestment,
  items: readonly NetWorthItem[],
  accounts: readonly Account[],
  skipItemIds: ReadonlySet<string>,
): ZewarLookalikes {
  const category = zewarCategory(entry.kind);
  const byLikeness = <T extends { name: string }>(list: T[]) =>
    list
      .map((x) => ({ x, score: nameLikeness(entry.name, x.name) }))
      .sort((a, b) => b.score - a.score || a.x.name.localeCompare(b.x.name))
      .map((s) => s.x);
  const manual = items.filter(
    (i) =>
      i.kind === "asset" &&
      i.category === category &&
      !i.zewar_id &&
      !skipItemIds.has(i.id) &&
      i.current_value > 0 &&
      countsInNetWorth(i),
  );
  const linked = new Set(items.map((i) => i.linked_account_id).filter(Boolean));
  const tracking =
    category === "investment"
      ? accounts.filter((a) => !a.is_loan && isOffBudget(a) && !linked.has(a.id))
      : [];
  return { items: byLikeness(manual), accounts: byLikeness(tracking) };
}

/** Whether a debt that could be a mortgage is recorded here. */
export function hasMortgageRecorded(items: readonly NetWorthItem[], accounts: readonly Account[]): boolean {
  return (
    items.some((i) => i.kind === "liability" && i.category === "mortgage") || accounts.some((a) => a.is_loan)
  );
}

/** A new line is asked about when something here could be the same, or a property may carry a loan. */
export function zewarNeedsReview(lookalikes: ZewarLookalikes, entry: ZewarInvestment, mortgageRecorded: boolean): boolean {
  return lookalikes.items.length > 0 || lookalikes.accounts.length > 0 || (entry.kind === "property" && !mortgageRecorded);
}

/** The draft that makes an item for a Zewar line. */
export function zewarItemDraft(entry: ZewarInvestment, value: number, date: string, linkedAccountId: string | null = null) {
  const category = zewarCategory(entry.kind);
  const defaults = NET_WORTH_CATEGORIES[category];
  return {
    name: zewarItemName(entry.name),
    kind: "asset" as const,
    category,
    notes: "",
    color: defaults.color,
    emoji: defaults.emoji,
    current_value: value,
    as_of_date: date,
    linked_account_id: linkedAccountId,
    zewar_id: entry.id,
  };
}

/** What the person picked for one new line in the review. */
export type ZewarReviewChoice =
  | { kind: "add" }
  | { kind: "replace"; itemId: string }
  | { kind: "account"; accountId: string }
  | { kind: "skip" };

const FOLD_KEY = "sifr-zewar-investments-folded";

/** Whether Zewar's stocks and ETFs show as one line on this device. Property never folds. */
export function readZewarFolded(): boolean {
  try {
    return globalThis.localStorage?.getItem(FOLD_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeZewarFolded(folded: boolean): void {
  try {
    globalThis.localStorage?.setItem(FOLD_KEY, folded ? "1" : "0");
  } catch {
    // Storage blocked: the choice lasts until the page closes.
  }
}
