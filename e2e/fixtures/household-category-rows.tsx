import { createRoot } from "react-dom/client";
import { TransactionList } from "../../src/TransactionList";
import { mergeDisplayCategories } from "../../src/householdWorkspaces";
import { compareTxNewestFirst } from "../../src/ordering";
import { emptyLedger, type Account, type Category, type Transaction } from "../../src/domain";
import "../../src/style.css";

const card: Account = {
  id: "card",
  name: "Card",
  type: "credit_card",
  opening_balance: 0,
  opening_date: "2026-12-01",
  color: "#54245f",
  user_id: "me",
};
const category = (id: string, name: string, extra: Partial<Category> = {}): Category => ({
  id,
  name,
  description: "",
  color: "#54245f",
  ...extra,
});
const personal = [category("p-gifts", "Gifts", { user_id: "me" })];
const owned = {
  h1: {
    enabled: true,
    can_write: true,
    can_attribute_personal_expenses: true,
    categories: [category("h-food", "Food", { household_owned: true, household_id: "h1" })],
  },
};
const tx = (id: string, payee: string, amount: number, extra: Partial<Transaction> = {}): Transaction => ({
  id,
  type: "expense",
  amount,
  account_id: "card",
  to_account_id: null,
  category_id: null,
  date: "2026-12-22",
  payee,
  notes: "",
  splits: [],
  ...extra,
});
// Created in this order on one day, so "d" is the newest.
const transactions = [
  tx("a", "Cafe", 200, { category_id: "p-gifts" }),
  tx("b", "Noon", 11140, { category_id: "h-food", share_household_id: "h1", share_amount: 11140 }),
  tx("c", "Gift shop", 169349, { category_id: "p-gifts" }),
  tx("d", "Noon", 4400, { date: "2026-12-23", category_id: "h-food", share_household_id: "h1" }),
];
const ledger = { ...emptyLedger, accounts: [card], categories: personal, transactions };

createRoot(document.getElementById("root")!).render(
  <section className="panel">
    <div className="panel-bleed">
      <TransactionList
        items={[...transactions].sort(compareTxNewestFirst)}
        ledger={ledger}
        displayCategories={mergeDisplayCategories(personal, owned)}
        concealed={(v, currency = "AED") => `${currency} ${(v / 100).toFixed(2)}`}
        onEdit={() => {}}
      />
    </div>
  </section>,
);
