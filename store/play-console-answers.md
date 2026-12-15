# Answers for Play Console

Drafted from the code on main (December 2026) for the `play` flavor. Read each one before
you submit: they are statements you make to Google about the app. Where an answer depends
on a choice that hasn't been made yet, it says so.

## Store settings

- **App or game:** App
- **Category:** Finance
- **Free or paid:** Free
- **Contains ads:** No (there is no ad SDK in the app)
- **Tags:** Budgeting, Expense tracker, Personal finance (pick from Play's list)
- **Contact email:** required; use an address you're happy to show publicly
- **Website:** the app's site (`siteUrl` in `brand/brand.config.json`)

## Privacy policy

Use the web app's `/privacy` page (for example `https://sifr.silsilalabs.com/privacy`). It is
built from `store/privacy-policy.md` on every web deploy and needs no sign-in. Set
`contactEmail` in `brand/brand.config.json` to add the Contact section.

## App access

Choose **All or some functionality in my app is restricted**, then add one set of
instructions:

- **Name:** Reviewer account
- **Username / password:** create a separate account for Google's reviewers, with a few
  made-up transactions in it. Never give them your own account.
- **Other information:**
  > Sign in with the email and password above. Without an account, tap "Explore the demo"
  > on the sign-in screen to see every screen with sample data. The household features need
  > a second account; the demo includes a sample household under More > Household.

## Ads

No, the app does not contain ads.

## Content rating (IARC questionnaire)

- **Category:** All Other App Types
- Violence, fear, sexuality, language, controlled substances, crude humour: **No** to all
- **Gambling or simulated gambling:** No
- **Does the app allow users to interact or exchange content?** **Yes.** Members of a
  household see each other's shared expenses, notes and names. Only people you invite can
  see them; there is no public feed or chat.
- **Does the app share the user's current location with other users?** No
- **Does the app allow users to buy digital goods?** No
- **Unrestricted internet access (a web browser)?** No

Expected result: rated for everyone (Everyone / PEGI 3 / 3+), with the "Users Interact"
notice.

## Target audience and content

- **Target age groups:** 18 and over only
- **Could the app appeal to children?** No
- No content or ads aimed at children.

## Data safety

**Does the app collect or share any of the required user data types?** Yes.
**Is all user data encrypted in transit?** Yes (HTTPS to Supabase).
**Do you provide a way for users to request that their data is deleted?** Yes: in the app
(More > Settings & Backup > Delete my account) and on the account deletion web page.

**Shared with third parties:** none. Supabase stores the data on your behalf as a
service provider, which Play doesn't count as sharing. What household members see is
shared by the user's own choice, which Play also doesn't count as sharing.

**Collected** (none of it is processed ephemerally; none is used for ads or analytics):

| Data type | Required or optional | Purposes | What it is in the app |
| --- | --- | --- | --- |
| Personal info: Email address | Required | App functionality, Account management | Sign-in, household invites |
| Personal info: Name | Optional | App functionality, Account management | Display name on the profile and in a household |
| Personal info: User IDs | Required | App functionality, Account management | Account id that links your records |
| Financial info: Purchase history | Required | App functionality, Personalization | Transactions you add or import |
| Financial info: Other financial info | Required | App functionality | Account balances, budgets, goals, net worth, loans, recurring bills |
| Messages: SMS or MMS | Optional | App functionality | Bank alerts from senders the user links are read on the phone; only transaction details and masked previews of alerts that need review leave it. Also bank alert text the user forwards or imports (Shortcut/email capture, SMS backup file) |
| Photos and videos: Photos | Optional | App functionality | Profile picture and receipt photos, if you add them |
| Files and docs | Optional | App functionality | Receipt PDFs attached to a transaction |
| App activity: Other user-generated content | Optional | App functionality | Notes, category and household names, import presets |

Not collected: location, contacts, calendar, device ids, crash logs, analytics. CSV and PDF
bank statements are read on the phone; only the transactions you save leave it.

Exempt by Play's rules: unparsed SMS shapes synced between your own devices are end-to-end
encrypted (AES-256-GCM), so they aren't readable by the developer and aren't "collected".

If you later add crash reporting, analytics or opt-in model training on users' data, update
this form first.

## Financial features

Choose **My app doesn't provide any financial features.** Sifr records and plans money
but doesn't move it, lend it, hold it, trade it, monitor credit or give advice.

## Government apps

No.

## Health

No health features.

## News

Not a news app.

## Account deletion

- **Can users create an account?** Yes
- **Delete account URL:** a public page that explains how to delete the account and data
  without the app. Use the web app's `/delete-account` page, built from `store/account-deletion.md`.
- **Can users ask for some data to be deleted without deleting the account?** Yes: every
  transaction, account, category, budget and goal can be deleted in the app.

## Permissions

The Play bundle's permissions are listed in the **Android APK Release** run summary under
"Play bundle permissions". By default the `play` flavor now asks for `READ_SMS` and
`RECEIVE_SMS`, which need an approved Permissions Declaration (SMS-based money management).
The answers, demo video shot list and Data safety changes are in
`store/play-sms-declaration.md`. To release without SMS while the declaration is pending,
build with **play_sms** unticked. It asks for no location, contacts or storage access. If
that list ever shows a `FOREGROUND_SERVICE_*` type, Play asks for a foreground service
declaration.

## Things a reviewer could question

- SMS and notification reading. Both show a disclosure screen before Android's prompt,
  only process linked bank senders and picked bank apps, and are off until turned on. The
  Play build no longer points users to the sideloaded APK.
