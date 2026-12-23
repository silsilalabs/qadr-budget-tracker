import {
  Children,
  cloneElement,
  Fragment,
  isValidElement,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from "react";
import { Eye, EyeOff, GripVertical, LayoutGrid, RotateCcw } from "lucide-react";
import {
  cardsPerRow,
  fitSpans,
  moveHomeItem,
  normalizeHomeList,
  stepHomeItem,
  toggleHomeItem,
  type HomeLayout,
  type HomeListLayout,
} from "./homeArrangement";
import { useLocale } from "./i18n";
import { reorderHandleProps, reorderRowProps } from "./ui/reorder";
import { Button } from "@silsilalabs/ui";

const STORAGE_PREFIX = "qadr.home.layout.";

function readLayout(key: string): HomeLayout | null {
  if (!key) return null;
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
      return parsed as HomeLayout;
  } catch {
    // A blocked or stale local preference should never prevent opening Home.
  }
  return null;
}

/**
 * The Home layout for one surface ("web" or the Android app) in one
 * workspace, saved on this device like the Home account picks.
 */
export function useHomeLayout(surface: "web" | "mobile", ownerScope: string) {
  const key = ownerScope ? `${STORAGE_PREFIX}${surface}.${ownerScope}` : "";
  const [override, setOverride] = useState<{ key: string; layout: HomeLayout } | null>(null);
  const layout = override?.key === key ? override.layout : (readLayout(key) ?? {});
  const write = (next: HomeLayout) => {
    setOverride({ key, layout: next });
    try {
      if (!key) return;
      if (Object.keys(next).length) localStorage.setItem(key, JSON.stringify(next));
      else localStorage.removeItem(key);
    } catch {
      // Remain editable for this visit even when storage is unavailable.
    }
  };
  return {
    list: (name: string, ids: readonly string[], defaultHidden: readonly string[] = []) =>
      normalizeHomeList(layout[name], ids, defaultHidden),
    saveList: (name: string, value: HomeListLayout) => write({ ...layout, [name]: value }),
    reset: () => write({}),
    customized: Object.keys(layout).length > 0,
  };
}

/** Which workspace Home is being edited in, so switching workspace ends it. */
export function useHomeEditing(scopeKey: string) {
  const [editingFor, setEditingFor] = useState<string | null>(null);
  const editing = editingFor !== null && editingFor === scopeKey;
  return {
    editing,
    start: () => setEditingFor(scopeKey),
    stop: () => setEditingFor(null),
  };
}

export interface HomeItem {
  id: string;
  label: string;
  node: ReactNode;
  /** Extra classes for the wrapper, e.g. a half-width section. */
  className?: string;
  /** Keep the content usable while editing (it holds cards of its own). */
  liveWhileEditing?: boolean;
}

/**
 * Lays out a reorderable list of Home sections or cards. Outside edit mode
 * hidden items are left out. In edit mode every item gets a grip to drag it
 * (mouse, finger or keyboard arrows) and, where allowed, a show/hide switch.
 */
