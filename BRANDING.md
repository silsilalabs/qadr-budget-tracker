# Changing the app's name, logo and colours

Everything a user sees about the app's identity comes from three files in `brand/`.

| To change | Edit |
| --- | --- |
| Name, Arabic name, tagline, descriptions, website address | `brand/brand.config.json` |
| Logo | `brand/logo.svg` (app icon, favicon, link preview) and `brand/logo-maskable.svg` (Android adaptive icon and PWA maskable icon; keep the artwork inside the middle 66%) |
| Colours, fonts, corner radius, spacing | `brand/theme.css` |

Then run:

```
npm run brand
```

That rewrites every file that carries the name, logo or colours. If you don't have librsvg installed, it still writes the text files and tells you the PNG icons are out of date. Push the branch and the **Brand assets** GitHub workflow redraws the icons and commits them for you. To draw them locally instead, install librsvg (`brew install librsvg` or `sudo apt install librsvg2-bin`) and run `npm run brand` again.

`npm test` fails while any generated file or icon is out of date, so a half-finished rename can't be merged.

## brand.config.json

| Key | Used for |
| --- | --- |
| `name` | Short name: sidebar, buttons such as "Teach Sifr", home screen label, notification titles, PWA `short_name` |
| `nameAr` | The name in Arabic text |
| `fullName` | Page title, Android app name, PWA `name`, link previews, emails, "Welcome to…" |
| `fullNameAr` | The full name in Arabic text |
| `tagline`, `description` | Page description and link previews |
| `storeDescription` | PWA manifest description; a starting point for the Play Store listing |
| `siteUrl` | Canonical address and link preview image address |
| `logo`, `logoMaskable` | File names of the two logos inside `brand/` |

## theme.css

`brand/theme.css` holds the whole palette as `--sl-*` tokens, light theme in `:root` and dark theme in `:root[data-theme="dark"]`. The main ones:

- `--sl-primary` and `--sl-on-primary`: buttons, links, focus rings, the selected item, and the text on them.
- `--sl-secondary` and `--sl-on-secondary`: secondary buttons and chips.
- `--sl-highlight`: the gold accent.
- `--sl-icon-bg`: the app icon's background and the Android status colour.
- `--sl-canvas`, `--sl-surface`, `--sl-text`, `--sl-muted`, `--sl-line`: page background, cards, text and borders.
- `--sl-income`, `--sl-expense`, `--sl-transfer`: money colours.
- `--sl-success-*`, `--sl-warning-*`, `--sl-danger-*`, `--sl-info-*`: status badges and alerts.

Soft tints (hover, selected rows, shadows) are mixed from these tokens, so they follow when you change them. The browser theme colour, the Android colours and the splash screens read `--sl-primary`, `--sl-icon-bg` and `--sl-canvas`, which must stay plain `#RRGGBB` values. Run `npm run brand` after changing those three.

Chart and category colours (the palette users pick from for categories and accounts) are separate and live with their components.

## What `npm run brand` writes

- `public/icons/icon.svg`, `icon-maskable.svg`, the PNG icons, `apple-touch-icon.png` and `public/og.png` (link preview)
- `public/manifest.webmanifest` and the notification title in `public/sw.js`
- Android: `res/values/strings.xml` (app name), `colors.xml`, `ic_launcher_background.xml`, every `mipmap-*` launcher icon and every splash screen
- `supabase/functions/_shared/brand.ts` (name and colours for emails and push notifications)

`index.html` is filled in at build time by a small Vite plugin, and `capacitor.config.ts` reads the name and background colour directly, so neither needs regenerating. In the app, text uses `{app}` and `{appFull}` placeholders (English and Arabic), and code uses `BRAND` from `src/brand.ts`.

## After a rename

- Redeploy the `push-test` and `notify-test` Supabase edge functions so test emails and notifications use the new name.
- Rebuild the Android app. Installed copies keep their data, because the package id doesn't change.
- Update the Play Store listing by hand.

## What still says "qadr", and why

These are identifiers, not branding. Changing them breaks installs, sign-in or stored data, so they stay unless you decide otherwise:

- **Android package id `com.silsilalabs.budget`.** It's neutral on purpose, so it fits any app name. Once an app is on Google Play its package id can never change. (Before December 2026 it was `com.silsilalabs.qadr`; installs of that id are a separate app.) The Java/Kotlin code still lives in `com.silsilalabs.qadr`, which users never see.
- **The `qadr://` app link**, kept so older builds and in-app notification links still open the app. New builds sign in through `sifr://auth-callback`; both are in Supabase's redirect list and the Android manifest. Neither is shown to users.
- **The web address `qadr.silsilalabs.com`.** Moving it needs a new domain in Vercel and new redirect addresses in Supabase and Google sign-in. `siteUrl` in the config only changes what links and previews point to.
- **Database tables (`qadr_*`), saved settings keys and the backup format id.** Renaming these would lose or orphan existing data.
- **The GitHub repo name, the Supabase project, internal code names** (`QadrSms`, `QadrBackend` and so on) and the legacy PocketBase hooks.
- **The notification icon `ic_stat_qadr.xml`.** It's a hand-drawn single-colour shape, not the logo. Redraw it by hand if the logo changes a lot.
- **iOS** (`ios.scheme` in `capacitor.config.ts`) is not set up yet.
