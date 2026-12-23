import { t, type Locale, type TranslationKey } from "../i18n.ts";
import type { ShortTourId } from "../onboarding/tourTypes.ts";

export type HelpSectionId =
  | "getting-started"
  | "adding-transactions"
  | "keeping-tidy"
  | "planning"
  | "multi-currency"
  | "privacy-security"
  | "faq";

export type HelpPlatform = "web" | "apk";

export interface HelpArticle {
  id: string;
  section: HelpSectionId;
  titleKey: TranslationKey;
  summaryKey: TranslationKey;
  bodyKeys: readonly TranslationKey[];
  tags: readonly string[];
  related: readonly string[];
  tourId?: ShortTourId;
  platforms?: readonly HelpPlatform[];
  /** Shows the 12 recommended categories list and action button inside this article. */
  showRecommendedCategories?: boolean;
}

export const HELP_SECTIONS: readonly {
  id: HelpSectionId;
  titleKey: TranslationKey;
}[] = [
  { id: "getting-started", titleKey: "help.section.getting-started" },
  { id: "adding-transactions", titleKey: "help.section.adding-transactions" },
  { id: "keeping-tidy", titleKey: "help.section.keeping-tidy" },
  { id: "planning", titleKey: "help.section.planning" },
  { id: "multi-currency", titleKey: "help.section.multi-currency" },
  { id: "privacy-security", titleKey: "help.section.privacy-security" },
  { id: "faq", titleKey: "help.section.faq" },
];

