import {
  Children,
  Fragment,
  isValidElement,
  useContext,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from "react";
import { Icon, Select, type SelectItem, type SelectOption } from "@silsilalabs/ui";
import { UNSAFE_PortalProvider } from "react-aria";
import {
  Button as AriaButton,
  ComboBox as AriaComboBox,
  Header as AriaHeader,
  Input as AriaInput,
  Label as AriaLabel,
  ListBox as AriaListBox,
  ListBoxItem as AriaListBoxItem,
  ListBoxSection as AriaListBoxSection,
  Popover as AriaPopover,
  PopoverContext as AriaPopoverContext,
  useSlottedContext,
} from "react-aria-components";
import { Check, ChevronDown } from "lucide-react";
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
  /**
   * Show option groups as divided sections with a heading, instead of naming
   * each option's group under it.
   */
  readonly grouped?: boolean;
  /**
   * Let people type to narrow a long list; groups show as sections. On by
   * default when the options include accounts or categories.
   */
  readonly searchable?: boolean;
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
  // Always under a section heading, even when there is only one section, so
  // an income list (personal categories only) looks like an expense list.
  return groups.flatMap((g) =>
    g.categories.map((c) => ({
      value: c.id,
      label: categoryOptionLabel(c),
      description: g.label,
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

/** Turns each run of options that share a group description into a section. */
function toSections(options: readonly SelectOption[]): SelectItem[] {
  const out: SelectItem[] = [];
  let current: { label: string; options: SelectOption[] } | null = null;
  for (const option of options) {
    if (!option.description) {
      current = null;
      out.push(option);
      continue;
    }
    const { description, ...rest } = option;
    if (!current || current.label !== description) {
      current = { label: description, options: [] };
      out.push(current);
    }
    current.options.push(rest);
  }
  // A group name that shows twice would make two sections with one key.
  const seen = new Map<string, number>();
  return out.map((item) => {
    if (!("options" in item)) return item;
    const n = seen.get(item.label) ?? 0;
    seen.set(item.label, n + 1);
    return n ? { ...item, id: `${item.label}#${n}` } : item;
  });
}

/** Native `<option>` values may be "", which a list key cannot be. */
const EMPTY_KEY = "\u0000empty";
const toKey = (value: string) => (value === "" ? EMPTY_KEY : value);
const fromKey = (key: string) => (key === EMPTY_KEY ? "" : key);

function SearchSelect({
  options,
  value,
  defaultValue,
  onChange,
  label,
  ariaLabel,
  hint,
  error,
  required,
  placeholder,
  disabled,
  name,
}: {
  options: readonly SelectOption[];
  /** Controlled value; leave undefined for a field that keeps its own. */
  value?: string;
  defaultValue?: string;
  onChange: (value: string) => void;
  label?: ReactNode;
  ariaLabel: string;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  placeholder?: string;
  disabled?: boolean;
  name?: string;
}) {
  const [own, setOwn] = useState(defaultValue ?? "");
  const current = value ?? own;
  const choose = (next: string) => {
    if (value === undefined) setOwn(next);
    onChange(next);
  };
  const items = toSections(options);
  const renderOption = (option: SelectOption) => (
    <AriaListBoxItem
      key={toKey(option.value)}
      id={toKey(option.value)}
      textValue={option.label}
      isDisabled={option.disabled ?? false}
      className="sl-listbox-option"
    >
      {({ isSelected }) => (
        <>
          <span className="sl-listbox-option__text">
            <span className="sifr-option-label" title={option.label}>{option.label}</span>
          </span>
          {isSelected && <Icon icon={Check} size="sm" tone="primary" />}
        </>
      )}
    </AriaListBoxItem>
  );
  return (
    <>
      <AriaComboBox
        {...(label === undefined || label === null || label === "" ? { "aria-label": ariaLabel } : {})}
        className="sl-field"
        menuTrigger="focus"
        isDisabled={disabled ?? false}
        isRequired={required ?? false}
        isInvalid={Boolean(error)}
        selectedKey={toKey(current)}
        onSelectionChange={(key) => {
          if (key !== null) choose(fromKey(String(key)));
        }}
      >
        {label !== undefined && label !== null && label !== "" && (
          <AriaLabel className="sl-field__label-row">
            <span>{label}</span>
            {required && (
              <span className="sl-field__required" aria-hidden="true">
                *
              </span>
            )}
          </AriaLabel>
        )}
        <div
          className={[
            "sl-control",
            error ? "sl-control--invalid" : "",
            disabled ? "sl-control--disabled" : "",
          ]
            .filter(Boolean)
            .join(" ")}
        >
          <AriaInput
            className="sl-control__input"
            {...(placeholder ? { placeholder } : {})}
            onFocus={(e) => e.currentTarget.select()}
          />
          <AriaButton className="sl-control__action">
            <Icon icon={ChevronDown} size="sm" />
          </AriaButton>
        </div>
        <DialogPopover
          className="sl-listbox-popover sifr-search-select-popover"
          offset={6}
        >
          <AriaListBox
            className="sl-listbox"
            renderEmptyState={() => (
              <div className="sl-listbox-empty">{uiText("No matches")}</div>
            )}
          >
            {items.map((item) =>
              "options" in item ? (
                <AriaListBoxSection
                  key={`group:${item.id ?? item.label}`}
                  id={`group:${item.id ?? item.label}`}
                  className="sl-listbox-section"
                >
                  <AriaHeader className="sl-listbox-section__header">{item.label}</AriaHeader>
                  {item.options.map(renderOption)}
                </AriaListBoxSection>
              ) : (
                renderOption(item)
              ),
            )}
          </AriaListBox>
        </DialogPopover>
        {error ? (
          <p role="alert" className="sl-field__error">
            {error}
          </p>
        ) : (
          hint && <p className="sl-field__hint">{hint}</p>
        )}
      </AriaComboBox>
      {/* A plain select kept in step, as the library Select keeps one, so
          forms and tests can read and set the value. */}
      <div className="sl-visually-hidden" aria-hidden="true">
        <select
          className="sifr-search-select-native"
          tabIndex={-1}
          {...(name === undefined ? {} : { name })}
          value={current}
          disabled={disabled}
          required={required}
          onChange={(e) => choose(e.target.value)}
        >
          {/* Like the library's hidden select, a blank first option. */}
          <option value="">{"\u00a0"}</option>
          {options.map((option) => (
            <option key={toKey(option.value)} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}

/**
 * Inside an open modal <dialog>, a popover has to render in the dialog (the
 * rest of the page is inert) but must not be clipped by its scrolling. Use the
 * same fixed, full-screen layer the library's own popovers use.
 */
/**
 * The option list, opened in the dialog's fixed layer when the field is in a
 * modal. The layer is looked up from the field when the list opens: looking
 * it up while the field first renders found nothing, so the first list
 * opened inside the scrolling dialog itself and made it jump.
 */
function DialogPopover(props: ComponentProps<typeof AriaPopover>) {
  const ctx = useSlottedContext(AriaPopoverContext);
  const trigger = (props.triggerRef ?? ctx?.triggerRef)?.current ?? null;
  const layer = props.UNSTABLE_portalContainer ?? dialogLayer(trigger);
  return <AriaPopover {...props} {...(layer ? { UNSTABLE_portalContainer: layer } : {})} />;
}

function dialogLayer(from: Element | null): Element | undefined {
  const dialog = from?.closest("dialog[open]");
  if (!dialog) return undefined;
  let root = Array.from(dialog.children).find((c) => c.hasAttribute("data-sl-portal-root"));
  if (!root) {
    root = dialog.ownerDocument.createElement("div");
    root.setAttribute("data-sl-portal-root", "");
    root.className = "sl-portal-root";
    dialog.appendChild(root);
  }
  return root;
}

/** True when the options include accounts or categories, which can run long. */
function hasPicker(children: ReactNode): boolean {
  let found = false;
  Children.forEach(children, (child) => {
    if (found || !isValidElement(child)) return;
    const el = child as ReactElement<{ children?: ReactNode }>;
    if (el.type === CategoryOptions || el.type === AccountOptions) found = true;
    else if (el.type === Fragment || el.type === "optgroup") found = hasPicker(el.props.children);
  });
  return found;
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
  grouped = false,
  searchable,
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
        {(searchable ?? hasPicker(children)) ? (
          <SearchSelect
            options={options}
            {...(value === undefined ? {} : { value: value === null ? "" : String(value) })}
            {...(defaultValue === undefined ? {} : { defaultValue: String(defaultValue) })}
            ariaLabel={fieldLabel}
            {...(rest.label === undefined ? {} : { label: rest.label })}
            {...(rest.hint === undefined ? {} : { hint: rest.hint })}
            {...(rest.error === undefined ? {} : { error: rest.error })}
            {...(rest.required === undefined ? {} : { required: rest.required })}
            {...(rest.placeholder === undefined ? {} : { placeholder: rest.placeholder })}
            {...(rest.disabled === undefined ? {} : { disabled: rest.disabled })}
            {...(name === undefined ? {} : { name })}
            onChange={(next) => {
              const target = { value: next, name: name ?? "" };
              onChange?.({ target, currentTarget: target });
            }}
          />
        ) : (
        <Select
          {...rest}
          {...(name === undefined ? {} : { name })}
          {...(value === undefined ? {} : { value: value === null ? null : String(value) })}
          {...(defaultValue === undefined ? {} : { defaultValue: String(defaultValue) })}
          options={grouped ? toSections(options) : options}
          onChange={(value) => {
            const target = { value, name: name ?? "" };
            onChange?.({ target, currentTarget: target });
          }}
        />
        )}
      </UNSAFE_PortalProvider>
    </div>
  );
}
