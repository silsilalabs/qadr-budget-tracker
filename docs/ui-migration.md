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
- [ ] Wrap `src/ui/Card.tsx` (`Panel`, `Card`, `PanelHeading`, `PanelBody`, `PanelFooter`, `PanelInset`, `PanelBleed`) on `@silsilalabs/ui`
- [ ] Migrate `src/SchemaBanner.tsx`, `src/LoadProgress.tsx`, `src/WorkspacePlaceholder.tsx`, `src/LedgerScopeSwitch.tsx`, and `src/QuickAdd.tsx` (`QuickAddFab`, offline banner) to `@silsilalabs/ui`
- [ ] Migrate `src/ConfirmHost.tsx` and `src/ui/ItemMenu.tsx` controls to `@silsilalabs/ui`
- [ ] Migrate `src/mobile-ui/` core shell primitives (`MobileBottomNav`, `MobileAppShell` banners/FAB) onto `@silsilalabs/ui`
- [ ] Remove superseded CSS rules and keep `tests/fixtures/class-allowlist.json` clean

## Step 3 — Overlays, Navigation Shell & Mobile Views
- [ ] Migrate remaining modals and sheets (`EditorModal`, `BulkAddModal`, `MobileQuickAddSheet`, `MobileTxDetailSheet`) onto `@silsilalabs/ui` `Dialog` / `Sheet`
- [ ] Migrate desktop `Sidebar` and `AppHeader` onto `@silsilalabs/ui` `AppShell` / `TopBar` / `Sidebar`
- [ ] Migrate remaining `src/mobile-ui/` views (`MobileAuth`, `MobileHome`, `MobileAccounts`, `MobileTransactions`, `MobileInsights`, `MobileMore`, `MobileSmsInbox`)

## Step 4 — Tables, Filters & Forms
- [ ] Migrate `TransactionTable` and filter bars onto `@silsilalabs/ui` `Table`, `FilterBar`, `FilterChip`, `SortMenu`, and `PeriodPicker`
- [ ] Migrate remaining forms, selects, checkboxes, and inputs onto `@silsilalabs/ui` form components
- [ ] Delete remaining superseded CSS in `src/styles/` and `src/mobile-ui/mobile-ui.css`
