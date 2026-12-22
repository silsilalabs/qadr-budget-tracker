# Offline use and sync

The app keeps a copy of the signed-in person's workspace on the device, in
IndexedDB (in the browser, and inside the Android app's WebView). Code lives in
`src/offline/`.

## What happens when

- **First sign-in on a device** downloads the core workspace once: accounts,
  categories, transactions, budgets, rules and settings.
- **Every later open** shows the device copy straight away, then asks the server
  only for rows whose `updated` time is newer than the last one seen (with a
  two-minute overlap), plus tombstones of rows deleted since.
- **Saving while offline** (or while earlier changes are still waiting) puts
  the change in an outbox. Adds get their id on the device, so they can be
  edited or deleted before they ever reach the server. The outbox is sent in
  order as soon as the connection is back, on resume, and every minute while
  anything waits.
- **Clashes.** A queued edit is compared field by field with the server row.
  If the other device changed different fields, both edits are kept. If both
  changed the same field to different values, or one side deleted the row,
  the change waits in the banner's **Review** list with *Keep mine* and *Keep
  other device's*. Changes the server refuses are listed there too, with *Try
  again* and *Discard change*.
- **Other reads** (households, alerts, Net Worth, recurring, goals) keep their
  last answer, so those pages still open offline. Their first read in a session
  answers from the device and checks the server behind it.
- **Other writes** (imports, bulk edits, household actions, goals, Net Worth)
  still need a connection, as before. After one, the device copy fetches what
  changed.
- **Signing out** deletes the device copy, unless changes are still waiting to
  be sent; those stay until the same person signs in again.
- The saved sign-in lets the app open with no connection. The real session is
  checked again once the device is back online.

## Server side

`supabase/migrations/20261228000100_offline_sync.sql` adds indexes on `updated`
and the `qadr_sync_tombstones` table, filled by a delete trigger on the synced
tables. A tombstone holds only the table, row id, time, owner and the
households that could see the row; RLS shows it to the owner and those
households' members. Tombstones older than 90 days are pruned.

Without that migration the app still works: deletions and rows newly shared
with you are found by comparing ids with the server on each sync. Once a day
(and whenever a new account appears) the device compares ids anyway, to catch
rows that became visible through a household.

## Web app files

`vite.config.ts` writes `precache.json`, the list of built files, and the
service worker caches all of them on install. The page itself is still
network-first, but falls back to the saved copy after 3.5 seconds.

## Tests

- `tests/offlineSync.test.ts`: the sync engine against a fake server.
- `e2e/offline-sync.spec.ts`: the real app with a fake backend: add offline,
  reopen offline, reconnect and sync, and settle a clash.
- `supabase/tests/offline_sync.test.sql`: tombstone RLS.
