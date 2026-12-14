import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { BudgetsPage } from "../../src/BudgetsView";
import { emptyLedger, type Budget } from "../../src/domain";
import type { QadrBackend } from "../../src/backendTypes";
import { scopeLedger, type LedgerScope } from "../../src/scope";
import { budgetLedger } from "../../src/offBudget";
import { ConfirmHost } from "../../src/ConfirmHost";

const mode = new URL(location.href).searchParams.get("mode");
const month = "2027-02";
const startingBudget: Budget = {
  id: "joint-budget", category_id: "joint", household_id: "home", household_owned: true,
  amount: 10000, start_month: "2027-01", end_month: null,
};
const householdCategory = {
  id: "joint", name: "Groceries", description: "", color: "#555555",
  household_id: "home", household_owned: true,
};
const ledger = {
  ...emptyLedger,
  categories: [
    { id: "private", name: "Groceries", description: "", color: "#333333" },
    { id: "shared", name: "Repairs", description: "", color: "#333333", household_id: "home" },
  ],
  accounts: [
    { id: "mine", currency: "AED", user_id: "person" },
    { id: "shared-account", currency: "AED", household_id: "home", user_id: "person" },
    { id: "joint-account", currency: "AED", household_id: "home", household_owned: true },
    { id: "off-budget-account", currency: "AED", household_id: "home", household_owned: true, off_budget: true },
    { id: "another-home-account", currency: "AED", household_id: "other", household_owned: true },
  ] as typeof emptyLedger.accounts,
  transactions: [
    { id: "tx-private", type: "expense", amount: 1500, account_id: "mine", category_id: "private", date: "2027-02-01" },
    { id: "tx-joint", type: "expense", amount: 2500, account_id: "joint-account", category_id: "joint", date: "2027-02-01",
      splits: [{ category_id: "joint", amount: 2000 }, { category_id: "private", amount: 500 }] },
    { id: "tx-shared-in", type: "expense", amount: 3000, account_id: "shared-account", category_id: "joint", date: "2027-02-02" },
    { id: "tx-off", type: "expense", amount: 4000, account_id: "off-budget-account", category_id: "joint", date: "2027-02-03" },
    { id: "tx-other-home", type: "expense", amount: 5000, account_id: "another-home-account", category_id: "joint", date: "2027-02-04" },
    { id: "tx-explicitly-shared-budget", type: "expense", amount: 100, account_id: "shared-account", category_id: "shared", date: "2027-02-05" },
  ] as typeof emptyLedger.transactions,
  budgets: [
    { id: "legacy-budget", category_id: "private", amount: 12000, start_month: "2027-01", end_month: null },
    { id: "shared-budget", category_id: "shared", household_id: "home", amount: 800, start_month: "2027-01", end_month: null },
  ],
};
const backend = {
  async loadOwnedBudgets(home: string) {
    if (home !== "home") return null;
    return {
      enabled: mode !== "off", can_write: mode === "editor", currency: "AED",
      categories: mode === "off" ? [] : [householdCategory], budgets: mode === "off" ? [] : [startingBudget],
    };
  },
  async saveOwnedBudget(home: string, currency: string, value: Omit<Budget, "id">, id?: string) {
    if (home !== "home" || currency !== "AED" || value.category_id !== "joint") throw new Error("Bad scope");
    if (!id && value.start_month === month && value.amount === 8000) {
      return { ...startingBudget, ...value, id: "new-joint-budget" };
    }
    if (id !== startingBudget.id || value.end_month !== "2027-01") throw new Error("Unexpected mutation");
    return { ...startingBudget, ...value, id };
  },
  async deleteOwnedBudget(home: string, id: string) {
    if (home !== "home" || id !== "new-joint-budget") throw new Error("Unexpected delete");
  },
  async orderOwnedBudgets(home: string) {
    if (home !== "home") throw new Error("Bad scope");
  },
} as Pick<QadrBackend, "loadOwnedBudgets" | "saveOwnedBudget" | "deleteOwnedBudget" | "orderOwnedBudgets">;
const households = [{ id: "home", name: "Home" }, { id: "other", name: "Other" }];

function Fixture() {
  const [scope, setScope] = useState<LedgerScope>("all");
  const [activeMonth, setMonth] = useState(month);
  // Stands in for the page header's "Add budget" button.
  const [createSignal, setCreateSignal] = useState(0);
  return <>
    <ConfirmHost />
    <nav aria-label="Budget fixture scopes">
      <button onClick={() => setScope("me")}>Me</button>
      <button onClick={() => setScope("home")}>Home</button>
      <button onClick={() => setScope("all")}>Everything</button>
      <button onClick={() => setCreateSignal((n) => n + 1)}>Header add</button>
    </nav>
    <BudgetsPage ledger={budgetLedger(scopeLedger(ledger, scope, "person"))}
      month={activeMonth} onMonthChange={setMonth} concealed={(v) => `AED ${v / 100}`}
      busy={false} onAdd={() => {}} onEdit={() => {}} onDelete={() => {}}
      ownedBackend={backend} households={households} scope={scope}
      ownedCreateSignal={createSignal}
    />
  </>;
}
createRoot(document.querySelector("#root")!).render(<Fixture />);
