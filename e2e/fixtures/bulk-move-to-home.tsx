import { useState } from "react";
import { createRoot } from "react-dom/client";
import { BulkEdit } from "../../src/BulkEdit";
import { emptyLedger, type Account, type Category, type Transaction } from "../../src/domain";
import type { MoveRequest } from "../../src/moveToHomePlan";
import "../../src/style.css";

const userId = "me";
const home = { id: "h1", name: "Home" };
const account = (id: string, name: string, extra: Partial<Account> = {}): Account => ({
  id,
  name,
  type: "credit_card",
  opening_balance: 0,
  opening_date: "2026-01-01",
  color: "#54245f",
  user_id: userId,
  ...extra,
});
const accounts = [
  account("card", "Card"),
  account("joint", "Joint", { type: "current", household_owned: true, household_id: home.id }),
];
const category = (id: string, name: string, extra: Partial<Category> = {}): Category => ({
  id,
  name,
  description: "",
  color: "#54245f",
  ...extra,
});
const personal = [
  category("p-food", "Groceries", { user_id: userId }),
  category("p-fun", "Fun", { user_id: userId }),
];
const owned = [
  category("h-food", "Groceries", { household_owned: true, household_id: home.id }),
  category("h-bills", "Bills", { household_owned: true, household_id: home.id }),
];
const tx = (id: string, payee: string, extra: Partial<Transaction> = {}): Transaction => ({
  id,
  type: "expense",
  amount: 2500,
  account_id: "card",
  to_account_id: null,
  category_id: "p-food",
  date: "2026-12-01",
  payee,
  notes: "",
  splits: [],
  ...extra,
});
const items = [
  tx("a", "Corner shop"),
  tx("b", "Market", { amount: 4000 }),
  tx("c", "Cinema", { category_id: "p-fun" }),
  tx("d", "Salary", { type: "income", category_id: null }),
  tx("e", "Joint shop", { account_id: "joint", category_id: null }),
];
const ledger = { ...emptyLedger, accounts, categories: personal, transactions: items };

declare global {
  interface Window {
    moves: MoveRequest[];
  }
}
window.moves = [];

function Fixture() {
  const [open, setOpen] = useState(true);
  return open ? (
    <BulkEdit
      items={items}
      ledger={ledger}
      households={[home]}
      ownedByHome={{
        [home.id]: {
          enabled: true,
          can_write: true,
          can_assign_expenses: true,
          can_attribute_personal_expenses: true,
          categories: owned,
        },
      }}
      userId={userId}
      onClose={() => setOpen(false)}
      onApply={async () => {}}
      onMoveToHome={async (requests, progress) => {
        window.moves = requests;
        progress(items.filter((t) => requests.some((r) => r.transactionId === t.id)));
      }}
    />
  ) : (
    <p>Closed</p>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
