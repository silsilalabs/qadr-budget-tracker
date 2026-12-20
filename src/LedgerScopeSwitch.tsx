import { SegmentedControl } from "@silsilalabs/ui";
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
}: {
  page: string;
  households: ScopeHousehold[];
  scope: LedgerScope;
  onChange?: (next: LedgerScope) => void;
}) {
  if (!households.length || !onChange || !SCOPED_LEDGER_PAGES.has(page)) return null;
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
