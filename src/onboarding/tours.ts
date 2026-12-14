import type { ChapterId } from "./onboardingState.ts";
import type {
  PageName,
  ShortTourId,
  TourChapter,
  TourContext,
  TourStep,
} from "./tourTypes.ts";

export const TOUR_CHAPTERS: readonly TourChapter[] = [
  {
    id: "basics",
    titleKey: "tour.ch.basics",
    kind: "setup",
    steps: [
      {
        id: "basics-prefs",
        chapter: "basics",
        titleKey: "tour.step.basicsPrefs.title",
        bodyKey: "tour.step.basicsPrefs.body",
        kind: "form",
        form: "basics",
      },
    ],
  },
  {
    id: "accounts",
    titleKey: "tour.ch.accounts",
    kind: "setup",
    steps: [
      {
        id: "accounts-setup",
        chapter: "accounts",
        titleKey: "tour.step.accountsSetup.title",
        bodyKey: "tour.step.accountsSetup.body",
        kind: "form",
        form: "accounts",
      },
      {
        id: "accounts-add-action",
        chapter: "accounts",
        page: "Accounts",
        target: { web: "accounts-add", apk: "apk-accounts-add" },
        titleKey: "tour.step.accountsAddAction.title",
        bodyKey: "tour.step.accountsAddAction.body",
        placement: "bottom",
        kind: "action",
        onlyIf: (ctx) => ctx.selfAddAccounts,
        waitFor: (ctx) =>
          ctx.ledger.accounts.length > ctx.countAtStepStart.accounts,
      },
    ],
  },
  {
    id: "categories-budgets",
    titleKey: "tour.ch.categories-budgets",
    kind: "setup",
    steps: [
      {
        id: "categories-setup",
        chapter: "categories-budgets",
        titleKey: "tour.step.categoriesSetup.title",
        bodyKey: "tour.step.categoriesSetup.body",
        kind: "form",
        form: "categories",
      },
      {
        id: "budgets-setup",
        chapter: "categories-budgets",
        titleKey: "tour.step.budgetsSetup.title",
        bodyKey: "tour.step.budgetsSetup.body",
        kind: "form",
        form: "budgets",
      },
    ],
  },
  {
    id: "getting-transactions",
    titleKey: "tour.ch.getting-transactions",
    kind: "tour",
    steps: [
      {
        id: "tx-quick-add",
        chapter: "getting-transactions",
        page: "Overview",
        target: { web: "quick-add", apk: "apk-quick-add" },
        titleKey: "tour.step.txQuickAdd.title",
        bodyKey: "tour.step.txQuickAdd.body",
        placement: "auto",
        kind: "info",
      },
      {
        id: "tx-imports",
        chapter: "getting-transactions",
        page: { web: "Transactions", apk: "More" },
        target: { web: "tx-import-actions", apk: "apk-more-import" },
        titleKey: "tour.step.txImports.title",
        bodyKey: "tour.step.txImports.body",
        placement: "bottom",
        kind: "info",
      },
      {
        id: "tx-sms-android",
        chapter: "getting-transactions",
        page: "More",
        target: { apk: "apk-more-sms" },
        titleKey: "tour.step.txSmsAndroid.title",
        bodyKey: "tour.step.txSmsAndroid.body",
        placement: "bottom",
        kind: "info",
        onlyIf: (ctx) => ctx.apkMobile,
        cta: "sms-auto-capture",
      },
      {
        id: "tx-recurring-intro",
        chapter: "getting-transactions",
        page: { web: "Recurring", apk: "More" },
        target: { web: "nav-recurring", apk: "apk-more-recurring" },
        titleKey: "tour.step.txRecurringIntro.title",
        bodyKey: "tour.step.txRecurringIntro.body",
        placement: "end",
        kind: "info",
      },
    ],
  },
  {
    id: "everyday-screens",
    titleKey: "tour.ch.everyday-screens",
    kind: "tour",
    steps: [
      {
        id: "everyday-overview",
        chapter: "everyday-screens",
        page: "Overview",
        target: { web: "overview-summary", apk: "apk-home-hero" },
        titleKey: "tour.step.everydayOverview.title",
        bodyKey: "tour.step.everydayOverview.body",
        placement: "bottom",
        kind: "info",
      },
      {
        id: "everyday-period",
        chapter: "everyday-screens",
        page: "Overview",
        target: { web: "period-picker", apk: "apk-period-picker" },
        titleKey: "tour.step.everydayPeriod.title",
        bodyKey: "tour.step.everydayPeriod.body",
        placement: "bottom",
        kind: "info",
      },
      {
        id: "everyday-transactions",
        chapter: "everyday-screens",
        page: "Transactions",
        target: { web: "tx-search-filters", apk: "apk-tx-search" },
        titleKey: "tour.step.everydayTransactions.title",
        bodyKey: "tour.step.everydayTransactions.body",
        placement: "bottom",
        kind: "info",
      },
      {
        id: "everyday-inbox",
        chapter: "everyday-screens",
        page: { web: "Inbox", apk: "More" },
        target: { web: "inbox-tabs", apk: "apk-more-sms" },
        titleKey: "tour.step.everydayInbox.title",
        bodyKey: "tour.step.everydayInbox.body",
        placement: "bottom",
        kind: "info",
      },
      {
        id: "everyday-reports",
        chapter: "everyday-screens",
        page: { web: "Reports", apk: "Insights" },
        target: { web: "nav-reports", apk: "apk-insights-tabs" },
        titleKey: "tour.step.everydayReports.title",
        bodyKey: "tour.step.everydayReports.body",
        placement: "end",
        kind: "info",
      },
      {
        id: "everyday-budgets-nav",
        chapter: "everyday-screens",
        page: { web: "Budgets", apk: "More" },
        target: { web: "nav-budgets", apk: "apk-more-budgets" },
        titleKey: "tour.step.everydayBudgetsNav.title",
        bodyKey: "tour.step.everydayBudgetsNav.body",
        apkBodyKey: "tour.step.everydayBudgetsNav.apkBody",
        placement: "end",
        kind: "info",
      },
      {
        id: "everyday-budgets-view",
        chapter: "everyday-screens",
        page: "Budgets",
        target: { web: "budgets-summary", apk: "apk-budgets-tab" },
        titleKey: "tour.step.everydayBudgetsView.title",
        bodyKey: "tour.step.everydayBudgetsView.body",
        placement: "bottom",
        kind: "info",
      },
    ],
  },
  {
    id: "planning",
    titleKey: "tour.ch.planning",
    kind: "tour",
    steps: [
      {
        id: "planning-recurring",
        chapter: "planning",
        page: "Recurring",
        target: { web: "nav-recurring", apk: "apk-subpage-bar" },
        titleKey: "tour.step.planningRecurring.title",
        bodyKey: "tour.step.planningRecurring.body",
        placement: "end",
        kind: "info",
      },
      {
        id: "planning-goals",
        chapter: "planning",
        page: "Goals",
        target: { web: "nav-goals", apk: "apk-subpage-bar" },
        titleKey: "tour.step.planningGoals.title",
        bodyKey: "tour.step.planningGoals.body",
        placement: "end",
        kind: "info",
      },
      {
        id: "planning-net-worth",
        chapter: "planning",
        page: "Net Worth",
        target: { web: "nav-net-worth", apk: "apk-subpage-bar" },
        titleKey: "tour.step.planningNetWorth.title",
        bodyKey: "tour.step.planningNetWorth.body",
        placement: "end",
        kind: "info",
      },
      {
        id: "planning-rules",
        chapter: "planning",
        page: "Categories",
        target: { web: "categories-rules", apk: "categories-rules" },
        titleKey: "tour.step.planningRules.title",
        bodyKey: "tour.step.planningRules.body",
        placement: "bottom",
        kind: "info",
      },
    ],
  },
  {
    id: "privacy-safety",
    titleKey: "tour.ch.privacy-safety",
    kind: "tour",
    steps: [
      {
        id: "privacy-security",
        chapter: "privacy-safety",
        titleKey: "tour.step.privacySecurity.title",
        bodyKey: "tour.step.privacySecurity.body",
        kind: "info",
      },
      {
        id: "privacy-sms-learning",
        chapter: "privacy-safety",
        titleKey: "tour.step.privacySmsLearning.title",
        bodyKey: "tour.step.privacySmsLearning.body",
        kind: "info",
      },
      {
        id: "privacy-backup-help",
        chapter: "privacy-safety",
        page: { web: "Overview", apk: "More" },
        target: { web: "nav-help", apk: "apk-more-help" },
        titleKey: "tour.step.privacyBackupHelp.title",
        bodyKey: "tour.step.privacyBackupHelp.body",
        placement: "end",
        kind: "info",
      },
    ],
  },
  {
    id: "finish",
    titleKey: "tour.ch.finish",
    kind: "tour",
    steps: [
      {
        id: "finish-summary",
        chapter: "finish",
        page: "Overview",
        titleKey: "tour.step.finishSummary.title",
        bodyKey: "tour.step.finishSummary.body",
        kind: "form",
        form: "finish",
      },
    ],
  },
];

