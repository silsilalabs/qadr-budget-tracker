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
- [x] Convert every remaining standard button (`primary`, `secondary`, `text-button`, `icon-button`, `compact-btn`, and the mobile `m-pill-btn`, `m-link-btn`, `m-primary-btn`, `m-icon-circle`) to `Button` / `IconButton`, strip legacy classes left on library buttons, and delete the legacy button CSS (contextual layout rules now target `.sl-button--*`)
- [x] Replace hand-rolled two- and three-way switches (`.segmented` groups, `.type-switch`, status/horizon/view tabs, payoff strategy, reports toggle, auth tabs, inbox tabs) with `SegmentedControl`; filter pills and pick-one chips (`sms-chip`, `m-chip`, `m-qa-chip`, `tour-chip`, net worth filters) with `Chip`
- [x] Links that look like buttons use the library classes (`sl-button sl-button--primary`), since the library has no link-style `Button`
- [x] Migrate labelled text fields and text areas onto `TextField` / `TextArea` (required fields add a visually hidden "required" to the label, so e2e finds them by role and a name regex)
- [x] Migrate checkboxes onto `Checkbox`, on/off toggles onto `Switch`, list searches onto `SearchField`, and bare inputs (with icon wrappers) onto `TextField` `leading` / `trailing`, `PasswordField` and `TextArea`
- [ ] Still native on purpose: checkboxes with shift-click range selection or a ref-driven indeterminate state, radio rows that are whole cards, file, colour and range inputs, and the mobile sign-in password box with its own show/hide button
- [x] Move dropdowns onto the library `Select` through `src/ui/SelectField.tsx`, which takes the same `<option>` / `<optgroup>` / `CategoryOptions` / `AccountOptions` children, shows option groups as each option's description, hands native-style change events to existing handlers, and opens its list inside modal `<dialog>`s (`UNSAFE_PortalProvider` from `react-aria`)
- [x] Dialogs close only on a real backdrop click (`src/ui/backdropClick.ts`), since an open list makes the rest of a dialog inert
- [ ] Still native on purpose: the inline Categorize picker in the transactions table (it opens focused and closes on blur, which the library `Select` has no props for)
- [ ] Decide on native `<dialog className="modal">` vs `Dialog`, and the custom tables vs `Table`

Kept on purpose for now: the Household section tabs (`nav.segmented`, real navigation with `aria-current`), Recurring view tabs (real tabs with counts), quick-add kind picker (its disabled Transfer option explains itself with a tooltip the library control can't show), drag handles (`reorder-handle`), and domain rows/cards that happen to be buttons (`m-pref-row`, `mobile-sheet-row`, `account-card`, `tour-choice-card`, period picker parts).
