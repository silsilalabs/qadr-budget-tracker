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
  const choices = [
    { id: "me", label: uiText("Me") },
    ...households.map(({ id, name }) => ({ id, label: name })),
    { id: "all", label: uiText("Everything") },
  ];
  return (
    <div className="workspace-switch-bar">
      <span className="workspace-switch-label">{uiText("Workspace")}</span>
      <div className="segmented household-scope" role="group" aria-label={uiText("Show money for")}>
        {choices.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={scope === id}
            className={`segmented-btn ${scope === id ? "active" : ""}`}
            onClick={() => onChange(id)}
          >
            <bdi>{label}</bdi>
          </button>
        ))}
      </div>
    </div>
  );
}
