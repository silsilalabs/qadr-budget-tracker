# Onboarding Walkthrough, Help Page, and Recommended Categories Plan

This plan covers three integrated features for Qadr (both the web workspace and the Android APK shell):

1. A guided, resumable **new-user walkthrough** with an in-house coach-mark spotlight engine.
2. A searchable **Help page** with English/Arabic articles, contextual `?` sheets, deep links, and "Show me" tours.
3. A **Recommended categories** preset derived from the Ledger categorisation model (`CANONICAL` in `src/ledger/categoriser.ts`) that writes the model mapping directly.

---

## 1. State Model & Persistence (`src/onboarding/onboardingState.ts`)

```ts
export type ChapterId =
  | "basics"
  | "accounts"
  | "categories-budgets"
  | "getting-transactions"
  | "everyday-screens"
  | "planning"
  | "privacy-safety"
  | "finish";

export type OnboardingStatus =
  | "not_started"
  | "in_progress"
  | "paused"
  | "skipped"
  | "completed";

export type OnboardingState = {
  version: number;
  status: OnboardingStatus;
  current_step: string | null;
  completed_chapters: ChapterId[];
  dismissed_tips: string[];
  updated_at: string;
};
```

- **Database migration:** `supabase/migrations/20261207000300_onboarding_state.sql` adds a single nullable `onboarding jsonb` column to `public.qadr_user_settings` (`add column if not exists`), inheriting existing owner RLS.
- **Backward compatibility:** If the `onboarding` column is not yet present on the Supabase database, `SupabaseBackend.saveUserSettings` catches column-missing errors and retries without `onboarding` while keeping the client state in `localStorage` (`qadr.onboarding.v1.<owner>`).
- **Validation:** Invalid, partial, or malformed JSON defaults safely to `not_started` (current `ONBOARDING_VERSION = 1`).
- **Auto-start rules:**
  - Starts automatically only for signed-in users whose state is `not_started`, who are not household `viewer`s, not in demo mode, and not behind the app lock screen.
  - Existing users with at least 1 account and at least 1 transaction on first initialization are marked `completed` silently and shown a one-time dismissible banner (`dismissed_tips` id `"existing_user_tour_banner"`) linking to Help.
  - Demo-only query switch `?onboarding=new` launches demo mode with an empty ledger and `not_started` onboarding state; ignored when not in demo mode.
- **Skip / Pause / Redo:**
  - Pause (`paused`) preserves `current_step`, displays a dismissible "Continue setup (X of 3 done)" chip on Overview (web) and Home (APK), and shows a "Continue walkthrough" row at the top of Help.
  - Skip (`skipped`) hides the walkthrough; if the user has zero accounts, Overview/Home displays a single empty-state card with "Add an account" and "Start walkthrough".
  - Redo is available in Help, Settings, and Mobile More (restart full walkthrough or pick a chapter). Setup chapters only add records and never delete or overwrite user data.

---

## 2. Chapters & Steps (`src/onboarding/tours.ts`)

Chapters 1–3 are **setup** chapters; chapters 4–8 are **tour** chapters.

