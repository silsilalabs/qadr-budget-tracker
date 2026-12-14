import type { HouseholdRole, Ledger, UserSettings } from "../domain.ts";
import type { TranslationKey } from "../i18n.ts";
import type { ChapterId } from "./onboardingState.ts";

export type PageName =
  | "Overview"
  | "Transactions"
  | "Accounts"
  | "Reports"
  | "Inbox"
  | "Budgets"
  | "Recurring"
  | "Goals"
  | "Net Worth"
  | "Categories"
  | "Profile"
  | "Help"
  | "Insights"
  | "More"
  | "SmsReview";

export type TourTarget = string | { web?: string; apk?: string };
export type TourPage = PageName | { web: PageName; apk: PageName };
export type TourPlacement = "auto" | "top" | "bottom" | "start" | "end";
export type TourStepKind = "info" | "action" | "form";
export type TourFormKind =
  | "basics"
  | "accounts"
  | "categories"
  | "budgets"
  | "finish";

/** Read-only context exposed to tour step predicates. Never exposes a backend client. */
export interface TourContext {
  ledger: Ledger;
  page: string;
  apkMobile: boolean;
  demo: boolean;
  householdRole: HouseholdRole | null;
  settings: UserSettings;
  countAtStepStart: {
    accounts: number;
    categories: number;
    budgets: number;
    transactions: number;
  };
  selfAddAccounts: boolean;
}

export interface TourStep {
  id: string;
  chapter: ChapterId;
  page?: TourPage;
  target?: TourTarget;
  titleKey: TranslationKey;
  bodyKey: TranslationKey;
  apkBodyKey?: TranslationKey;
  placement?: TourPlacement;
  kind: TourStepKind;
  waitFor?: (ctx: TourContext) => boolean;
  form?: TourFormKind;
  onlyIf?: (ctx: TourContext) => boolean;
  cta?: "sms-auto-capture";
}

export interface TourChapter {
  id: ChapterId;
  titleKey: TranslationKey;
  kind: "setup" | "tour";
  steps: TourStep[];
}

export type ShortTourId =
  | ChapterId
  | "tour-accounts"
  | "tour-categories"
  | "tour-budgets"
  | "tour-quick-add"
  | "tour-imports"
  | "tour-sms"
  | "tour-inbox"
  | "tour-transactions"
  | "tour-recurring"
  | "tour-goals"
  | "tour-net-worth"
  | "tour-rules"
  | "tour-reports"
  | "tour-privacy";
