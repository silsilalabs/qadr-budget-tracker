import { useState } from "react";
import { createRoot } from "react-dom/client";
import { CategoriesPage } from "../../src/CategoriesPage";
import { BudgetsPage } from "../../src/BudgetsView";
import { emptyLedger, type Category, type Budget } from "../../src/domain";
import type { WorkspaceItemOperations } from "../../src/WorkspaceItemEditor";
import "../../src/style.css";

const userId = "owner";
const house = { id: "h1", name: "Home" };
const startCategories: Category[] = [
  {
    id: "a",
    user_id: userId,
    name: "Groceries",
    description: "",
    color: "#54245f",
  },
  {
    id: "b",
    user_id: userId,
    name: "Transport",
    description: "",
    color: "#54245f",
  },
  {
    id: "c",
    user_id: userId,
    name: "Used category",
    description: "",
    color: "#54245f",
  },
  {
    id: "h",
    household_id: house.id,
    household_owned: true,
    name: "Shared shop",
    description: "",
    color: "#54245f",
  },
];
const startBudgets: Budget[] = [
  {
    id: "plan",
    category_id: "a",
    amount: 40000,
    start_month: "2026-01",
    end_month: "2026-03",
  },
];
function Fixture() {
  const [categories, setCategories] = useState(startCategories);
  const [budgets, setBudgets] = useState(startBudgets);
  const [selected, setSelected] = useState(new Set<string>());
  const [opened, setOpened] = useState("");
  const personal = categories.filter((c) => !c.household_owned);
  const household = categories.filter((c) => c.household_owned);
  const ledger = {
    ...emptyLedger,
    categories: personal,
    budgets: budgets.filter((b) => !b.household_owned),
  };
  const operations: WorkspaceItemOperations = {
    userId,
    async categoryBatch(edits, move) {
      const usedMoves = move && edits.some((i) => i.id === "c");
      if (usedMoves && !move.takeLinked)
        throw new Error("Category is in use.");
      setCategories((rows) =>
        [
          ...rows,
          ...(usedMoves
            ? [{ ...rows.find((row) => row.id === "c")!, id: "c-copy" }]
            : []),
        ].map((row) => {
          const edit = edits.find((i) => i.id === row.id);
          return edit
            ? {
                ...row,
                ...edit,
                ...(move
                  ? {
                      household_id: move.destination,
                      household_owned: !!move.destination,
                    }
                  : {}),
              }
            : row;
        }),
      );
    },
    async moveBudget(id, destination, categoryId) {
      setBudgets((rows) =>
        rows.map((b) =>
          b.id === id
            ? {
                ...b,
                category_id: categoryId,
                household_id: destination,
                household_owned: !!destination,
              }
            : b,
        ),
      );
    },
    async previewCategoryMove(ids) {
      (window as unknown as { previewCalls: number }).previewCalls =
        ((window as unknown as { previewCalls?: number }).previewCalls ?? 0) + 1;
      const picked = categories.filter((c) => ids.includes(c.id));
      const used = ids.includes("c");
      const links = (id: string, name: string, moving: number, staying: number) => ({
        id,
        name,
        moving_transactions: moving,
        staying_transactions: staying,
        staying_splits: 0,
        budgets: 0,
        recurring: 0,
        rules: 0,
        alerts: 0,
        examples: 0,
        staying_household_expenses: 0,
        sharing: false,
        keeps_copy: staying > 0,
      });
      return {
        categories: picked.map((c) =>
          c.id === "c" ? links(c.id, c.name, 1, 1) : links(c.id, c.name, 0, 0),
        ),
        moving_transactions: used ? 1 : 0,
        staying_transactions: used ? 1 : 0,
        transactions: used
          ? [
              {
                id: "t1",
                date: "2026-02-03",
                payee: "Corner shop",
                amount: 4500,
                currency: "AED",
                account_name: `${house.name} card`,
                category_id: "c",
                category_name: "Used category",
                type: "expense",
              },
            ]
          : [],
      };
    },
    formatAmount: (amount, currency) => `${currency} ${amount / 100}`,
    async destinationCategories(home) {
      return home ? household : personal;
    },
  };
  return (
    <main>
      <h1>Categories and budgets</h1>
      {opened && (
        <p role="status">
          Transactions for {categories.find((c) => c.id === opened)?.name}
        </p>
      )}
      <CategoriesPage
        ledger={ledger}
        density="relaxed"
        busy={false}
        categoryCounts={new Map([["c", 1]])}
        onDeleteCategories={() => {}}
        onOpenModal={() => {}}
        onSelectCategory={setOpened}
        households={[house]}
        ownedByHome={{
          h1: { enabled: true, can_write: true, categories: household },
        }}
        onSaveOwnedCategory={async () => {}}
        selectedCategories={selected}
        setSelectedCategories={setSelected}
        toggleCategory={(id) =>
          setSelected((before) => {
            const copy = new Set(before);
            if (copy.has(id)) copy.delete(id);
            else copy.add(id);
            return copy;
          })
        }
        workspaceItemOperations={operations}
      />
      <BudgetsPage
        ledger={ledger}
        month="2026-02"
        onMonthChange={() => {}}
        concealed={(v) => `AED ${v / 100}`}
        busy={false}
        onEdit={() => {}}
        onAdd={() => {}}
        onDelete={() => {}}
        households={[house]}
        workspaceItemOperations={operations}
        ownedBackend={{
          loadOwnedBudgets: async () => ({
            can_write: true,
            enabled: true,
            currency: "AED",
            categories: household,
            budgets: budgets.filter((b) => b.household_owned),
          }),
        }}
      />
    </main>
  );
}

createRoot(document.querySelector("#root")!).render(<Fixture />);
