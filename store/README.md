# Play Store kit

Everything Google Play asks for before the first release, kept in the repo so it can be
redrawn after a rename. The app's name, logo and colours come from `brand/` (see
`BRANDING.md`), and the listing text uses `{app}` and `{appFull}` placeholders.

| What | Where | How to update |
| --- | --- | --- |
| Title, short and full description, release notes | `store/listing.json` (source), `store/out/listing/en-US/*.txt` (paste these) | `npm run store:listing` |
| Phone screenshots, 1080x1920, with captions | `store/out/screenshots/phone/NN-*.png` | **Store assets** workflow, or `npm run store:shots` |
| The same screens without captions | `store/out/screenshots/phone/raw/` | same |
| Feature graphic, 1024x500 | `store/out/feature-graphic.png` | same |
| App icon, 512x512 | `store/out/icon-512.png` | same |
| Signed Play bundle (AAB) | `android-play-release-aab` artifact of the **Android APK Release** workflow | run it with operation `candidate` on main |
| Answers for Play Console forms | `store/play-console-answers.md` | by hand |
| Privacy policy and account deletion pages, public at `/privacy` and `/delete-account` on the web app | `store/privacy-policy.md`, `store/account-deletion.md` | edit the Markdown; every web build publishes it (`scripts/store/legalPages.ts`) |

## Redrawing the images

Screenshots come from demo mode in the phone layout, so they never show real data.
Open **Actions > Store assets > Run workflow** and pick a branch:

- On any branch except `main`, it commits the new images to that branch.
- On `main`, it only uploads them as the `store-assets` artifact.

It also runs on every pull request that touches `store/` or `scripts/store/`.

Locally: `npx playwright install chromium`, then `npm run store:listing && npm run store:shots`.
The workflow also strips the alpha channel from screenshots and the feature graphic (Play
wants 24-bit PNG for those) and checks every size; a local run skips that step.

To change a caption or the order, edit `screenshots` in `store/listing.json`. Play shows
2 to 8 phone screenshots; the test fails outside that range.

## Building the bundle for Play

The **Android APK Release** workflow now builds the `play` flavor as an Android App Bundle
next to the direct APK:

- On pull requests and main pushes it builds a debug bundle, lists the bundle's permissions
  in the run summary, and fails if SMS permissions ever reach the Play build.
- With operation `candidate` and a `release_tag` (for example `v1.4.0`) on main, it signs
  the bundle with the existing release key and uploads `<name>-play-<tag>.aab` as the
  `android-play-release-aab` artifact. That file is what goes into Play Console.

The bundle and the APK share the versionCode (the workflow run number), so each candidate
run gives Play a higher code than the last.

The existing release key signs the bundle, so it becomes Play's **upload key**. Two choices
at the first upload (Play Console > Test and release > App integrity):

1. **Let Google create the app signing key (simplest).** Play signs what users install with
   its own key. Phones that already have the direct APK can't update to the Play version in
   place; they uninstall the APK first (a backup export keeps their data safe).
2. **Give Play the existing key.** Export it with Play's PEPK tool when asked. Then the
   direct APK and the Play version are signed by the same key and replace each other.

## First release, step by step

Done in this repo:

- [x] Listing text inside Play's limits, for any name (tests/storeListing.test.ts)
- [x] Phone screenshots, feature graphic and 512 icon from demo mode
- [x] Signed AAB build for the `play` flavor; the `play` flavor has no SMS permissions
- [x] Target API 36 (required for new apps since 31 August 2026)
- [x] Form answers drafted; privacy policy and account deletion page published with the web app

Decisions before the first upload:

- [ ] **Final name.** Edit `brand/`, run `npm run brand`, then run the Store assets workflow.
- [x] **Package id.** `com.silsilalabs.budget`, neutral so it fits any name. It can never change
      once the first bundle is on Play. Direct APK installs from before the change are a separate
      app and need uninstalling.
- [ ] **App signing key**, option 1 or 2 above.

In Play Console (all of these are the account owner's to do):

1. Create the app: name, default language English (United States), App, Free.
2. App content: privacy policy URL, ads, app access, content rating, target audience,
   data safety, financial features, government apps, news, health, account deletion URL.
   Answers are in `store/play-console-answers.md`.
3. Store listing: paste the text files, upload the icon, feature graphic and screenshots.
   Category: Finance. Contact email: required.
4. Closed testing: personal developer accounts need **12 testers opted in for 14 days in a
   row** before production access. Create a closed testing track, add testers by email list
   or Google Group, upload the AAB, and share the opt-in link.
5. After 14 days with 12 testers still opted in: Dashboard > Apply for production. Google
   asks about the test, the app and readiness; review usually takes up to 7 days.
