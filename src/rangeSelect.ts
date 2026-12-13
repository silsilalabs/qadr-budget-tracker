/**
 * Shift-click on a row checkbox: everything between the last row clicked and
 * this one takes the new state of this row. Without Shift, or when either row
 * is no longer listed, only this row changes.
 */
export function rangeTargets<T>(
  order: readonly T[],
  anchor: T | null | undefined,
  id: T,
  shift: boolean,
): T[] {
  if (!shift || anchor == null || anchor === id) return [id];
  const from = order.indexOf(anchor);
  const to = order.indexOf(id);
  if (from < 0 || to < 0) return [id];
  return from < to ? order.slice(from, to + 1) : order.slice(to, from + 1);
}

/** Toggles one row, or a Shift-click range, in a selection set. */
export function toggleWithRange<T>(
  selected: ReadonlySet<T>,
  order: readonly T[],
  anchor: T | null | undefined,
  id: T,
  shift: boolean,
): Set<T> {
  const on = !selected.has(id);
  const next = new Set(selected);
  for (const item of rangeTargets(order, anchor, id, shift)) {
    if (on) next.add(item);
    else next.delete(item);
  }
  return next;
}

/** Whether Shift was held for a checkbox change (React fires it on the click). */
export function shiftHeld(event: { nativeEvent?: unknown }): boolean {
  const native = event.nativeEvent as { shiftKey?: unknown } | undefined;
  return native?.shiftKey === true;
}
