# Sifr UI Migration Checklist (`@silsilalabs/ui`)

Tracks the incremental migration of Sifr (`silsilalabs/sifr-budget-tracker`) onto `@silsilalabs/ui` and `@silsilalabs/tokens`. Each PR keeps unit tests (`npm test`), `npm run build`, Playwright layout checks (`e2e/layout-spacing.spec.ts`), and Capacitor Android sync (`npm run mobile:android`) green.

## Step 1 — Foundation & Tokens
- [x] Install `@silsilalabs/ui` and `@silsilalabs/tokens`
- [x] Import `@silsilalabs/ui/styles.css` ahead of `./style.css` (cascade-layered `@layer sl.*`)
- [x] Mount `<ThemeProvider brand="sifr" ...>` bridged to Sifr's locale and theme mode
- [x] Replace duplicated base `--sl-*` declarations in `brand/theme.css` with Sifr-only `--sifr-*` tokens built on shared roles
- [x] Update `scripts/brand/brandAssets.ts`, `capacitor.config.ts`, and `scripts/store/legalPages.ts` to read colors from `@silsilalabs/tokens/tokens.json`
- [x] Update `scripts/classNames.ts` to include `@silsilalabs/ui/dist/styles.css`
- [x] Add `.github/dependabot.yml` for `@silsilalabs/*` updates

## Step 2 — Low-Level Controls, Containers & Banners
- [x] Wrap `src/ui/Card.tsx` (`Panel`, `Card`, `PanelHeading`, `PanelBody`, `PanelFooter`, `PanelInset`, `PanelBleed`) on `@silsilalabs/ui`
- [x] Migrate `src/SchemaBanner.tsx`, `src/WorkspacePlaceholder.tsx`, `src/LedgerScopeSwitch.tsx`, `src/ProfilePage.tsx` (`ColorSwatchPicker`, `Alert`, `Button`), and `src/QuickAdd.tsx` (`QuickAddFab`, `PwaBanners`) to `@silsilalabs/ui`
- [x] Migrate `src/ConfirmHost.tsx` buttons and icons to `@silsilalabs/ui`
- [x] Migrate `src/mobile-ui/MobileAppShell.tsx` subpage controls onto `@silsilalabs/ui` (`IconButton`, `Button`)
- [x] Migrate `src/ui/ItemMenu.tsx` icons, `src/ThemeToggle.tsx`, `src/LanguageToggle.tsx`, `src/TransactionList.tsx` (`Empty`, delete actions), and upgrade all Sifr stylesheets (`src/styles/*`, `src/mobile-ui/mobile-ui.css`, `src/transactionTable.css`, `src/periodPicker.css`) onto `@silsilalabs/tokens` (removing hardcoded legacy hex colors, unifying radii/shadows/focus-rings/motion, and scoping bare element selectors away from `.sl-*` cascade layers)

## Step 3 — Overlays, Navigation Shell & Mobile Views
- [x] Migrate core modals (`BulkAddModal`, `BulkEdit`, `EditorModal`, `BudgetEditorModal`, `DeleteAccount`, `DeleteMoneyAccount`, `DeleteCategories`, `DeleteTransactions`, `Settings`) onto `@silsilalabs/ui` `Button`, `IconButton`, and `Alert` (keeping native `<dialog className="modal">` backed by `--sl-*` surface/radius/shadow/scrim/motion tokens)
- [x] Migrate `Sidebar`, `AppHeader`, `MobileNav`, `WebLanding`, and `Auth` controls/badges/alerts onto `@silsilalabs/ui`
- [x] Migrate `src/mobile-ui/` views (`MobileAuth`, `MobileAppShell`, `MobileHome`, `MobileAccounts`, `MobileTransactions`, `MobileTxRow`, `MobileInsights`, `MobileMore`, `MobilePlan`, `MobileQuickAddSheet`) onto `@silsilalabs/ui` (`Button`, `IconButton`, `Alert`, `Badge`, `Chip`, `SegmentedControl`, `EmptyState`, `Spinner`)

## Step 4 — Tables, Filters & Forms
- [x] Migrate `OverviewPage`, `AccountsPage`, `CategoriesPage`, `BudgetsView`, and `TransactionTable` toolbars, row actions, badges, alerts, and empty states onto `@silsilalabs/ui`
- [ ] Migrate remaining long-tail settings/import modals and form inputs onto `@silsilalabs/ui` form/table primitives and delete superseded legacy CSS rules as callers finish migrating
