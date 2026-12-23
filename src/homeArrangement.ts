import type { DropPosition } from "./ordering.ts";

/**
 * Home layout: which sections (and which cards inside a section) show on
 * Home, and in what order. Each list is saved on this device per workspace,
 * like the Home account picks.
 */
export interface HomeListLayout {
  order: string[];
  hidden: string[];
}

export type HomeLayout = Record<string, HomeListLayout>;

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? [...new Set(value.filter((id): id is string => typeof id === "string"))]
    : [];
}

/**
 * Brings a saved list in line with the ids the page knows today. Unknown ids
 * are dropped, and an id the saved order lacks (a section added after the
 * layout was saved) goes back next to its default neighbour.
 */
export function normalizeHomeList(
  saved: unknown,
  ids: readonly string[],
  /** Hidden until the person shows them, when nothing has been saved yet. */
  defaultHidden: readonly string[] = [],
): HomeListLayout {
  const known = new Set(ids);
  const raw = (saved && typeof saved === "object" ? saved : {}) as {
    order?: unknown;
    hidden?: unknown;
  };
  const order = stringList(raw.order).filter((id) => known.has(id));
  ids.forEach((id, index) => {
    if (order.includes(id)) return;
    const before = ids.slice(0, index).reverse().find((prev) => order.includes(prev));
    order.splice(before === undefined ? 0 : order.indexOf(before) + 1, 0, id);
  });
  return {
    order,
    hidden: (raw.hidden === undefined ? [...defaultHidden] : stringList(raw.hidden)).filter((id) => known.has(id)),
  };
}

/** Moves `id` next to `targetId`, as the drag handle reports it. */
export function moveHomeItem(
  order: readonly string[],
  id: string,
  targetId: string,
  position: DropPosition,
): string[] {
  if (id === targetId || !order.includes(id) || !order.includes(targetId))
    return [...order];
  const rest = order.filter((item) => item !== id);
  const at = rest.indexOf(targetId) + (position === "after" ? 1 : 0);
  rest.splice(at, 0, id);
  return rest;
}

/** Moves `id` one place earlier (-1) or later (+1), for the keyboard. */
export function stepHomeItem(
  order: readonly string[],
  id: string,
  delta: -1 | 1,
): string[] {
  const from = order.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= order.length) return [...order];
  const next = [...order];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export function toggleHomeItem(
  list: HomeListLayout,
  id: string,
  hidden: boolean,
): HomeListLayout {
  const rest = list.hidden.filter((item) => item !== id);
  return { order: list.order, hidden: hidden ? [...rest, id] : rest };
}

/** How many cards fit side by side in `width` pixels. */
export function cardsPerRow(
  width: number,
  minItem: number,
  gap: number,
  cap: number,
): number {
  if (!Number.isFinite(width) || width <= 0) return 1;
  return Math.max(1, Math.min(cap, Math.floor((width + gap) / (minItem + gap))));
}

/**
 * Splits `count` cards into rows of at most `perRow`, as evenly as possible,
 * so 5 cards with room for 4 become 3 + 2 rather than 4 + 1. Every card then
 * stretches to fill its row. Longer rows come first unless `shortFirst`.
 */
export function fitRows(
  count: number,
  perRow: number,
  shortFirst = false,
): number[] {
  if (count <= 0) return [];
  const max = Math.max(1, Math.floor(perRow));
  const rows = Math.ceil(count / max);
  const base = Math.floor(count / rows);
  const extra = count % rows;
  const sizes = Array.from({ length: rows }, (_, i) =>
    i < extra ? base + 1 : base,
  );
  return shortFirst ? sizes.reverse() : sizes;
}

/** The row size for each card, in order. */
export function fitSpans(
  count: number,
  perRow: number,
  shortFirst = false,
): number[] {
  return fitRows(count, perRow, shortFirst).flatMap((size) =>
    Array.from({ length: size }, () => size),
  );
}
