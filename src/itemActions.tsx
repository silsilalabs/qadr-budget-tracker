import { createContext, useContext } from "react";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Pencil,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import type { Account, Budget, Category, Transaction } from "./domain";
import type { DropPosition, Orderable } from "./ordering";
import type { ItemMenuAction, ItemMenuSpec } from "./ui/ItemMenu";

/**
 * Edit, duplicate, delete and move for the four kinds of rows that have an
 * options menu. main.tsx provides the real handlers; lists read them from
 * context so the phone and desktop layouts share one implementation.
 */
export type ItemKindMap = {
  transaction: Transaction;
  category: Category;
  budget: Budget;
  account: Account;
};
export type ItemKind = keyof ItemKindMap;

export interface ItemActionsApi {
  busy: boolean;
  /** False when the database has no sort_order column yet (or offline). */
  canReorder: boolean;
  edit<K extends ItemKind>(kind: K, item: ItemKindMap[K]): void;
  duplicate<K extends ItemKind>(kind: K, item: ItemKindMap[K]): void;
  remove<K extends ItemKind>(kind: K, item: ItemKindMap[K]): void;
  /**
   * Moves `id` next to `targetId` in `list`, which is the list as shown,
   * first row first. Not for transactions.
   */
  reorder(
    kind: Exclude<ItemKind, "transaction">,
    list: readonly Orderable[],
    id: string,
    targetId: string,
    position: DropPosition,
  ): void;
  /** Moves a transaction next to another one on the same day (chronological terms). */
  reorderTransaction(id: string, targetId: string, position: DropPosition): void;
}

const noop = () => {};
export const ItemActionsContext = createContext<ItemActionsApi>({
  busy: false,
  canReorder: false,
  edit: noop,
  duplicate: noop,
  remove: noop,
  reorder: noop,
  reorderTransaction: noop,
});

export const useItemActions = () => useContext(ItemActionsContext);

const kindLabel: Record<ItemKind, string> = {
  transaction: "transaction",
  category: "category",
  budget: "budget",
  account: "account",
};

/**
 * The standard menu: Edit, Duplicate, Move up, Move down, Delete.
 * `moveUp`/`moveDown` are left out when the row can't move that way.
 */
export function standardItemMenu<K extends ItemKind>(
  api: ItemActionsApi,
  kind: K,
  item: ItemKindMap[K],
  title: string,
  extra: {
    moveUp?: (() => void) | null;
    moveDown?: (() => void) | null;
    before?: ItemMenuAction[];
    after?: ItemMenuAction[];
  } = {},
): ItemMenuSpec {
  const noun = kindLabel[kind];
  const action = (
    label: string,
    icon: LucideIcon,
    onSelect: () => void,
    more: Partial<ItemMenuAction> = {},
  ): ItemMenuAction => ({ label, icon, onSelect, ...more });
  return {
    title,
    actions: [
      ...(extra.before ?? []),
      action("Edit", Pencil, () => api.edit(kind, item), { disabled: api.busy }),
      action("Duplicate", Copy, () => api.duplicate(kind, item), {
        disabled: api.busy,
      }),
      api.canReorder &&
        extra.moveUp &&
        action("Move up", ArrowUp, extra.moveUp, { disabled: api.busy }),
      api.canReorder &&
        extra.moveDown &&
        action("Move down", ArrowDown, extra.moveDown, { disabled: api.busy }),
      ...(extra.after ?? []),
      action(`Delete ${noun}`, Trash2, () => api.remove(kind, item), {
        danger: true,
        disabled: api.busy,
      }),
    ],
  };
}

/** Move-up / move-down handlers for row `index` of a displayed list. */
export function stepMoves(
  api: ItemActionsApi,
  kind: Exclude<ItemKind, "transaction">,
  list: readonly Orderable[],
  index: number,
) {
  const id = list[index]?.id;
  return {
    moveUp:
      index > 0
        ? () => api.reorder(kind, list, id, list[index - 1].id, "before")
        : null,
    moveDown:
      index < list.length - 1
        ? () => api.reorder(kind, list, id, list[index + 1].id, "after")
        : null,
  };
}