| Chapter (`ChapterId`) | Type | Step ID | Kind | Page (Web / APK) | Target `data-tour` (Web / APK) | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| `basics` | setup | `basics-prefs` | `form` (`basics`) | current | centred card | Reporting currency (`CurrencyPicker`, default `AED`), language (`en`/`ar`), theme (`light`/`dark`) |
| `accounts` | setup | `accounts-setup` | `form` (`accounts`) | current | centred card | Account kinds multi-select + inline forms (incl. optional CC statement/due day) + "I'll add accounts myself" |
| `accounts` | setup | `accounts-add-action` | `action` | `Accounts` / `Accounts` | `accounts-add` / `apk-accounts-add` | `onlyIf`: user chose self-add; `waitFor`: `accounts.length > startCount` |
| `categories-budgets` | setup | `categories-setup` | `form` (`categories`) | current | centred card | Recommended categories checklist, Create my own (emoji + color), or Keep my categories |
| `categories-budgets` | setup | `budgets-setup` | `form` (`budgets`) | current | centred card | Monthly budget inputs per category (`start_month` = current month, `end_month` = null); skip allowed |
| `getting-transactions` | tour | `tx-quick-add` | `info` | `Overview` / `Overview` | `quick-add` / `apk-quick-add` | Quick add button & `N` keyboard shortcut |
| `getting-transactions` | tour | `tx-imports` | `info` | `Transactions` / `More` | `tx-import-actions` / `apk-more-import` | CSV/PDF import with presets & SMS paste import |
| `getting-transactions` | tour | `tx-sms-android` | `info` | `More` / `More` | `apk-more-sms` (APK only) | `onlyIf: apkMobile`; offers button to call `openSmsAutoCapture()` |
| `getting-transactions` | tour | `tx-recurring-intro` | `info` | `Recurring` / `More` | `nav-recurring` / `apk-more-recurring` | Recurring bills & income overview |
| `everyday-screens` | tour | `everyday-overview` | `info` | `Overview` / `Overview` | `overview-summary` / `apk-home-hero` | Overview / Home balance and spending summary |
| `everyday-screens` | tour | `everyday-period` | `info` | `Overview` / `Overview` | `period-picker` / `apk-period-picker` | Period picker for months & custom ranges |
| `everyday-screens` | tour | `everyday-transactions` | `info` | `Transactions` / `Transactions` | `tx-search-filters` / `apk-tx-search` | Search, filters, bulk edit & delete |
| `everyday-screens` | tour | `everyday-inbox` | `info` | `Inbox` / `More` | `inbox-tabs` / `apk-more-sms` | Staged, uncategorised, and unparsed bank messages |
| `everyday-screens` | tour | `everyday-reports` | `info` | `Reports` / `Insights` | `nav-reports` / `apk-insights-tabs` | Reports & spending breakdowns |
| `everyday-screens` | tour | `everyday-budgets-nav` | `info` | `Budgets` / `More` | `nav-budgets` / `apk-more-budgets` | Finding Budgets (sidebar on web; More → Budgets on APK) |
| `everyday-screens` | tour | `everyday-budgets-view` | `info` | `Budgets` / `Budgets` | `budgets-summary` / `apk-budgets-tab` | Monthly budgets vs. actual spending |
| `planning` | tour | `planning-recurring` | `info` | `Recurring` / `Recurring` | `nav-recurring` / `apk-subpage-bar` | Detected recurring suggestions & upcoming bills |
| `planning` | tour | `planning-goals` | `info` | `Goals` / `Goals` | `nav-goals` / `apk-subpage-bar` | Savings goals & sinking funds |
| `planning` | tour | `planning-net-worth` | `info` | `Net Worth` / `Net Worth` | `nav-net-worth` / `apk-subpage-bar` | Net worth assets & liabilities |
| `planning` | tour | `planning-rules` | `info` | `Categories` / `Categories` | `categories-rules` / `categories-rules` | Deterministic auto-categorisation rules |
| `privacy-safety` | tour | `privacy-security` | `info` | current | centred card | App lock (PIN + idle lock) & account security |
| `privacy-safety` | tour | `privacy-sms-learning` | `info` | current | centred card | On-device SMS text privacy & consented Ledger learning |
| `privacy-safety` | tour | `privacy-backup-help` | `info` | `Overview` / `More` | `nav-help` / `apk-more-help` | Backup/export in Settings & where Help lives |
| `finish` | tour | `finish-summary` | `form` (`finish`) | `Overview` / `Overview` | centred card | Summary counts + Go to Overview, Open Help, Add my first transaction |

### Short "Show me" tours (for Help articles)
Every chapter id plus focused topic tours (e.g. `tour-budgets`, `tour-inbox`, `tour-accounts`, `tour-categories`, `tour-imports`, `tour-recurring`, `tour-goals`, `tour-net-worth`, `tour-rules`, `tour-reports`, `tour-privacy`) reference step lists from `tours.ts`.

---

## 3. `data-tour` Target IDs to Add