export const HELP_ARTICLES: readonly HelpArticle[] = [
  // Getting started
  {
    id: "accounts",
    section: "getting-started",
    titleKey: "help.art.accounts.title",
    summaryKey: "help.art.accounts.summary",
    bodyKeys: ["help.art.accounts.b1", "help.art.accounts.b2"],
    tags: ["account", "bank", "credit card", "opening balance", "cash", "حساب", "رصيد", "بطاقة"],
    related: ["transfers", "debt-tools", "reporting-currency"],
    tourId: "tour-accounts",
    platforms: ["web", "apk"],
  },
  {
    id: "categories",
    section: "getting-started",
    titleKey: "help.art.categories.title",
    summaryKey: "help.art.categories.summary",
    bodyKeys: ["help.art.categories.b1", "help.art.categories.b2"],
    tags: ["category", "uncategorised", "emoji", "color", "فئة", "فئات", "تصنيف"],
    related: ["recommended-categories", "deleting-categories", "rules"],
    tourId: "tour-categories",
    platforms: ["web", "apk"],
  },
  {
    id: "recommended-categories",
    section: "getting-started",
    titleKey: "help.art.recommended-categories.title",
    summaryKey: "help.art.recommended-categories.summary",
    bodyKeys: [
      "help.art.recommended-categories.b1",
      "help.art.recommended-categories.b2",
    ],
    tags: [
      "recommended",
      "ledger",
      "model",
      "sms",
      "salary",
      "groceries",
      "موصى",
      "فئات",
      "نموذج",
    ],
    related: ["categories", "model-learning", "inbox-triage"],
    tourId: "tour-categories",
    platforms: ["web", "apk"],
    showRecommendedCategories: true,
  },
  {
    id: "budgets",
    section: "getting-started",
    titleKey: "help.art.budgets.title",
    summaryKey: "help.art.budgets.summary",
    bodyKeys: ["help.art.budgets.b1", "help.art.budgets.b2"],
    tags: ["budget", "limit", "monthly", "spending", "ميزانية", "حد", "شهري"],
    related: ["budgets-vs-actual", "reporting-currency", "faq-budget-totals"],
    tourId: "tour-budgets",
    platforms: ["web", "apk"],
  },
  {
    id: "reporting-currency",
    section: "getting-started",
    titleKey: "help.art.reporting-currency.title",
    summaryKey: "help.art.reporting-currency.summary",
    bodyKeys: [
      "help.art.reporting-currency.b1",
      "help.art.reporting-currency.b2",
    ],
    tags: ["currency", "aed", "usd", "fx", "reporting", "عملة", "درهم", "تقارير"],
    related: ["estimated-vs-confirmed", "confirming-charged-amount", "faq-change-currency"],
    tourId: "basics",
    platforms: ["web", "apk"],
  },

  // Adding transactions
  {
    id: "quick-add",
    section: "adding-transactions",
    titleKey: "help.art.quick-add.title",
    summaryKey: "help.art.quick-add.summary",
    bodyKeys: ["help.art.quick-add.b1", "help.art.quick-add.b2"],
    tags: ["quick add", "shortcut", "expense", "income", "إضافة سريعة", "معاملة"],
    related: ["transfers", "splits-tags", "accounts"],
    tourId: "tour-quick-add",
    platforms: ["web", "apk"],
  },
  {
    id: "csv-pdf-import",
    section: "adding-transactions",
    titleKey: "help.art.csv-pdf-import.title",
    summaryKey: "help.art.csv-pdf-import.summary",
    bodyKeys: ["help.art.csv-pdf-import.b1", "help.art.csv-pdf-import.b2"],
    tags: ["csv", "pdf", "import", "preset", "statement", "bank", "استيراد", "كشف", "قالب"],
    related: ["sms-import", "rules", "faq-duplicate-import"],
    tourId: "tour-imports",
    platforms: ["web", "apk"],
  },
  {
    id: "sms-import",
    section: "adding-transactions",
    titleKey: "help.art.sms-import.title",
    summaryKey: "help.art.sms-import.summary",
    bodyKeys: ["help.art.sms-import.b1", "help.art.sms-import.b2"],
    tags: ["sms", "paste", "bank", "import", "رسائل", "بنك", "لصق"],
    related: ["android-sms-capture", "recommended-categories", "model-learning"],
    tourId: "tour-imports",
    platforms: ["web"],
  },
  {
    id: "android-sms-capture",
    section: "adding-transactions",
    titleKey: "help.art.android-sms-capture.title",
    summaryKey: "help.art.android-sms-capture.summary",
    bodyKeys: [
      "help.art.android-sms-capture.b1",
      "help.art.android-sms-capture.b2",
    ],
    tags: ["android", "apk", "sms", "auto-capture", "teach", "backfill", "أندرويد", "التقاط", "تعليم"],
    related: ["sms-privacy", "inbox-triage", "faq-unparsed-sms"],
    tourId: "tour-sms",
    platforms: ["apk"],
  },
  {
    id: "transfers",
    section: "adding-transactions",
    titleKey: "help.art.transfers.title",
    summaryKey: "help.art.transfers.summary",
    bodyKeys: ["help.art.transfers.b1", "help.art.transfers.b2"],
    tags: ["transfer", "card payment", "cross-currency", "تحويل", "سداد"],
    related: ["accounts", "faq-negative-credit", "quick-add"],
    tourId: "tour-transactions",
    platforms: ["web", "apk"],
  },
  {
    id: "splits-tags",
    section: "adding-transactions",
    titleKey: "help.art.splits-tags.title",
    summaryKey: "help.art.splits-tags.summary",
    bodyKeys: ["help.art.splits-tags.b1", "help.art.splits-tags.b2"],
    tags: ["split", "tag", "receipt", "تقسيم", "وسم", "وسوم"],
    related: ["quick-add", "rules", "bulk-edit-delete"],
    tourId: "tour-transactions",
    platforms: ["web", "apk"],
  },

  // Keeping things tidy
  {
    id: "inbox-triage",
    section: "keeping-tidy",
    titleKey: "help.art.inbox-triage.title",
    summaryKey: "help.art.inbox-triage.summary",
    bodyKeys: ["help.art.inbox-triage.b1", "help.art.inbox-triage.b2"],
    tags: ["inbox", "triage", "staged", "uncategorised", "unparsed", "وارد", "فرز", "معلقة"],
    related: ["android-sms-capture", "rules", "faq-inbox"],
    tourId: "tour-inbox",
    platforms: ["web", "apk"],
  },
  {
    id: "rules",
    section: "keeping-tidy",
    titleKey: "help.art.rules.title",
    summaryKey: "help.art.rules.summary",
    bodyKeys: ["help.art.rules.b1", "help.art.rules.b2"],
    tags: ["rules", "auto", "categorise", "regex", "payee", "قواعد", "تلقائي"],
    related: ["categories", "inbox-triage", "csv-pdf-import"],
    tourId: "tour-rules",
    platforms: ["web", "apk"],
  },
  {
    id: "bulk-edit-delete",
    section: "keeping-tidy",
    titleKey: "help.art.bulk-edit-delete.title",
    summaryKey: "help.art.bulk-edit-delete.summary",
    bodyKeys: ["help.art.bulk-edit-delete.b1", "help.art.bulk-edit-delete.b2"],
    tags: ["bulk", "edit", "delete", "select", "تعديل جماعي", "حذف"],
    related: ["save-queue", "faq-undo-bulk", "backup-export"],
    tourId: "tour-transactions",
    platforms: ["web"],
  },
  {
    id: "deleting-categories",
    section: "keeping-tidy",
    titleKey: "help.art.deleting-categories.title",
    summaryKey: "help.art.deleting-categories.summary",
    bodyKeys: [
      "help.art.deleting-categories.b1",
      "help.art.deleting-categories.b2",
    ],
    tags: ["delete", "category", "reassign", "uncategorised", "حذف", "فئة"],
    related: ["categories", "budgets"],
    tourId: "tour-categories",
    platforms: ["web", "apk"],
  },
  {
    id: "save-queue",
    section: "keeping-tidy",
    titleKey: "help.art.save-queue.title",
    summaryKey: "help.art.save-queue.summary",
    bodyKeys: ["help.art.save-queue.b1", "help.art.save-queue.b2"],
    tags: ["queue", "background", "save", "progress", "قائمة الحفظ", "خلفية"],
    related: ["bulk-edit-delete", "csv-pdf-import", "faq-offline"],
    platforms: ["web", "apk"],
  },

  // Planning
  {
    id: "budgets-vs-actual",
    section: "planning",
    titleKey: "help.art.budgets-vs-actual.title",
    summaryKey: "help.art.budgets-vs-actual.summary",
    bodyKeys: [
      "help.art.budgets-vs-actual.b1",
      "help.art.budgets-vs-actual.b2",
      "help.art.budgets-vs-actual.b3",
    ],
    tags: ["budgets", "actual", "pace", "reports", "rollover", "carry over", "ميزانية", "فعلي", "تقارير", "ترحيل"],
    related: ["budgets", "estimated-vs-confirmed", "faq-budget-totals"],
    tourId: "tour-budgets",
    platforms: ["web", "apk"],
  },
  {
    id: "recurring",
    section: "planning",
    titleKey: "help.art.recurring.title",
    summaryKey: "help.art.recurring.summary",
    bodyKeys: ["help.art.recurring.b1", "help.art.recurring.b2"],
    tags: ["recurring", "bills", "subscriptions", "salary", "suggestions", "متكررة", "فواتير", "اشتراكات"],
    related: ["budgets-vs-actual", "goals"],
    tourId: "tour-recurring",
    platforms: ["web", "apk"],
  },
  {
    id: "goals",
    section: "planning",
    titleKey: "help.art.goals.title",
    summaryKey: "help.art.goals.summary",
    bodyKeys: ["help.art.goals.b1", "help.art.goals.b2"],
    tags: ["goals", "savings", "sinking fund", "contributions", "أهداف", "توفير", "ادخار"],
    related: ["net-worth", "accounts"],
    tourId: "tour-goals",
    platforms: ["web", "apk"],
  },
  {
    id: "net-worth",
    section: "planning",
    titleKey: "help.art.net-worth.title",
    summaryKey: "help.art.net-worth.summary",
    bodyKeys: ["help.art.net-worth.b1", "help.art.net-worth.b2"],
    tags: ["net worth", "assets", "liabilities", "gold", "property", "صافي الثروة", "أصول", "التزامات"],
    related: ["accounts", "goals"],
    tourId: "tour-net-worth",
    platforms: ["web", "apk"],
  },
  {
    id: "debt-tools",
    section: "planning",
    titleKey: "help.art.debt-tools.title",
    summaryKey: "help.art.debt-tools.summary",
    bodyKeys: ["help.art.debt-tools.b1", "help.art.debt-tools.b2"],
    tags: ["debt", "credit card", "apr", "payoff", "avalanche", "snowball", "ديون", "بطاقة ائتمان"],
    related: ["accounts", "faq-negative-credit"],
    tourId: "tour-accounts",
    platforms: ["web", "apk"],
  },

  // Multi-currency
  {
    id: "estimated-vs-confirmed",
    section: "multi-currency",
    titleKey: "help.art.estimated-vs-confirmed.title",
    summaryKey: "help.art.estimated-vs-confirmed.summary",
    bodyKeys: [
      "help.art.estimated-vs-confirmed.b1",
      "help.art.estimated-vs-confirmed.b2",
    ],
    tags: ["foreign", "currency", "fx", "estimated", "confirmed", "عملة أجنبية", "تقديري", "صرف"],
    related: ["confirming-charged-amount", "reporting-currency", "budgets-vs-actual"],
    platforms: ["web", "apk"],
  },
  {
    id: "confirming-charged-amount",
    section: "multi-currency",
    titleKey: "help.art.confirming-charged-amount.title",
    summaryKey: "help.art.confirming-charged-amount.summary",
    bodyKeys: [
      "help.art.confirming-charged-amount.b1",
      "help.art.confirming-charged-amount.b2",
    ],
    tags: ["confirm", "fx", "charged", "threshold", "تأكيد", "مخصوم", "سعر الصرف"],
    related: ["estimated-vs-confirmed", "reporting-currency"],
    platforms: ["web", "apk"],
  },

  // Privacy & security
  {
    id: "data-storage",
    section: "privacy-security",
    titleKey: "help.art.data-storage.title",
    summaryKey: "help.art.data-storage.summary",
    bodyKeys: ["help.art.data-storage.b1", "help.art.data-storage.b2"],
    tags: ["privacy", "storage", "supabase", "local", "sync", "خصوصية", "تخزين", "مزامنة"],
    related: ["sms-privacy", "backup-export", "faq-demo-mode"],
    tourId: "tour-privacy",
    platforms: ["web", "apk"],
  },
  {
    id: "sms-privacy",
    section: "privacy-security",
    titleKey: "help.art.sms-privacy.title",
    summaryKey: "help.art.sms-privacy.summary",
    bodyKeys: ["help.art.sms-privacy.b1", "help.art.sms-privacy.b2"],
    tags: ["sms", "privacy", "on-device", "encrypted", "aes", "خصوصية", "رسائل", "تشفير"],
    related: ["android-sms-capture", "data-storage", "model-learning"],
    tourId: "tour-privacy",
    platforms: ["apk"],
  },
  {
    id: "model-learning",
    section: "privacy-security",
    titleKey: "help.art.model-learning.title",
    summaryKey: "help.art.model-learning.summary",
    bodyKeys: ["help.art.model-learning.b1", "help.art.model-learning.b2"],
    tags: ["learning", "consent", "model", "ai", "categoriser", "تعلّم", "موافقة", "نموذج"],
    related: ["recommended-categories", "sms-import", "sms-privacy"],
    tourId: "tour-privacy",
    platforms: ["web", "apk"],
  },
  {
    id: "app-lock",
    section: "privacy-security",
    titleKey: "help.art.app-lock.title",
    summaryKey: "help.art.app-lock.summary",
    bodyKeys: ["help.art.app-lock.b1", "help.art.app-lock.b2"],
    tags: ["lock", "pin", "security", "idle", "قفل", "رمز", "أمان"],
    related: ["data-storage", "backup-export"],
    tourId: "tour-privacy",
    platforms: ["web", "apk"],
  },
  {
    id: "backup-export",
    section: "privacy-security",
    titleKey: "help.art.backup-export.title",
    summaryKey: "help.art.backup-export.summary",
    bodyKeys: ["help.art.backup-export.b1", "help.art.backup-export.b2"],
    tags: ["backup", "export", "json", "csv", "delete account", "نسخ احتياطي", "تصدير", "حذف الحساب"],
    related: ["data-storage", "faq-undo-bulk"],
    tourId: "tour-privacy",
    platforms: ["web", "apk"],
  },

  // FAQ (12 short Q&As)
  {
    id: "faq-inbox",
    section: "faq",
    titleKey: "help.faq.inbox.title",
    summaryKey: "help.faq.inbox.summary",
    bodyKeys: ["help.faq.inbox.b1"],
    tags: ["faq", "inbox", "staged", "alert", "وارد", "تنبيه"],
    related: ["inbox-triage", "android-sms-capture"],
    tourId: "tour-inbox",
    platforms: ["web", "apk"],
  },
  {
    id: "faq-budget-totals",
    section: "faq",
    titleKey: "help.faq.budgetTotals.title",
    summaryKey: "help.faq.budgetTotals.summary",
    bodyKeys: ["help.faq.budgetTotals.b1"],
    tags: ["faq", "budget", "totals", "mismatch", "ميزانية", "إجمالي"],
    related: ["budgets", "budgets-vs-actual", "estimated-vs-confirmed"],
    tourId: "tour-budgets",
    platforms: ["web", "apk"],
  },
  {
    id: "faq-undo-bulk",
    section: "faq",
    titleKey: "help.faq.undoBulk.title",
    summaryKey: "help.faq.undoBulk.summary",
    bodyKeys: ["help.faq.undoBulk.b1"],
    tags: ["faq", "undo", "bulk", "edit", "تراجع", "تعديل جماعي"],
    related: ["bulk-edit-delete", "backup-export"],
    platforms: ["web"],
  },
  {
    id: "faq-change-currency",
    section: "faq",
    titleKey: "help.faq.changeCurrency.title",
    summaryKey: "help.faq.changeCurrency.summary",
    bodyKeys: ["help.faq.changeCurrency.b1"],
    tags: ["faq", "currency", "reporting", "settings", "عملة", "تغيير"],
    related: ["reporting-currency", "estimated-vs-confirmed"],
    tourId: "basics",
    platforms: ["web", "apk"],
  },
  {
    id: "faq-skip-setup",
    section: "faq",
    titleKey: "help.faq.skipSetup.title",
    summaryKey: "help.faq.skipSetup.summary",
    bodyKeys: ["help.faq.skipSetup.b1"],
    tags: ["faq", "skip", "setup", "onboarding", "walkthrough", "تخطي", "إعداد", "جولة"],
    related: ["faq-restart-tour", "accounts"],
    platforms: ["web", "apk"],
  },
  {
    id: "faq-demo-mode",
    section: "faq",
    titleKey: "help.faq.demoMode.title",
    summaryKey: "help.faq.demoMode.summary",
    bodyKeys: ["help.faq.demoMode.b1"],
    tags: ["faq", "demo", "sample", "save", "تجريبي", "حفظ"],
    related: ["data-storage"],
    platforms: ["web", "apk"],
  },
  {
    id: "faq-negative-credit",
    section: "faq",
    titleKey: "help.faq.negativeCredit.title",
    summaryKey: "help.faq.negativeCredit.summary",
    bodyKeys: ["help.faq.negativeCredit.b1"],
    tags: ["faq", "credit card", "negative", "balance", "بطاقة ائتمان", "سالب"],
    related: ["accounts", "debt-tools", "transfers"],
    platforms: ["web", "apk"],
  },
  {
    id: "faq-offline",
    section: "faq",
    titleKey: "help.faq.offline.title",
    summaryKey: "help.faq.offline.summary",
    bodyKeys: ["help.faq.offline.b1"],
    tags: ["faq", "offline", "connection", "sync", "بدون إنترنت", "اتصال"],
    related: ["save-queue", "data-storage"],
    platforms: ["web", "apk"],
  },
  {
    id: "faq-unparsed-sms",
    section: "faq",
    titleKey: "help.faq.unparsedSms.title",
    summaryKey: "help.faq.unparsedSms.summary",
    bodyKeys: ["help.faq.unparsedSms.b1"],
    tags: ["faq", "unparsed", "sms", "otp", "teach", "غير مقروءة", "رسائل"],
    related: ["android-sms-capture", "sms-privacy", "inbox-triage"],
    platforms: ["apk"],
  },
  {
    id: "faq-household-viewer",
    section: "faq",
    titleKey: "help.faq.householdViewer.title",
    summaryKey: "help.faq.householdViewer.summary",
    bodyKeys: ["help.faq.householdViewer.b1"],
    tags: ["faq", "household", "viewer", "role", "permissions", "أسرة", "مشاهد", "صلاحيات"],
    related: ["data-storage"],
    platforms: ["web", "apk"],
  },
  {
    id: "faq-duplicate-import",
    section: "faq",
    titleKey: "help.faq.duplicateImport.title",
    summaryKey: "help.faq.duplicateImport.summary",
    bodyKeys: ["help.faq.duplicateImport.b1"],
    tags: ["faq", "duplicate", "csv", "sms", "import", "تكرار", "استيراد"],
    related: ["csv-pdf-import", "android-sms-capture"],
    platforms: ["web", "apk"],
  },
  {
    id: "faq-restart-tour",
    section: "faq",
    titleKey: "help.faq.restartTour.title",
    summaryKey: "help.faq.restartTour.summary",
    bodyKeys: ["help.faq.restartTour.b1"],
    tags: ["faq", "restart", "walkthrough", "tour", "إعادة", "جولة"],
    related: ["faq-skip-setup"],
    platforms: ["web", "apk"],
  },
];

