import { test } from "node:test";
import assert from "node:assert/strict";
import { CANONICAL, CANONICAL_LABEL } from "../src/ledger/categoriser.ts";
import {
  ALL_RECOMMENDED_CATEGORIES,
  buildRecommendedLedgerMap,
  defaultRecommendedSelection,
  findExistingRecommendedMatch,
  normalizeCategoryName,
  planRecommendedCategories,
  RECOMMENDED_CANONICAL_CATEGORIES,
  RECOMMENDED_CATEGORY_PALETTE,
  SALARY_INCOME_CATEGORY,
  type RecommendedCategoryId,
} from "../src/recommendedCategories.ts";
import type { Category } from "../src/domain.ts";

test("preset covers exactly CANONICAL in the same order with CANONICAL_LABEL", () => {
  assert.equal(RECOMMENDED_CANONICAL_CATEGORIES.length, CANONICAL.length);
  assert.deepEqual(
    RECOMMENDED_CANONICAL_CATEGORIES.map((c) => c.canonical),
    [...CANONICAL],
  );
  for (const spec of RECOMMENDED_CANONICAL_CATEGORIES) {
    assert.ok(spec.canonical);
    assert.equal(spec.name.en, CANONICAL_LABEL[spec.canonical]);
    assert.ok(spec.name.ar.trim().length > 0, `Arabic name required for ${spec.id}`);
    assert.ok(spec.description.en.trim().length > 0);
    assert.ok(spec.description.ar.trim().length > 0);
    assert.ok(spec.emoji.trim().length > 0);
    assert.ok(
      (RECOMMENDED_CATEGORY_PALETTE as readonly string[]).includes(spec.color),
      `Color ${spec.color} for ${spec.id} must be from existing palette`,
    );
    assert.equal(spec.defaultSelected, true);
  }
  assert.equal(SALARY_INCOME_CATEGORY.defaultSelected, false);
  assert.equal(ALL_RECOMMENDED_CATEGORIES.length, CANONICAL.length + 1);
});

test("de-duplication matches existing names case- and accent-insensitively in English and Arabic", () => {
  const existing: Category[] = [
    {
      id: "cat-1",
      name: "  food & DÍNING ",
      description: "",
      color: "#1d5b48",
    },
    {
      id: "cat-2",
      name: "البقالة والسوبرماركت",
      description: "",
      color: "#7b9845",
    },
    {
      id: "cat-3",
      name: "الـسَّـفَـر",
      description: "",
      color: "#768db1",
    },
  ];

  const foodSpec = RECOMMENDED_CANONICAL_CATEGORIES.find((c) => c.id === "Food_Dining")!;
  const grocSpec = RECOMMENDED_CANONICAL_CATEGORIES.find((c) => c.id === "Groceries")!;
  const travelSpec = RECOMMENDED_CANONICAL_CATEGORIES.find((c) => c.id === "Travel")!;
  const entSpec = RECOMMENDED_CANONICAL_CATEGORIES.find((c) => c.id === "Entertainment")!;

  assert.equal(findExistingRecommendedMatch(foodSpec, existing)?.id, "cat-1");
  assert.equal(findExistingRecommendedMatch(grocSpec, existing)?.id, "cat-2");
  assert.equal(findExistingRecommendedMatch(travelSpec, existing)?.id, "cat-3");
  assert.equal(findExistingRecommendedMatch(entSpec, existing), null);
  assert.equal(normalizeCategoryName("Café"), "cafe");

  const selected = defaultRecommendedSelection();
  const planEn = planRecommendedCategories(selected, existing, "en");
  assert.equal(planEn.reused.length, 3);
  assert.equal(planEn.toCreate.length, CANONICAL.length - 3);
  assert.equal(
    planEn.toCreate.find((x) => x.spec.id === "Entertainment")?.draft.name,
    "Entertainment",
  );

  const planAr = planRecommendedCategories(selected, existing, "ar");
  assert.equal(planAr.reused.length, 3);
  assert.equal(
    planAr.toCreate.find((x) => x.spec.id === "Entertainment")?.draft.name,
    "الترفيه",
  );
});

test("produced Ledger map links selected categories directly and handles unticked ones", () => {
  const selected = new Set<RecommendedCategoryId>([
    "Food_Dining",
    "Groceries",
    "Transport_Auto",
  ]);
  const existing: Category[] = [
    { id: "c-food", name: "Food & dining", description: "", color: "#e29338" },
    { id: "c-groc", name: "Groceries", description: "", color: "#7b9845" },
    { id: "c-trans", name: "Transport & car", description: "", color: "#397bbe" },
    { id: "c-cinema", name: "Cinema & fun", description: "Movies and hobbies", color: "#9446a8" },
  ];
  const resolvedById = new Map<RecommendedCategoryId, string>([
    ["Food_Dining", "c-food"],
    ["Groceries", "c-groc"],
    ["Transport_Auto", "c-trans"],
  ]);

  const map = buildRecommendedLedgerMap({
    selectedIds: selected,
    resolvedById,
    allCategories: existing,
  });

  // Directly mapped for selected canonicals
  assert.equal(map.Food_Dining, "c-food");
  assert.equal(map.Groceries, "c-groc");
  assert.equal(map.Transport_Auto, "c-trans");
  // Unticked Entertainment matches existing "Cinema & fun" via guessMap
  assert.equal(map.Entertainment, "c-cinema");
  // Unticked Travel with no matching category maps to null
  assert.equal(map.Travel, null);
});