### Web Shell
- `src/Sidebar.tsx`: `nav-overview`, `nav-transactions`, `nav-accounts`, `nav-reports`, `nav-inbox`, `nav-budgets`, `nav-recurring`, `nav-goals`, `nav-net-worth`, `nav-categories`, `nav-help`, `nav-settings`
- `src/AppHeader.tsx`: `accounts-add` (on primary header button when `page === "Accounts"`)
- `src/QuickAdd.tsx`: `quick-add` (on `QuickAddFab`)
- `src/PeriodPicker.tsx`: `period-picker`
- `src/OverviewPage.tsx`: `overview-summary`
- `src/TransactionTable.tsx`: `tx-import-actions`, `tx-search-filters`
- `src/TriageInboxPage.tsx`: `inbox-tabs`
- `src/BudgetsView.tsx`: `budgets-summary`
- `src/CategoriesPage.tsx`: `categories-rules`, `categories-recommended`

### Android APK Shell
- `src/mobile-ui/MobileAppShell.tsx`: `apk-quick-add`, `apk-subpage-bar`
- `src/mobile-ui/MobileBottomNav.tsx`: `apk-tab-overview`, `apk-tab-transactions`, `apk-tab-accounts`, `apk-tab-insights`, `apk-tab-more`
- `src/mobile-ui/MobileHome.tsx`: `apk-home-hero`, `apk-period-picker`
- `src/mobile-ui/MobileAccounts.tsx`: `apk-accounts-add`
- `src/mobile-ui/MobileTransactions.tsx`: `apk-tx-search`
- `src/mobile-ui/MobileInsights.tsx`: `apk-insights-tabs`, `apk-budgets-tab`
- `src/mobile-ui/MobileMore.tsx`: `apk-more-help`, `apk-more-sms`, `apk-more-budgets`, `apk-more-recurring`, `apk-more-import`

---

## 4. Recommended Categories (`src/recommendedCategories.ts`)

- Built dynamically over `CANONICAL` and `CANONICAL_LABEL` from `src/ledger/categoriser.ts` (never duplicating or reordering the canonical list).
- Includes English + Arabic names, one-line descriptions, emojis, and colors from the existing `Appearance.tsx` palette, plus an optional unticked `"Salary & income"` extra.
- De-duplicates case- and accent-insensitively against existing user categories in both English and Arabic (reusing existing IDs and labelling them "already have").
- Writes the resulting `CategoryMap` directly via `saveMap(owner, map)`; unticked canonical categories keep any `guessMap` match or map to `null`.
- Creates new categories in a single `TaskQueue` batch with one progress entry.
- Available in onboarding Chapter 3, via an **"Add recommended categories"** button on `CategoriesPage` (web & APK), and inside the Help article.

---

## 5. Help Page & Contextual Help (`src/HelpPage.tsx`, `src/help/articles.ts`)

- New `"Help"` page linked in `Sidebar` (`CircleHelp` icon), `MobileNav` More sheet, `MobileMore` (near the top), and `SettingsDialog`.
- Seven sections: Getting started, Adding transactions, Keeping things tidy, Planning, Money in other currencies, Privacy and security, and FAQ (12 Q&As).
- Accent- and case-insensitive client-side search across title, summary, body, and tags in the active locale.
- Deep linking via `?help=<article-id>`.
- Contextual `?` help buttons on Budgets, Inbox, CSV import, SMS auto-capture, and Multi-currency Settings that open the article in a side sheet (web) or bottom sheet (APK) without navigating away.

---

## 6. Verification Plan

- Unit tests:
  - `tests/onboardingState.test.ts`
  - `tests/recommendedCategories.test.ts`
  - `tests/helpSearch.test.ts` (including source scan verifying every `data-tour` target in `tours.ts` exists in `.tsx` files)
  - Existing `tests/i18n.test.ts` (EN/AR parity)
- E2E tests:
  - `e2e/onboarding.spec.ts` (desktop and phone-sized `?apk=1`, using demo-only `?onboarding=new`)
- Full checks: `npx tsc -b`, `npm test`, `npm run build`, `npm run test:e2e`.
