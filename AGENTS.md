# Notes for coding agents

Sifr (working name in code: qadr) is a React 19 + TypeScript + Vite app with plain CSS (`src/style.css` imports `src/styles/*.css`). See `CONTRIBUTING.md` for setup and checks, and the shared design rules in the `silsilalabs/ui` repo (`DESIGN.md`, `tokens.css`).

## Layout rules

- A `.panel` is a frame (border, background, radius) with **no padding**. Every direct child of a `.panel` must be one of:
  - `.panel-heading` for the title row,
  - `.panel-body` for content (standard inset, including the bottom),
  - `.panel-inset` for content that only needs the side inset (it sets its own vertical spacing),
  - `.panel-footer` for an actions row with a divider,
  - `.panel-bleed` for children that span the card on purpose (tables, divided lists with padded rows).
- For a small self-contained card (goal card, asset card) use `className="panel card"`, or the `Card` component in `src/ui/Card.tsx`. `Panel`, `PanelHeading`, `PanelBody` and `PanelFooter` live there too.
- Don't invent class names. Every `className` must match a selector in the stylesheets. Reuse what exists before adding anything: `.primary`, `.secondary`, `.text-button`, `.icon-button`, `.segmented` + `.segmented-btn` (filters and switches), `.profile-swatches` + `.profile-swatch` (colour pickers), `.panel-body`, `.card`.
- Use the spacing tokens (`--sl-space-1` to `--sl-space-6`, `--panel-inset`) and logical properties (`padding-inline`, `margin-inline-start`) so RTL works.
- Check new UI in light and dark theme, in English and Arabic, at desktop and phone widths.
- Use the colour tokens in `brand/theme.css` (for a tint, `color-mix(in srgb, var(--token) N%, transparent)`) rather than new hex or `rgba()` values, so a palette change reaches the whole app.
- Never write the app's name in user-facing text. Use `{app}` (or `{appFull}`) in i18n strings and `uiText` phrases, and `BRAND.name` from `src/brand.ts` in code. See `BRANDING.md`.

## Checks that enforce this

- `npm test` includes `tests/classNames.test.ts`, which fails when a `className` has no CSS. A pure hook can go in `tests/fixtures/class-allowlist.json`, with a reason. `npm run check:classes` runs the same check on its own.
- `npm run test:e2e` includes `e2e/layout-spacing.spec.ts`, which opens every page in demo mode (desktop and phone, light and dark) and fails if card content sits closer than 12px to a card edge, or if a button, select, checkbox, radio button or progress bar still has the browser's default look.

## Other rules

- No personal data in code, tests, fixtures, screenshots or docs. Use demo mode and made-up values.
- No AI-assistant attribution in commits or PRs.