const ARTICLE_BY_ID = new Map<string, HelpArticle>(
  HELP_ARTICLES.map((a) => [a.id, a]),
);

export function getHelpArticleById(id: string | null | undefined): HelpArticle | null {
  if (!id) return null;
  return ARTICLE_BY_ID.get(id) ?? null;
}

/** Accent- and case-insensitive text normalization for English & Arabic search. */
export function normalizeSearchText(raw: string): string {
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

export function searchHelpArticles(
  query: string,
  locale: Locale,
  articles: readonly HelpArticle[] = HELP_ARTICLES,
): HelpArticle[] {
  const normQuery = normalizeSearchText(query);
  if (!normQuery) return [...articles];
  const terms = normQuery.split(" ").filter(Boolean);
  return articles.filter((article) => {
    const haystack = normalizeSearchText(
      [
        t(article.titleKey, undefined, locale),
        t(article.summaryKey, undefined, locale),
        ...article.bodyKeys.map((k) => t(k, undefined, locale)),
        ...article.tags,
      ].join(" "),
    );
    return terms.every((term) => haystack.includes(term));
  });
}

export function parseHelpDeepLink(search: string): string | null {
  try {
    const id = new URLSearchParams(search).get("help");
    if (!id) return null;
    return ARTICLE_BY_ID.has(id) ? id : null;
  } catch {
    return null;
  }
}
