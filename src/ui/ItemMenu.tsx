import React, {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Icon as UiIcon } from "@silsilalabs/ui";
import type { LucideIcon } from "lucide-react";
import { translateText as uiText } from "../i18n";

/**
 * The options menu that opens on a long press (touch), a right-click or the
 * keyboard's menu key on a transaction, category, budget or account.
 * One host renders it; any row can open it with `itemMenuProps`.
 */
export interface ItemMenuAction {
  label: string;
  icon?: LucideIcon;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
}

interface MenuRequest {
  id: number;
  x: number;
  y: number;
  title: string;
  actions: ItemMenuAction[];
  /** Where focus goes back to when the menu closes. */
  returnFocus: HTMLElement | null;
}

let current: MenuRequest | null = null;
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function openItemMenu(
  request: Omit<MenuRequest, "id" | "returnFocus"> & {
    returnFocus?: HTMLElement | null;
  },
) {
  const actions = request.actions.filter(Boolean);
  if (!actions.length) return;
  current = {
    ...request,
    actions,
    id: nextId++,
    returnFocus:
      request.returnFocus ??
      (document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null),
  };
  emit();
}

export function closeItemMenu() {
  if (!current) return;
  const focus = current.returnFocus;
  current = null;
  emit();
  if (focus?.isConnected) focus.focus({ preventScroll: true });
}

const LONG_PRESS_MS = 480;
const MOVE_TOLERANCE = 10;

// Only one finger press is tracked at a time, so this state is shared.
let pressTimer: number | null = null;
let pressStart: { x: number; y: number } | null = null;
let firedAt = 0;

function clearPress() {
  if (pressTimer !== null) window.clearTimeout(pressTimer);
  pressTimer = null;
  pressStart = null;
}

export type ItemMenuSpec = {
  title: string;
  actions: (ItemMenuAction | false | null | undefined)[];
};

/**
 * Props for a row that opens the options menu on right-click, on a long
 * press with a finger or pen, and on the menu key / Shift+F10. The click
 * that follows a long press is swallowed so the row's own tap action
 * (usually "edit") doesn't fire as well. Not a hook, so it can be used
 * inside `.map()`.
 */
export function itemMenuProps(
  getMenu: () => ItemMenuSpec,
  options: { disabled?: boolean } = {},
) {
  if (options.disabled) return {};
  const open = (x: number, y: number, target: HTMLElement | null) => {
    const menu = getMenu();
    openItemMenu({
      x,
      y,
      title: menu.title,
      actions: menu.actions.filter((a): a is ItemMenuAction => Boolean(a)),
      returnFocus: target,
    });
  };
  return {
    "data-item-menu": "",
    onContextMenu: (e: React.MouseEvent<HTMLElement>) => {
      if (isEditable(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      // Android fires contextmenu after our own long-press timer; open once.
      if (Date.now() - firedAt < 900) return;
      let { clientX: x, clientY: y } = e;
      if (x === 0 && y === 0) {
        const r = e.currentTarget.getBoundingClientRect();
        x = r.left + Math.min(r.width / 2, 48);
        y = r.top + r.height / 2;
      }
      open(x, y, e.currentTarget);
    },
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType === "mouse" || isEditable(e.target)) return;
      if ((e.target as HTMLElement).closest?.("[data-reorder-handle]")) return;
      clearPress();
      pressStart = { x: e.clientX, y: e.clientY };
      const el = e.currentTarget;
      const { clientX, clientY } = e;
      pressTimer = window.setTimeout(() => {
        pressTimer = null;
        pressStart = null;
        firedAt = Date.now();
        navigator.vibrate?.(12);
        open(clientX, clientY, el);
      }, LONG_PRESS_MS);
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const s = pressStart;
      if (!s) return;
      if (
        Math.abs(e.clientX - s.x) > MOVE_TOLERANCE ||
        Math.abs(e.clientY - s.y) > MOVE_TOLERANCE
      )
        clearPress();
    },
    onPointerUp: clearPress,
    onPointerCancel: clearPress,
    onClickCapture: (e: React.MouseEvent) => {
      if (Date.now() - firedAt < 900) {
        e.preventDefault();
        e.stopPropagation();
        firedAt = 0;
      }
    },
  };
}

function isEditable(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  return Boolean(el?.closest?.("input, textarea, select, [contenteditable]"));
}

/** Renders the open options menu. Mount once near the app root. */
export function ItemMenuHost() {
  const request = useSyncExternalStore(subscribe, () => current);
  if (!request) return null;
  return <ItemMenuPopup key={request.id} request={request} />;
}

function ItemMenuPopup({ request }: { request: MenuRequest }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const sheet =
    typeof window !== "undefined" &&
    window.matchMedia?.("(max-width: 640px)").matches;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || sheet) return;
    const r = el.getBoundingClientRect();
    const pad = 8;
    const left = Math.max(
      pad,
      Math.min(request.x, window.innerWidth - r.width - pad),
    );
    const top =
      request.y + r.height + pad > window.innerHeight
        ? Math.max(pad, request.y - r.height)
        : request.y;
    setPos({ left, top });
  }, [request, sheet]);

  useEffect(() => {
    const el = ref.current;
    el?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({
      preventScroll: true,
    });
    const onDown = (e: PointerEvent) => {
      if (!el?.contains(e.target as Node)) closeItemMenu();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeItemMenu();
      }
    };
    const onScroll = (e: Event) => {
      if (!el?.contains(e.target as Node)) closeItemMenu();
    };
    const onResize = () => closeItemMenu();
    // Wait a tick so the press that opened the menu doesn't close it.
    const t = window.setTimeout(() => {
      document.addEventListener("pointerdown", onDown, true);
      window.addEventListener("scroll", onScroll, true);
    }, 0);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const items = [
      ...(ref.current?.querySelectorAll<HTMLButtonElement>(
        "button.item-menu-action:not(:disabled)",
      ) ?? []),
    ];
    if (!items.length) return;
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? items.length - 1
          : (i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    items[next].focus();
  };

  return (
    <>
      {sheet && (
        <div
          className="item-menu-backdrop"
          aria-hidden
          onClick={() => closeItemMenu()}
        />
      )}
      <div
        ref={ref}
        className={`item-menu${sheet ? " is-sheet" : ""}`}
        role="menu"
        aria-label={request.title}
        onKeyDown={onKeyDown}
        onContextMenu={(e) => e.preventDefault()}
        style={
          sheet
            ? undefined
            : {
                left: pos?.left ?? request.x,
                top: pos?.top ?? request.y,
                visibility: pos ? undefined : "hidden",
              }
        }
      >
        <div className="item-menu-title">{request.title}</div>
        {request.actions.map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.label}
              type="button"
              role="menuitem"
              className={`item-menu-action${action.danger ? " is-danger" : ""}`}
              disabled={action.disabled}
              onClick={() => {
                closeItemMenu();
                action.onSelect();
              }}
            >
              {Icon && <UiIcon icon={Icon} size="sm" />}
              <span>{uiText(action.label)}</span>
            </button>
          );
        })}
        {sheet && (
          <button
            type="button"
            className="item-menu-action item-menu-cancel"
            onClick={() => closeItemMenu()}
          >
            <span>{uiText("Cancel")}</span>
          </button>
        )}
      </div>
    </>
  );
}
