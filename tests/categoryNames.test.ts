import assert from "node:assert/strict";
import test from "node:test";
import { hasCategoryNameConflict, uniqueCategoryName } from "../src/categoryNames.ts";

const cats = [
  { id: "c1", name: "Food", user_id: "me" },
  { id: "c2", name: " food ", user_id: "me" },
  { id: "c3", name: "Rent", user_id: "me" },
  { id: "c4", name: "Travel", user_id: "other" },
  { id: "c5", name: "Utilities", household_owned: true, household_id: "h1" },
];

test("personal category names can't clash with the viewer's own", () => {
  assert.equal(hasCategoryNameConflict(cats, "FOOD", { viewerId: "me" }), true);
  assert.equal(hasCategoryNameConflict(cats, "Groceries", { viewerId: "me" }), false);
  assert.equal(hasCategoryNameConflict(cats, "rent", { viewerId: "me", categoryId: "c1" }), true, "a rename onto another name");
  assert.equal(hasCategoryNameConflict(cats, "FOOD", { viewerId: "me", categoryId: "c2" }), false,
    "an existing duplicate can still be saved under its own name");
  assert.equal(hasCategoryNameConflict(cats, "Travel", { viewerId: "me" }), false, "someone else's names don't count");
  assert.equal(hasCategoryNameConflict(cats, "Utilities", { viewerId: "me" }), false, "household categories are a separate scope");
  assert.equal(hasCategoryNameConflict(cats, "Café", { viewerId: "me" }), false);
  assert.equal(hasCategoryNameConflict([...cats, { id: "c6", name: "Café", user_id: "me" }], "CAFÉ", { viewerId: "me" }), true,
    "Unicode forms match");
});

test("uniqueCategoryName adds a number until the name is free", () => {
  const taken = new Set(["food", "food (2)"]);
  assert.equal(uniqueCategoryName(" Food ", taken), "Food (3)");
  assert.equal(uniqueCategoryName("Rent", taken), "Rent");
});

test("renaming another member's shared category checks that member's names", () => {
  const cats = [
    { id: "mine", name: "Rent", user_id: "me" },
    { id: "theirs", name: "Food", user_id: "them" },
    { id: "theirs2", name: "Fuel", user_id: "them" },
  ];
  assert.equal(hasCategoryNameConflict(cats, "Rent", { viewerId: "me", categoryId: "theirs" }), false);
  assert.equal(hasCategoryNameConflict(cats, "Fuel", { viewerId: "me", categoryId: "theirs" }), true);
});
