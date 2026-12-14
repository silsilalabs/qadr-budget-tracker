import React from "react";
import { createRoot } from "react-dom/client";
import { OwnedHouseholdCategories } from "../../src/OwnedHouseholdCategories";
import type { Category } from "../../src/domain";
const mode = new URL(location.href).searchParams.get("mode");
const category = (name: string, id = "test-owned"): Category => ({
  id, name, color: "#345678", description: "", household_owned: true, household_id: "home",
});
const backend = {
  async loadOwnedCategories(householdId: string) {
    if (householdId !== "home") throw Error("wrong household");
    return { enabled: mode !== "off", can_write: mode === "editor",
      categories: mode === "viewer" ? [category("Household groceries")] : [] };
  },
  async saveOwnedCategory(householdId: string, name: string, id?: string) {
    if (householdId !== "home" || (id !== undefined && id !== "test-owned")) throw Error("unexpected fixture identity");
    return category(name, id);
  },
};
createRoot(document.querySelector("#root")!).render(<>
  <section aria-label="Shared categories"><label><input type="checkbox" />Groceries</label></section>
  <OwnedHouseholdCategories backend={backend} householdId="home" />
</>);