export function arrangeHomeItems({
  items,
  list,
  editing,
  group,
  axis = "y",
  variant = "section",
  wrap = true,
  canHide = true,
  onChange,
  t,
}: {
  items: HomeItem[];
  list: HomeListLayout;
  editing: boolean;
  group: string;
  axis?: "y" | "grid";
  variant?: "section" | "card";
  /** Wrap items outside edit mode too (false renders them as they are). */
  wrap?: boolean;
  canHide?: boolean;
  onChange: (next: HomeListLayout) => void;
  t: ReturnType<typeof useLocale>["t"];
}): ReactElement[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const ordered = list.order.flatMap((id) => byId.get(id) ?? []);
  const hidden = new Set(list.hidden);
  const shown = editing ? ordered : ordered.filter((item) => !hidden.has(item.id));
  return shown.map((item) => {
    const isHidden = hidden.has(item.id);
    const classes = [
      "home-block",
      variant === "card" ? "is-card" : "",
      item.className ?? "",
      editing ? "is-editing" : "",
      editing && isHidden ? "is-hidden" : "",
    ].filter(Boolean).join(" ");
    if (!editing) {
      if (!wrap)
        return isValidElement(item.node)
          ? cloneElement(item.node, { key: item.id })
          : <Fragment key={item.id}>{item.node}</Fragment>;
      return <div key={item.id} className={classes}>{item.node}</div>;
    }
    return (
      <div key={item.id} className={classes} {...reorderRowProps(item.id, group)}>
        <div className="home-block-bar">
          <button
            {...reorderHandleProps({
              id: item.id,
              group,
              axis,
              label: t("home.moveItem", { name: item.label }),
              disabled: ordered.length < 2,
              onDrop: (targetId, position) =>
                onChange({ ...list, order: moveHomeItem(list.order, item.id, targetId, position) }),
              onStep: (delta) => {
                onChange({ ...list, order: stepHomeItem(list.order, item.id, delta) });
                // Moving a row can take focus off its grip; put it back.
                requestAnimationFrame(() =>
                  document
                    .querySelector<HTMLElement>(
                      `[data-reorder-group="${CSS.escape(group)}"][data-reorder-id="${CSS.escape(item.id)}"] [data-reorder-handle]`,
                    )
                    ?.focus(),
                );
              },
            })}
          >
            <GripVertical size={18} aria-hidden />
          </button>
          <span className="home-block-label"><bdi>{item.label}</bdi></span>
          {canHide && (
            <Button
              variant="text"
              className="home-block-toggle"
              type="button"
              aria-pressed={!isHidden}
              aria-label={isHidden ? t("home.showItem", { name: item.label }) : t("home.hideItem", { name: item.label })}
              onClick={() => onChange(toggleHomeItem(list, item.id, !isHidden))}
            >
              {isHidden ? <Eye size={15} aria-hidden /> : <EyeOff size={15} aria-hidden />}
              {isHidden ? t("home.show") : t("home.hide")}
            </Button>
          )}
        </div>
        {!isHidden && (
          <div className="home-block-body" inert={item.liveWhileEditing ? undefined : true}>
            {item.node}
          </div>
        )}
      </div>
    );
  });
}

/** The bar shown at the top of Home while editing, or the button to start. */
export function HomeEditBar({
  editing,
  customized,
  onStart,
  onDone,
  onReset,
  compact = false,
}: {
  editing: boolean;
  customized: boolean;
  onStart: () => void;
  onDone: () => void;
  onReset: () => void;
  compact?: boolean;
}) {
  const { t } = useLocale();
  if (!editing) {
    if (compact) return null;
    return (
      <div className="home-customize-row">
        <Button variant="text" type="button" onClick={onStart}>
          <LayoutGrid size={15} aria-hidden /> {t("home.customize")}
        </Button>
      </div>
    );
  }
  return (
    <div className="home-edit-bar" role="region" aria-label={t("home.customize")}>
      <p>{t("home.customizing")}</p>
      <div className="home-edit-actions">
        <Button variant="secondary" type="button" disabled={!customized} onClick={onReset}>
          <RotateCcw size={15} aria-hidden /> {t("home.reset")}
        </Button>
        <Button variant="primary" type="button" onClick={onDone}>
          {t("home.done")}
        </Button>
      </div>
    </div>
  );
}

/**
 * A row of cards that share the width: as many per row as the screen has
 * room for (each at least `minItem` wide, at most `cap`), split into even
 * rows, with every card stretching to fill its row. Three cards on a screen
 * with room for four simply get wider.
 */
export function FitRow({
  className,
  minItem,
  cap,
  shortFirst = false,
  children,
}: {
  className: string;
  minItem: number;
  cap: number;
  shortFirst?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const items = Children.toArray(children).filter(isValidElement) as ReactElement<{
    style?: CSSProperties;
  }>[];
  const spans = fitSpans(items.length, cardsPerRow(width, minItem, 16, cap), shortFirst);
  return (
    <div ref={ref} className={`fit-row ${className}`}>
      {items.map((el, index) =>
        cloneElement(el, {
          style: { ...el.props.style, "--fit-cols": spans[index] } as CSSProperties,
        }),
      )}
    </div>
  );
}
