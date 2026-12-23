import { SegmentedControl } from "@silsilalabs/ui";
import { SelectField } from "./ui/SelectField";
import { translateText as uiText } from "./i18n";
import type { LedgerScope, ScopeHousehold } from "./scope";

const SCOPED_LEDGER_PAGES = new Set([
  "Overview",
  "Transactions",
  "Accounts",
  "Categories",
  "Budgets",
  "Reports",
  "Insights",
  "Net Worth",
  "Household",
  "Household accounts",
  "Household budgets",
  "Household categories",
  "Household members",
]);

export function LedgerScopeSwitch({
  page,
  households,
  scope,
  onChange,
  compact = false,
}: {
  page: string;
  households: ScopeHousehold[];
  scope: LedgerScope;
  onChange?: (next: LedgerScope) => void;
  /** A small dropdown for a title bar, instead of a labelled row of buttons. */
  compact?: boolean;
}) {
  if (!households.length || !onChange || !SCOPED_LEDGER_PAGES.has(page)) return null;
  if (compact) {
    return (
      <SelectField
        className="workspace-switch-compact"
        aria-label={uiText("Show money for")}
        value={scope}
        onChange={(event) => onChange(event.target.value as LedgerScope)}
      >
        <option value="me">{uiText("Me")}</option>
        {households.map(({ id, name }) => (
          <option key={id} value={id}>{name}</option>
        ))}
        <option value="all">{uiText("Everything")}</option>
      </SelectField>
    );
  }
  const options = [
    { value: "me" as LedgerScope, label: <bdi>{uiText("Me")}</bdi> },
    ...households.map(({ id, name }) => ({
      value: id as LedgerScope,
      label: <bdi>{name}</bdi>,
    })),
    { value: "all" as LedgerScope, label: <bdi>{uiText("Everything")}</bdi> },
  ];
  return (
    <div className="workspace-switch-bar">
      <span className="workspace-switch-label">{uiText("Workspace")}</span>
      <SegmentedControl
        className="household-scope"
        aria-label={uiText("Show money for")}
        options={options}
        value={scope}
        onChange={onChange}
      />
    </div>
  );
}
