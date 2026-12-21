import {
  Children,
  Fragment,
  isValidElement,
  useContext,
  useRef,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from "react";
import { Select, type SelectOption } from "@silsilalabs/ui";
import { UNSAFE_PortalProvider } from "react-aria";
import {
  AccountOptions,
  accountOptionGroupLabel,
  accountOptionLabel,
} from "../AccountOptions";
import { accountOptionGroups, isReadOnlyAccount } from "../accountOptionGroups";
import { AccountViewerContext } from "../accountViewer";
import { CategoryOptions } from "../CategoryOptions";
import {
  buildCategoryChoiceGroups,
  categoryOptionLabel,
  sortPickerGroups,
} from "../categoryOptions";
import { translateText as uiText, useLocale, type Locale } from "../i18n";

/** What a change handler written for a native `<select>` reads. */
export interface SelectFieldChange {
  readonly target: { readonly value: string; readonly name: string };
  readonly currentTarget: { readonly value: string; readonly name: string };
}

export interface SelectFieldProps {
  readonly label?: ReactNode;
  readonly hint?: ReactNode;
  readonly error?: ReactNode;
  readonly name?: string;
  readonly value?: string | number | null;
  readonly defaultValue?: string | number;
  readonly onChange?: (event: SelectFieldChange) => void;
  readonly disabled?: boolean;
  readonly required?: boolean;
  readonly placeholder?: string;
  readonly "aria-label"?: string;
  readonly className?: string;
  readonly style?: CSSProperties;
  readonly title?: string;
  readonly id?: string;
  /** Native-style `<option>` / `<optgroup>` children, `CategoryOptions` or `AccountOptions`. */
  readonly children?: ReactNode;
}

type Viewer = Parameters<typeof isReadOnlyAccount>[1];

function text(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(text).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return text(node.props.children);
  return "";
}

function categoryOptions(
  props: Parameters<typeof CategoryOptions>[0],
  locale: Locale,
): SelectOption[] {
  const base =
    props.groups ??
    buildCategoryChoiceGroups({
      categories: props.categories ?? [],
      households: props.households,
      includeOwned: props.includeOwned ?? true,
      translate: uiText,
    });
  const skip = new Set(props.exclude ?? []);
  const groups = sortPickerGroups(
    base
      .map((g) => ({ ...g, categories: g.categories.filter((c) => !skip.has(c.id)) }))
      .filter((g) => g.categories.length),
    undefined,
    locale,
  );
  const grouped = groups.length > 1;
  return groups.flatMap((g) =>
    g.categories.map((c) => ({
      value: c.id,
      label: categoryOptionLabel(c),
      ...(grouped ? { description: g.label } : {}),
    })),
  );
}

function accountOptions(
  props: Parameters<typeof AccountOptions>[0],
  viewer: Viewer,
): SelectOption[] {
  const listed = (
    props.includeReadOnly
      ? props.accounts
      : props.accounts.filter((a) => a.id === props.keep || !isReadOnlyAccount(a, viewer))
  ).filter((a) => !props.exclude || a.id !== props.exclude);
  return accountOptionGroups(listed).flatMap(({ label, offBudget, accounts }) =>
    accounts.map((a) => {
      const rendered = props.render?.(a);
      const own = isValidElement<{ value?: unknown; children?: ReactNode; disabled?: boolean }>(
        rendered,
      )
        ? rendered.props
        : null;
      return {
        value: own?.value === undefined ? a.id : String(own.value),
        label: own ? text(own.children).replace(/\s+/g, " ").trim() : accountOptionLabel(a),
        ...(label ? { description: accountOptionGroupLabel(label, offBudget) } : {}),
        ...(own?.disabled ? { disabled: true } : {}),
      };
    }),
  );
}

function collect(
  children: ReactNode,
  ctx: { locale: Locale; viewer: Viewer },
  group?: string,
  disabledGroup = false,
): SelectOption[] {
  const out: SelectOption[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    const el = child as ReactElement<Record<string, unknown>>;
    const p = el.props;
    if (el.type === Fragment) {
      out.push(...collect(p.children as ReactNode, ctx, group, disabledGroup));
    } else if (el.type === "option") {
      const label = text(p.children as ReactNode).replace(/\s+/g, " ").trim();
      const value = p.value === undefined ? label : String(p.value);
      out.push({
        value,
        label,
        ...(group ? { description: group } : {}),
        ...(p.disabled || disabledGroup ? { disabled: true } : {}),
      });
    } else if (el.type === "optgroup") {
      out.push(
        ...collect(p.children as ReactNode, ctx, String(p.label ?? ""), Boolean(p.disabled)),
      );
    } else if (el.type === CategoryOptions) {
      out.push(...categoryOptions(p as Parameters<typeof CategoryOptions>[0], ctx.locale));
    } else if (el.type === AccountOptions) {
      out.push(...accountOptions(p as Parameters<typeof AccountOptions>[0], ctx.viewer));
    } else {
      throw new Error("SelectField: unsupported child; pass <option>, <optgroup> or an options list");
    }
  });
  return out;
}

/**
 * Sifr's dropdown: the library `Select`, fed with the same `<option>` /
 * `<optgroup>` / `CategoryOptions` / `AccountOptions` children a native
 * `<select>` took. Option groups become each option's description, and
 * `onChange` gets an event-shaped object so native handlers keep working.
 */
export function SelectField({
  children,
  onChange,
  name,
  className,
  style,
  title,
  id,
  value,
  defaultValue,
  ...rest
}: SelectFieldProps) {
  const { locale } = useLocale();
  const viewer = useContext(AccountViewerContext);
  const options = collect(children, { locale, viewer });
  const hostRef = useRef<HTMLDivElement>(null);
  const fieldLabel = (rest["aria-label"] ?? text(rest.label)).replace(/\s+/g, " ").trim();
  return (
    <div
      ref={hostRef}
      className={["sifr-select", className].filter(Boolean).join(" ")}
      style={style}
      title={title}
      id={id}
      data-select-label={fieldLabel || undefined}
    >
      {/* A modal <dialog> sits in the top layer and makes the rest of the page
          inert, so the option list has to open inside it. */}
      <UNSAFE_PortalProvider
        getContainer={() => hostRef.current?.closest("dialog") ?? document.body}
      >
        <Select
          {...rest}
          {...(name === undefined ? {} : { name })}
          {...(value === undefined ? {} : { value: value === null ? null : String(value) })}
          {...(defaultValue === undefined ? {} : { defaultValue: String(defaultValue) })}
          options={options}
          onChange={(value) => {
            const target = { value, name: name ?? "" };
            onChange?.({ target, currentTarget: target });
          }}
        />
      </UNSAFE_PortalProvider>
    </div>
  );
}
