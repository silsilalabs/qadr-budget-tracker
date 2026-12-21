import type { MouseEvent } from "react";

/**
 * True when a click on a modal <dialog> landed on its backdrop, outside the
 * dialog box. A click whose target is the dialog itself is not enough: while
 * a dropdown's option list is open, the rest of the dialog is inert, so the
 * button that opened it reports its clicks on the dialog.
 */
export function isBackdropClick(e: MouseEvent<HTMLElement>): boolean {
  if (e.target !== e.currentTarget) return false;
  const box = e.currentTarget.getBoundingClientRect();
  return (
    e.clientX < box.left ||
    e.clientX > box.right ||
    e.clientY < box.top ||
    e.clientY > box.bottom
  );
}
