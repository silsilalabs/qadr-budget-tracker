import type React from "react";
import type { DropPosition } from "../ordering";

/**
 * Drag to reorder with a grip handle. Works with a mouse, a finger or a pen
 * (pointer events), and with the keyboard: focus the handle and press the
 * up or down arrow to move the row by one.
 *
 * Rows carry `data-reorder-id` and `data-reorder-group`; a row can only be
 * dropped on rows of the same group (one list, or one day of transactions).
 * The drag only touches CSS classes on those rows, so nothing re-renders
 * until the drop.
 */
export interface ReorderHandleOptions {
  id: string;
  group: string;
  /** "grid" compares across (cards in a grid), "y" compares down (lists). */
  axis?: "y" | "grid";
  label: string;
  disabled?: boolean;
  onDrop: (targetId: string, position: DropPosition) => void;
  /** Keyboard: -1 moves up (earlier), +1 moves down (later). */
  onStep?: (delta: -1 | 1) => void;
}

type Drag = {
  id: string;
  group: string;
  axis: "y" | "grid";
  pointerId: number;
  row: HTMLElement | null;
  over: HTMLElement | null;
  position: DropPosition | null;
  scroller: HTMLElement;
  lastY: number;
  lastX: number;
  raf: number | null;
  onDrop: (targetId: string, position: DropPosition) => void;
  cleanup: () => void;
};

let drag: Drag | null = null;

const EDGE = 64;

function scrollParent(el: HTMLElement | null): HTMLElement {
  let node = el?.parentElement ?? null;
  while (node && node !== document.body) {
    const { overflowY } = getComputedStyle(node);
    if (
      (overflowY === "auto" || overflowY === "scroll") &&
      node.scrollHeight > node.clientHeight
    )
      return node;
    node = node.parentElement;
  }
  return (document.scrollingElement as HTMLElement) ?? document.documentElement;
}

function rowFor(id: string, group: string, from: HTMLElement) {
  return from.closest<HTMLElement>(
    `[data-reorder-id="${CSS.escape(id)}"][data-reorder-group="${CSS.escape(group)}"]`,
  );
}

function markOver(d: Drag, target: HTMLElement | null, position: DropPosition | null) {
  if (d.over && (d.over !== target || d.position !== position)) {
    d.over.classList.remove("drop-before", "drop-after");
  }
  d.over = target;
  d.position = position;
  if (target && position) target.classList.add(`drop-${position}`);
}

function update(d: Drag, x: number, y: number) {
  d.lastX = x;
  d.lastY = y;
  const hit = document.elementFromPoint(x, y) as HTMLElement | null;
  // Look for a row of this drag's group, so a list can sit inside a row of
  // another list (cards inside a Home section) without hiding it.
  const target =
    hit?.closest<HTMLElement>(
      `[data-reorder-id][data-reorder-group="${CSS.escape(d.group)}"]`,
    ) ?? null;
  if (
    !target ||
    target.dataset.reorderGroup !== d.group ||
    target.dataset.reorderId === d.id
  ) {
    // Keep the last valid target while the pointer is in a gap between rows.
    if (target && target.dataset.reorderId === d.id) markOver(d, null, null);
    return;
  }
  const r = target.getBoundingClientRect();
  let position: DropPosition;
  if (d.axis === "grid") {
    const rtl = getComputedStyle(target).direction === "rtl";
    const inRow = y >= r.top && y <= r.bottom;
    const firstHalf = inRow
      ? rtl
        ? x > r.left + r.width / 2
        : x < r.left + r.width / 2
      : y < r.top + r.height / 2;
    position = firstHalf ? "before" : "after";
  } else {
    position = y < r.top + r.height / 2 ? "before" : "after";
  }
  markOver(d, target, position);
}

function autoScroll() {
  const d = drag;
  if (!d) return;
  const isDoc =
    d.scroller === document.scrollingElement ||
    d.scroller === document.documentElement;
  const top = isDoc ? 0 : d.scroller.getBoundingClientRect().top;
  const bottom = isDoc
    ? window.innerHeight
    : d.scroller.getBoundingClientRect().bottom;
  let delta = 0;
  if (d.lastY < top + EDGE) delta = -Math.ceil((top + EDGE - d.lastY) / 6);
  else if (d.lastY > bottom - EDGE)
    delta = Math.ceil((d.lastY - (bottom - EDGE)) / 6);
  if (delta) {
    d.scroller.scrollTop += delta;
    update(d, d.lastX, d.lastY);
  }
  d.raf = requestAnimationFrame(autoScroll);
}

function endDrag(commit: boolean) {
  const d = drag;
  if (!d) return;
  drag = null;
  if (d.raf !== null) cancelAnimationFrame(d.raf);
  d.cleanup();
  d.row?.classList.remove("is-dragging");
  document.body.classList.remove("is-reordering");
  const target = d.over;
  const position = d.position;
  markOver(d, null, null);
  if (commit && target && position && target.dataset.reorderId) {
    d.onDrop(target.dataset.reorderId, position);
  }
}

/** Props for the grip button that drags a row. Not a hook. */
export function reorderHandleProps(options: ReorderHandleOptions) {
  const { id, group, axis = "y", label, disabled, onDrop, onStep } = options;
  return {
    type: "button" as const,
    className: "icon-button reorder-handle",
    "data-reorder-handle": "",
    "aria-label": label,
    title: label,
    disabled,
    onClick: (e: React.MouseEvent) => e.stopPropagation(),
    onKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>) => {
      if (!onStep) return;
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        onStep(e.key === "ArrowUp" ? -1 : 1);
      }
    },
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (disabled || (e.pointerType === "mouse" && e.button !== 0)) return;
      e.preventDefault();
      e.stopPropagation();
      endDrag(false);
      const handle = e.currentTarget;
      const row = rowFor(id, group, handle);
      try {
        handle.setPointerCapture(e.pointerId);
      } catch {
        // Older WebViews: the window listeners below still work.
      }
      const move = (ev: PointerEvent) => {
        if (!drag || ev.pointerId !== drag.pointerId) return;
        ev.preventDefault();
        update(drag, ev.clientX, ev.clientY);
      };
      const up = (ev: PointerEvent) => {
        if (!drag || ev.pointerId !== drag.pointerId) return;
        endDrag(ev.type === "pointerup");
      };
      const key = (ev: KeyboardEvent) => {
        if (ev.key === "Escape") endDrag(false);
      };
      window.addEventListener("pointermove", move, { passive: false });
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", up);
      window.addEventListener("keydown", key);
      drag = {
        id,
        group,
        axis,
        pointerId: e.pointerId,
        row,
        over: null,
        position: null,
        scroller: scrollParent(row ?? handle),
        lastX: e.clientX,
        lastY: e.clientY,
        raf: null,
        onDrop,
        cleanup: () => {
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", up);
          window.removeEventListener("pointercancel", up);
          window.removeEventListener("keydown", key);
          try {
            handle.releasePointerCapture(e.pointerId);
          } catch {
            // Already released.
          }
        },
      };
      row?.classList.add("is-dragging");
      document.body.classList.add("is-reordering");
      drag.raf = requestAnimationFrame(autoScroll);
    },
  };
}

/** Attributes that make an element a drop target for reorderHandleProps. */
export function reorderRowProps(id: string, group: string) {
  return { "data-reorder-id": id, "data-reorder-group": group };
}
