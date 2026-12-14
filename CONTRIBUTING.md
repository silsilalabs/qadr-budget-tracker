# Contributing to Qadr

Thank you for contributing to Qadr Budget Tracker!

## Prerequisites

- **Node.js 24+** (`npm ci` to install dependencies)
- **Playwright Chromium** (`npx playwright install chromium`) for browser E2E tests
- **unzip** on PATH for `npm run test:pb` (auto-downloads PocketBase into `.pocketbase/`)

## Development workflow

1. Start the dev server in demo mode (in-memory, no backend needed):
   ```sh
   npm run dev
   ```
2. Or connect to Supabase by setting `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env.local` (see `.env.example`).
3. Keep AED amounts in integer **fils** (`1 AED = 100 fils`) and follow the existing validation rules in `src/domain.ts`.

## Layout rules

- A `.panel` has no padding. Put its content in `.panel-heading`, `.panel-body`, `.panel-inset` or `.panel-footer`, or mark a full-width child (a table) with `.panel-bleed`. For a small self-contained card use `panel card` or `src/ui/Card.tsx`.
- Every `className` must have CSS behind it. Reuse existing classes (`.secondary`, `.text-button`, `.segmented`, `.card`) before adding new ones.
- Use the `--sl-space-*` tokens and logical properties so RTL works.
- `tests/classNames.test.ts` (in `npm test`) and `e2e/layout-spacing.spec.ts` (in `npm run test:e2e`) enforce this. See `AGENTS.md` for details.

## Checks before opening a PR

```sh
npx tsc -b
npm test
npm run build
npm run test:e2e
npm run test:pb
```

If you add or modify PocketBase migrations in `pocketbase/pb_migrations/`, make sure `npm run test:pb` passes from an empty database and preserves strict per-user isolation.
