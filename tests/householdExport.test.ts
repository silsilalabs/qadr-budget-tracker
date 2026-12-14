import assert from "node:assert/strict";
import test from "node:test";
import type { HouseholdExpense, HouseholdSettlement } from "../src/domain.ts";
import { householdToCsv } from "../src/householdExport.ts";

test("household export lists members, shared expenses and settle-ups", () => {
  const csv = householdToCsv({
    household: { id: "hh", name: "Home" } as never,
    members: [
      { id: "m1", household_id: "hh", user_id: "u1", role: "owner", status: "active" },
      { id: "m2", household_id: "hh", user_id: "u2", role: "editor", status: "pending" },
      { id: "m3", household_id: "other", user_id: "u3", role: "editor", status: "active" },
    ] as never,
    expenses: [
      { id: "e2", household_id: "hh", paid_by: "u1", date: "2026-12-03", payee: "=Groceries", amount: 12345, currency: "AED", note: "", status: "open" },
      { id: "e1", household_id: "hh", paid_by: "u1", date: "2026-12-01", payee: "Rent", amount: 500, currency: "KWD", note: "Dec", status: "open" },
      { id: "e3", household_id: "hh", paid_by: "u1", date: "2026-12-02", payee: "Voided", amount: 1, currency: "AED", note: "", status: "void" },
    ] as HouseholdExpense[],
    settlements: [
      { id: "s1", household_id: "hh", created_by: "u1", from_user: null, to_user: "u1", amount: 100, currency: "AED", date: "2026-12-04", note: "" },
    ] as HouseholdSettlement[],
    label: (id) => (id === "u1" ? "Sam" : "Someone"),
  });
  const rows = csv.trim().split("\r\n");
  assert.deepEqual(rows, [
    "Kind,Date,Description,Who,Amount,Currency,Note",
    "Member,,owner,Sam,,,",
    "Shared expense,2026-12-01,Rent,Sam,0.500,KWD,Dec",
    "Shared expense,2026-12-03,'=Groceries,Sam,123.45,AED,",
    "Settle-up,2026-12-04,Home paid Sam,Sam,1.00,AED,",
  ]);
});
