import type { HTMLAttributes, ReactNode } from "react";
import {
  Card as UiCard,
  Panel as UiPanel,
  PanelBleed as UiPanelBleed,
  PanelBody as UiPanelBody,
  PanelFooter as UiPanelFooter,
  PanelHeading as UiPanelHeading,
  PanelInset as UiPanelInset,
} from "@silsilalabs/ui";

/*
 * Card layout primitives built on `@silsilalabs/ui`.
 * A Panel is a frame with no padding: put its content in PanelHeading,
 * PanelBody, PanelInset, PanelFooter, or PanelBleed. Use Card for a small,
 * self-contained padded card.
 */

type Props<T extends HTMLElement = HTMLElement> = HTMLAttributes<T> & {
  as?: "section" | "article" | "div" | "aside";
  children?: ReactNode;
};

function cx(base: string, extra?: string) {
  return extra ? `${base} ${extra}` : base;
}

export function Panel({ as = "section", className, ...rest }: Props) {
  return <UiPanel as={as} className={cx("panel", className)} {...rest} />;
}

export function Card({ as = "article", className, ...rest }: Props) {
  return <UiCard as={as} className={cx("panel card", className)} {...rest} />;
}

export function PanelHeading({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <UiPanelHeading className={cx("panel-heading", className)} {...rest} />;
}

export function PanelBody({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <UiPanelBody className={cx("panel-body", className)} {...rest} />;
}

export function PanelInset({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <UiPanelInset className={cx("panel-inset", className)} {...rest} />;
}

export function PanelFooter({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <UiPanelFooter className={cx("panel-footer", className)} {...rest} />;
}

export function PanelBleed({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <UiPanelBleed className={cx("panel-bleed", className)} {...rest} />;
}