export const ALL_TOUR_STEPS: readonly TourStep[] = TOUR_CHAPTERS.flatMap(
  (ch) => ch.steps,
);

const STEP_BY_ID = new Map<string, TourStep>(
  ALL_TOUR_STEPS.map((s) => [s.id, s]),
);

const CHAPTER_BY_ID = new Map<ChapterId, TourChapter>(
  TOUR_CHAPTERS.map((ch) => [ch.id, ch]),
);

/** Short "Show me" tours launched from Help articles or chapter pickers. */
export const SHORT_TOURS: Record<ShortTourId, readonly string[]> = {
  // Full chapters
  basics: ["basics-prefs"],
  accounts: ["accounts-setup"],
  "categories-budgets": ["categories-setup", "budgets-setup"],
  "getting-transactions": [
    "tx-quick-add",
    "tx-imports",
    "tx-sms-android",
    "tx-recurring-intro",
  ],
  "everyday-screens": [
    "everyday-overview",
    "everyday-period",
    "everyday-transactions",
    "everyday-inbox",
    "everyday-reports",
    "everyday-budgets-nav",
    "everyday-budgets-view",
  ],
  planning: [
    "planning-recurring",
    "planning-goals",
    "planning-net-worth",
    "planning-rules",
  ],
  "privacy-safety": [
    "privacy-security",
    "privacy-sms-learning",
    "privacy-backup-help",
  ],
  finish: ["finish-summary"],

  // Focused topic tours for Help "Show me"
  "tour-accounts": ["accounts-setup"],
  "tour-categories": ["categories-setup"],
  "tour-budgets": ["everyday-budgets-nav", "everyday-budgets-view"],
  "tour-quick-add": ["tx-quick-add"],
  "tour-imports": ["tx-imports"],
  "tour-sms": ["tx-sms-android", "everyday-inbox"],
  "tour-inbox": ["everyday-inbox"],
  "tour-transactions": ["everyday-transactions", "everyday-period"],
  "tour-recurring": ["planning-recurring"],
  "tour-goals": ["planning-goals"],
  "tour-net-worth": ["planning-net-worth"],
  "tour-rules": ["planning-rules"],
  "tour-reports": ["everyday-reports", "everyday-overview"],
  "tour-privacy": [
    "privacy-security",
    "privacy-sms-learning",
    "privacy-backup-help",
  ],
};

