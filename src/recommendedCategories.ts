import type { Category } from "./domain.ts";
import type { Locale } from "./i18n.ts";
import {
  CANONICAL,
  CANONICAL_LABEL,
  type CanonicalCategory,
} from "./ledger/categoriser.ts";
import { guessMap, saveMap, type CategoryMap } from "./ledger/mapping.ts";

/** Matches the existing category swatch palette in src/Appearance.tsx. */
export const RECOMMENDED_CATEGORY_PALETTE = [
  "#1d5b48",
  "#b08448",
  "#696198",
  "#619a92",
  "#b86e69",
  "#768db1",
  "#e29338",
  "#c75683",
  "#397bbe",
  "#7b9845",
  "#9446a8",
  "#535f70",
] as const;

export type RecommendedCategoryId = CanonicalCategory | "Salary_Income";

export interface RecommendedCategorySpec {
  id: RecommendedCategoryId;
  canonical: CanonicalCategory | null;
  name: Record<Locale, string>;
  description: Record<Locale, string>;
  emoji: string;
  color: string;
  defaultSelected: boolean;
}

const CANONICAL_META: Record<
  CanonicalCategory,
  {
    arName: string;
    enDesc: string;
    arDesc: string;
    emoji: string;
    color: string;
  }
> = {
  Food_Dining: {
    arName: "الطعام والمطاعم",
    enDesc: "Restaurants, cafés, coffee and food delivery",
    arDesc: "المطاعم والمقاهي والقهوة وتوصيل الطعام",
    emoji: "🍽️",
    color: "#e29338",
  },
  Groceries: {
    arName: "البقالة والسوبرماركت",
    enDesc: "Supermarkets, groceries and household essentials",
    arDesc: "السوبرماركت ومستلزمات المنزل اليومية",
    emoji: "🛒",
    color: "#7b9845",
  },
  Transport_Auto: {
    arName: "المواصلات والسيارة",
    enDesc: "Fuel, taxis, parking, Salik and car maintenance",
    arDesc: "الوقود وسيارات الأجرة والمواقف وسالك وصيانة السيارة",
    emoji: "🚗",
    color: "#397bbe",
  },
  Shopping_Retail: {
    arName: "التسوق",
    enDesc: "Clothes, electronics, homeware and online retail",
    arDesc: "الملابس والإلكترونيات والمشتريات عبر الإنترنت",
    emoji: "🛍️",
    color: "#c75683",
  },
  Utilities_Telecom: {
    arName: "الفواتير والاتصالات",
    enDesc: "Electricity, water, internet, mobile and utility bills",
    arDesc: "الكهرباء والماء والإنترنت والهاتف والفواتير",
    emoji: "💡",
    color: "#696198",
  },
  Health_Wellness: {
    arName: "الصحة والعافية",
    enDesc: "Pharmacies, clinics, gym and personal care",
    arDesc: "الصيدليات والعيادات والنادي الرياضي والعناية الشخصية",
    emoji: "🩺",
    color: "#619a92",
  },
  Travel: {
    arName: "السفر",
    enDesc: "Flights, hotels, trips and holidays",
    arDesc: "تذاكر الطيران والفنادق والرحلات والعطلات",
    emoji: "✈️",
    color: "#768db1",
  },
  Entertainment: {
    arName: "الترفيه",
    enDesc: "Cinema, outings, games and hobbies",
    arDesc: "السينما والنزهات والألعاب والهوايات",
    emoji: "🎬",
    color: "#9446a8",
  },
  Government_Fees: {
    arName: "الرسوم الحكومية",
    enDesc: "Visas, official fees, fines and admin charges",
    arDesc: "التأشيرات والرسوم الرسمية والمخالفات والمعاملات",
    emoji: "🏛️",
    color: "#535f70",
  },
  Housing_Education: {
    arName: "السكن والتعليم",
    enDesc: "Rent, home upkeep, school fees and tuition",
    arDesc: "الإيجار وصيانة المنزل والرسوم الدراسية والتعليم",
    emoji: "🏠",
    color: "#b08448",
  },
  Digital_Subscriptions: {
    arName: "الاشتراكات الرقمية",
    enDesc: "Streaming, cloud storage, apps and software",
    arDesc: "خدمات البث والتخزين السحابي والتطبيقات والبرامج",
    emoji: "📱",
    color: "#b86e69",
  },
  Others: {
    arName: "أخرى",
    enDesc: "General and miscellaneous expenses",
    arDesc: "مصروفات عامة ومتنوعة",
    emoji: "📦",
    color: "#1d5b48",
  },
};

/**
 * The 12 recommended categories, derived directly from CANONICAL and
 * CANONICAL_LABEL in src/ledger/categoriser.ts.
 */
export const RECOMMENDED_CANONICAL_CATEGORIES: readonly RecommendedCategorySpec[] =
  CANONICAL.map((canonical) => {
    const meta = CANONICAL_META[canonical];
    return {
      id: canonical,
      canonical,
      name: {
        en: CANONICAL_LABEL[canonical],
        ar: meta.arName,
      },
      description: {
        en: meta.enDesc,
        ar: meta.arDesc,
      },
      emoji: meta.emoji,
      color: meta.color,
      defaultSelected: true,
    };
  });

