# SMS and notification access on Google Play

_Draft for you to read and submit yourself. Replace {app} with the app's name. It describes
the app as built in December 2026._

The `play` build now asks for `READ_SMS` and `RECEIVE_SMS` so it can read bank alerts the
same way the sideloaded build does. Google Play only allows those permissions for a short
list of uses after it approves a **Permissions Declaration**. The closest fit is the
exception for **SMS-based money management**. Until Google approves it, Play will reject a
release whose bundle asks for SMS.

The app also has a second, opt-in route that needs no SMS permission: it can read bank
notifications (bank SMS notifications and alerts from bank apps the person picks). That
route works in both builds and is the fallback if the declaration isn't approved.

## Order of steps

1. Check the privacy policy page at `/privacy` on the web app shows the SMS and notification section.
2. Record the demo video below and upload it (an unlisted YouTube link works).
3. Update the Data safety form with the changes listed at the end of this file.
4. Build a Play bundle with SMS (the default: **Actions → Android APK Release**, with
   **play_sms** ticked) and upload it to a testing track. Play opens the declaration form
   when it sees the SMS permissions.
5. Fill in the declaration with the answers below and submit it with that release.

To ship a Play release before the declaration is approved, run the same workflow with
**play_sms** unticked (or build locally with `./gradlew bundlePlayRelease -PplaySms=false`).
That bundle has no SMS permissions, and the notification route still works.

## Permissions Declaration answers

**Permissions:** `READ_SMS`, `RECEIVE_SMS`

**Core functionality:** SMS-based money management (pick the closest wording the form
offers; it has been listed as "SMS-based money management" in Play's exceptions).

**Describe the core functionality that needs these permissions:**

> {app} is a personal budgeting app. Banks in the UAE send a text message for every card
> purchase, transfer and salary payment, and for many customers this is the only record
> they get in real time. {app} reads those bank alerts so spending is added to the user's
> budget automatically. The user links each bank sender (for example a bank's SMS sender
> name) to one of their accounts; only messages from linked senders are read. RECEIVE_SMS
> lets a new purchase appear in the budget as soon as the alert arrives. READ_SMS lets the
> user import past bank alerts once, so a new budget starts with the month's history, and
> lets the app catch alerts it missed while the phone was off.

**Why the alternatives don't work:**

> The SMS Retriever and SMS User Consent APIs only hand over one-time codes for a single
> message the app is expecting; they can't read ongoing bank alerts or past ones. Reading
> notifications (which {app} also offers as an option) misses every alert that arrived
> before it was turned on, alerts the user already dismissed, and alerts Android hides as
> sensitive, so it can't give a complete budget on its own.

**How user data is handled:**

> Messages are read on the device. Messages from senders the user hasn't linked are
> skipped and never stored. For linked senders, only the transaction details (amount,
> date, merchant, last four card digits) are saved to the user's account. Messages that
> need the user's review sync as masked previews with card and account numbers removed.
> The app never sends SMS and never shares message content with third parties or uses it
> for advertising. Before Android's permission prompt, the app shows a screen explaining
> exactly this, and the user can decline and keep using the app.

**Is the app the default SMS handler?** No.

## Demo video shot list

Keep it under 90 seconds, recorded on a phone with the Play build installed, using made-up
or test bank alerts only (never your own messages or account numbers).

1. Open {app}, signed in to the reviewer account. Show the Home screen briefly.
2. Open More > SMS Inbox & Auto-Capture and tap **Enable** on the SMS reader card.
   Show the "Before {app} reads your SMS" screen and pause on it so each point is readable.
3. Tap **Continue**. Show Android's own SMS permission prompt and tap **Allow**.
4. Tap **Link account**, pick an account, select a bank sender from the list, and save.
5. Send a test bank alert to the phone from a second phone, using the linked sender's
   format (for example "Purchase of AED 42.50 at Example Cafe with card ending 1234").
6. Show the transaction appearing in Activity (or in the review list) with the amount and
   merchant filled in.
7. Optional: show Backfill on the link, importing past alerts from that sender.
8. Show that a message from an unlinked sender is not added.
9. Show where to turn it off: unlink the sender, and Android's App info > Permissions > SMS.

### Recording it on an emulator

The "SMS declaration video" workflow in GitHub Actions records this shot list on an Android
emulator with the Play build, with captions, and sends made-up bank SMS to it. It signs in to
the reviewer account, so set that up first:

1. In Supabase, Authentication > Users, add `reviewer@testemail.com` with a password of your
   choice and tick Auto Confirm User.
2. Run `store/reviewer-seed.sql` in the SQL editor. It fills that account with a month of
   made-up spending. Running it again resets the account.
3. Add the repository secrets `REVIEWER_EMAIL` and `REVIEWER_PASSWORD` with the same details.
4. Run the workflow from the Actions tab and download the `sms-declaration-video` artifact.
   `sms-demo-screenshots` has a still of each step, which helps if a step goes wrong.

Without the two secrets the workflow records demo mode instead, which is only for checking
the script. The same email and password go in Play Console's App access section.

## Notification access

The notification route uses Android's notification listener (`BIND_NOTIFICATION_LISTENER_SERVICE`).
Play has no separate declaration form for it today, but its User Data policy still requires
a prominent in-app disclosure and use only for the app's core feature. The app shows a
disclosure ("Read bank alerts from notifications") before it opens Android's notification
access screen, it's off until the person turns it on, and only notifications from linked
bank senders and bank apps the person picks are processed. A reviewer may still ask about
it; the answer is the same as for SMS above.

## Data safety changes

- **Messages: SMS or MMS** stays declared as collected, optional, for app functionality.
  Update its description: bank alerts from senders the user links are read on the device;
  only transaction details and masked previews of alerts that need review leave the phone.
  Alerts the user forwards or imports (Shortcut, email capture, SMS backup file) stay as
  before.
- **Financial info: Purchase history** is unchanged (transactions now also come from
  bank alerts).
- No new data types: notifications are handled the same way as SMS, and the list of
  picked bank apps stays on the phone.