export function getStepById(id: string | null | undefined): TourStep | null {
  if (!id) return null;
  return STEP_BY_ID.get(id) ?? null;
}

export function getChapterById(id: ChapterId): TourChapter | null {
  return CHAPTER_BY_ID.get(id) ?? null;
}

export function isValidTourId(id: string): id is ShortTourId {
  return Object.prototype.hasOwnProperty.call(SHORT_TOURS, id);
}

export function getVisibleStepsForList(
  stepIds: readonly string[],
  ctx: TourContext,
): TourStep[] {
  const steps: TourStep[] = [];
  for (const id of stepIds) {
    const step = STEP_BY_ID.get(id);
    if (!step) continue;
    if (step.onlyIf && !step.onlyIf(ctx)) continue;
    steps.push(step);
  }
  return steps;
}

export function getVisibleWalkthroughSteps(ctx: TourContext): TourStep[] {
  return ALL_TOUR_STEPS.filter((step) => !step.onlyIf || step.onlyIf(ctx));
}

export function resolveStepPage(
  step: TourStep,
  apkMobile: boolean,
): PageName | null {
  if (!step.page) return null;
  if (typeof step.page === "string") return step.page;
  return apkMobile ? step.page.apk : step.page.web;
}

export function resolveStepTarget(
  step: TourStep,
  apkMobile: boolean,
): string | null {
  if (!step.target) return null;
  if (typeof step.target === "string") return step.target;
  return (apkMobile ? step.target.apk : step.target.web) ?? null;
}

/** Returns every unique `data-tour` target id referenced in `TOUR_CHAPTERS`. */
export function collectAllTourTargets(): string[] {
  const targets = new Set<string>();
  for (const step of ALL_TOUR_STEPS) {
    if (!step.target) continue;
    if (typeof step.target === "string") {
      targets.add(step.target);
    } else {
      if (step.target.web) targets.add(step.target.web);
      if (step.target.apk) targets.add(step.target.apk);
    }
  }
  return [...targets];
}
