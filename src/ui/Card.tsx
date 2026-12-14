import type { HTMLAttributes, ReactNode } from "react";

/*
 * Card layout primitives. A Panel is a frame with no padding: put its content in
 * PanelHeading, PanelBody or PanelFooter, or mark a full-width child (a table)
 * with className="panel-bleed". Use Card for a small, self-contained padded card.
 * See the "Card layout primitives" block in src/styles/base.css.
 */

type Props<T extends HTMLElement = HTMLElement> = HTMLAttributes<T> & {
  as?: "section" | "article" | "div" | "aside";
  children?: ReactNode;
};

function cx(base: string, extra?: string) {
  return extra ? `${base} ${extra}` : base;
}

export function Panel({ as: Tag = "section", className, ...rest }: Props) {
  return <Tag className={cx("panel", className)} {...rest} />;
}

export function Card({ as: Tag = "article", className, ...rest }: Props) {
  return <Tag className={cx("panel card", className)} {...rest} />;
}

export function PanelHeading({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx("panel-heading", className)} {...rest} />;
}

export function PanelBody({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx("panel-body", className)} {...rest} />;
}

export function PanelFooter({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx("panel-footer", className)} {...rest} />;
}
