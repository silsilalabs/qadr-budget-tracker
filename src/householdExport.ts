import { formatCurrencyInput } from "./currency.ts";
import type {
  Household,
  HouseholdExpense,
  HouseholdMember,
  HouseholdSettlement,
} from "./domain.ts";
import { toCsvRow } from "./export.ts";

/** One CSV with a household's members, shared expenses and settle-ups, so
 * owners can keep a copy before deleting it. Amounts are in major units. */
export function householdToCsv(params: {
  household: Household;
  members: HouseholdMember[];
  expenses: HouseholdExpense[];
  settlements: HouseholdSettlement[];
  label: (userId: string | null) => string;
}): string {
  const { household, label } = params;
  const lines = [
    toCsvRow(["Kind", "Date", "Description", "Who", "Amount", "Currency", "Note"]),
  ];
  for (const m of params.members) {
    if (m.household_id !== household.id || m.status !== "active") continue;
    lines.push(toCsvRow(["Member", "", m.role, label(m.user_id), "", "", ""]));
  }
  const expenses = params.expenses
    .filter((e) => e.household_id === household.id && e.status === "open")
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  for (const e of expenses) {
    lines.push(
      toCsvRow([
        "Shared expense",
        e.date,
        e.payee,
        label(e.paid_by),
        { value: formatCurrencyInput(e.amount, e.currency), numeric: true },
        e.currency,
        e.note ?? "",
      ]),
    );
  }
  const settlements = params.settlements
    .filter((s) => s.household_id === household.id)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  for (const s of settlements) {
    lines.push(
      toCsvRow([
        "Settle-up",
        s.date,
        `${s.from_user ? label(s.from_user) : household.name} paid ${label(s.to_user)}`,
        label(s.created_by),
        { value: formatCurrencyInput(s.amount, s.currency), numeric: true },
        s.currency,
        s.note ?? "",
      ]),
    );
  }
  return lines.join("\r\n") + "\r\n";
}
