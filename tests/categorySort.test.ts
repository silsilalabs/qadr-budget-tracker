import assert from "node:assert/strict";
import test from "node:test";
import { nextCategorySort, sortCategories } from "../src/categorySort.ts";
import type { Category } from "../src/domain.ts";

const cat = (id: string, name: string, description = ""): Category =>
  ({ id, name, description, color: "#000", emoji: "" }) as Category;
const list = [cat("a", "rent", "Monthly"), cat("b", "Groceries"), cat("c", "Item 10", "Zebra"), cat("d", "Item 2", "apple")];
const counts = new Map([["a", 5], ["b", 40], ["c", 5]]);
const names = (l: Category[]) => l.map((c) => c.name);

test("names sort A to Z ignoring case, with numbers in order", () => {
  assert.deepEqual(names(sortCategories(list, { key: "name", dir: "asc" }, counts, "en")), ["Groceries", "Item 2", "Item 10", "rent"]);
  assert.deepEqual(names(sortCategories(list, { key: "name", dir: "desc" }, counts, "en")), ["rent", "Item 10", "Item 2", "Groceries"]);
});

test("empty descriptions go last in both directions", () => {
  assert.deepEqual(names(sortCategories(list, { key: "description", dir: "asc" }, counts, "en")), ["Item 2", "rent", "Item 10", "Groceries"]);
  assert.deepEqual(names(sortCategories(list, { key: "description", dir: "desc" }, counts, "en")), ["Item 10", "rent", "Item 2", "Groceries"]);
});

test("transaction counts sort with ties by name and missing counts as zero", () => {
  assert.deepEqual(names(sortCategories(list, { key: "count", dir: "desc" }, counts, "en")), ["Groceries", "Item 10", "rent", "Item 2"]);
});

test("your own order is kept and the list is not changed in place", () => {
  const before = names(list);
  assert.deepEqual(names(sortCategories(list, { key: "custom", dir: "asc" }, counts)), before);
  sortCategories(list, { key: "name", dir: "desc" }, counts);
  assert.deepEqual(names(list), before);
});

test("a heading click starts a new column and flips the same one", () => {
  assert.deepEqual(nextCategorySort({ key: "name", dir: "asc" }, "name"), { key: "name", dir: "desc" });
  assert.deepEqual(nextCategorySort({ key: "name", dir: "desc" }, "description"), { key: "description", dir: "asc" });
  assert.deepEqual(nextCategorySort({ key: "custom", dir: "asc" }, "count"), { key: "count", dir: "desc" });
});