/** Optional, unticked extra so income does not land in Uncategorised. */
export const SALARY_INCOME_CATEGORY: RecommendedCategorySpec = {
  id: "Salary_Income",
  canonical: null,
  name: {
    en: "Salary & income",
    ar: "الراتب والدخل",
  },
  description: {
    en: "Salary, bonuses and regular income",
    ar: "الراتب والمكافآت والدخل المنتظم",
  },
  emoji: "💰",
  color: "#1d5b48",
  defaultSelected: false,
};

export const ALL_RECOMMENDED_CATEGORIES: readonly RecommendedCategorySpec[] = [
  ...RECOMMENDED_CANONICAL_CATEGORIES,
  SALARY_INCOME_CATEGORY,
];

export function defaultRecommendedSelection(): Set<RecommendedCategoryId> {
  return new Set(
    ALL_RECOMMENDED_CATEGORIES.filter((c) => c.defaultSelected).map((c) => c.id),
  );
}

/** Case- and accent-insensitive normalization for English and Arabic category names. */
export function normalizeCategoryName(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function findExistingRecommendedMatch(
  spec: RecommendedCategorySpec,
  existing: readonly Category[],
): Category | null {
  const enNorm = normalizeCategoryName(spec.name.en);
  const arNorm = normalizeCategoryName(spec.name.ar);
  for (const cat of existing) {
    const norm = normalizeCategoryName(cat.name);
    if (norm === enNorm || norm === arNorm) {
      return cat;
    }
  }
  return null;
}

export interface PlannedRecommendedCategories {
  toCreate: Array<{
    spec: RecommendedCategorySpec;
    draft: Omit<Category, "id">;
  }>;
  reused: Array<{
    spec: RecommendedCategorySpec;
    existing: Category;
  }>;
}

export function planRecommendedCategories(
  selectedIds: ReadonlySet<RecommendedCategoryId>,
  existing: readonly Category[],
  locale: Locale,
): PlannedRecommendedCategories {
  const toCreate: PlannedRecommendedCategories["toCreate"] = [];
  const reused: PlannedRecommendedCategories["reused"] = [];

  for (const spec of ALL_RECOMMENDED_CATEGORIES) {
    if (!selectedIds.has(spec.id)) continue;
    const match = findExistingRecommendedMatch(spec, existing);
    if (match) {
      reused.push({ spec, existing: match });
    } else {
      toCreate.push({
        spec,
        draft: {
          name: spec.name[locale],
          description: spec.description[locale],
          emoji: spec.emoji,
          color: spec.color,
        },
      });
    }
  }

  return { toCreate, reused };
}

/**
 * Builds the Ledger model CategoryMap from created/reused categories.
 * Selected canonical categories map directly to their created or reused id.
 * Unticked canonical categories fall back to `guessMap` if a good match exists,
 * otherwise `null`.
 */
export function buildRecommendedLedgerMap(params: {
  selectedIds: ReadonlySet<RecommendedCategoryId>;
  resolvedById: ReadonlyMap<RecommendedCategoryId, string>;
  allCategories: readonly Category[];
}): CategoryMap {
  const guessed = guessMap([...params.allCategories]);
  const map: CategoryMap = {};
  for (const canon of CANONICAL) {
    const directId = params.resolvedById.get(canon);
    if (params.selectedIds.has(canon) && directId) {
      map[canon] = directId;
    } else {
      map[canon] = guessed[canon] ?? null;
    }
  }
  return map;
}

/**
 * Resolves the final CategoryMap after creating the planned categories and
 * persists it via `saveMap(owner, map)`.
 */
export function finalizeRecommendedCategoriesMap(params: {
  owner: string;
  selectedIds: ReadonlySet<RecommendedCategoryId>;
  plan: PlannedRecommendedCategories;
  created: readonly Category[];
  existing: readonly Category[];
}): CategoryMap {
  const resolvedById = new Map<RecommendedCategoryId, string>();
  for (const item of params.plan.reused) {
    resolvedById.set(item.spec.id, item.existing.id);
  }
  params.plan.toCreate.forEach((item, index) => {
    const createdCat = params.created[index];
    if (createdCat) {
      resolvedById.set(item.spec.id, createdCat.id);
    } else {
      // Fallback name match in case backend returned rows in a different order.
      const fallback = findExistingRecommendedMatch(item.spec, params.created);
      if (fallback) resolvedById.set(item.spec.id, fallback.id);
    }
  });

  const byId = new Map<string, Category>();
  for (const cat of params.existing) byId.set(cat.id, cat);
  for (const cat of params.created) byId.set(cat.id, cat);
  const allCategories = [...byId.values()];

  const map = buildRecommendedLedgerMap({
    selectedIds: params.selectedIds,
    resolvedById,
    allCategories,
  });

  saveMap(params.owner, map);
  return map;
}
