# Supabase backend: what the Qadr client expects

The web app (`https://qadr.silsilalabs.com`), the Android app and the Android background SMS workers all talk to Supabase
when `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (or `VITE_SUPABASE_ANON_KEY`) are set (with `VITE_BACKEND=supabase` or omitted). This file lists everything the client code
calls, so the database, policies and functions match. The schema that
implements it is `supabase/migrations/20261207000000_baseline.sql`.

Client code: `src/supabaseBackend.ts` (web + app UI), `android/app/src/main/java/com/silsilalabs/qadr/sms/BackgroundSyncClient.kt` (background SMS sync).

## Build settings

| Variable | Value |
| --- | --- |
| `VITE_BACKEND` | `supabase` (auto-selected when Supabase vars are set and `VITE_POCKETBASE_URL` is unset) |
| `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` (or `VITE_SUPABASE_ANON_KEY`) | the project's publishable key |
| `VITE_CAPTURE_WEBHOOK_URL` | optional override for the inbound-capture URL shown in Settings |

Set them in Vercel for the web app and as GitHub Actions variables for the Android APK
(`.github/workflows/android-release.yml` passes them to the build).

## Auth settings

- Email/password sign-up with email confirmation, password recovery and email change.
- Google provider (enabled on Supabase Cloud; the sign-in button activates when `/auth/v1/settings` reports `external.google`).
- TOTP MFA enabled (the app enrolls, challenges and unenrolls TOTP factors).
- PKCE flow. **Site URL** should be `https://qadr.silsilalabs.com`, and **Redirect URLs allow-list must include**:
  - `https://qadr.silsilalabs.com/**` (the web app origin),
  - `sifr://auth-callback` (the Android app; Google sign-in and email links open the app through it),
  - `qadr://auth-callback` (older Android builds made before the switch to `sifr://`).
- Refresh-token rotation stays on with the default reuse interval (10 s). The Android app and
  its background workers share one session (see below); the reuse interval absorbs the rare
  case where both refresh at the same moment.

## Tables

All tables live in `public`, are named `qadr_<name>`, have RLS enabled, and are scoped to
the signed-in user (`user_id = auth.uid()`), except where household sharing widens reads
(accounts, categories and budgets with a `household_id` the user is an active member of).

The client:

- reads every row it is allowed to see (`select *`, ordered by `id`, 500 per page), so RLS is the
  only thing that keeps users apart;
- sends `user_id` on insert and never on update, so policies need `WITH CHECK (user_id = auth.uid())`
  on insert and must stop `user_id` from changing on update;
- sends `NULL` (never `""`) for empty foreign keys, dates and optional text;
- generates the `id` itself for rows the Android workers create, so `id` must be `uuid` with
  `default gen_random_uuid()` **and** accept a client-supplied value. A duplicate id must fail with
  a unique violation (HTTP 409); the workers treat that as "already saved" when replaying a queued write.

Each table also needs `user_id uuid not null references auth.users on delete cascade` and
`created`/`updated` timestamps. Fields the client reads and writes, taken from the TypeScript types:

| Table | Fields |
| --- | --- |
| `qadr_accounts` | `id`: string, `name`: string, `type`: AccountType, `opening_balance`: number, `opening_date`: string, `color`: string, `emoji?`: string, `currency`: string (not null, default `'AED'`, `^[A-Z]{3}$`), `credit_limit?`: number, `statement_day?`: number, `payment_due_day?`: number, `apr_bps?`: number, `minimum_payment?`: number, `household_id?`: string, `household_owned?`: boolean (household owns it; needs `household_id`), `share_name_with_household?`: boolean (show its name on shared expenses) |
| `qadr_categories` | `id`: string, `household_id?`: string, `user_id?`: string, `name`: string, `description`: string, `color`: string, `emoji?`: string, `share_mode?`: `"never" \| "ask" \| "always"`, `share_household_id?`: string, `share_percent?`: number (1-100), `share_account_ids?`: string[] |
| `qadr_transactions` | `id`: string, `type`: Kind, `amount`: number (account currency minor units), `to_amount?`: number (destination account currency minor units for cross-currency transfers), `account_id`: string, `to_account_id`: string, `category_id`: string, `date`: string, `payee`: string, `notes`: string, `tags?`: string[], `splits?`: TransactionSplit[], `receipt?`: string, `original_amount`: number (merchant-charged minor units), `original_currency`: string (ISO 4217 uppercase), `fx_rate?`: numeric(20,10), `fx_rate_date?`: date, `fx_source?`: `"same_currency" \| "bank_sms" \| "api_estimate" \| "user_confirmed" \| "statement_match" \| "manual_rate"`, `fx_status`: `"exact" \| "estimated"` (default `'exact'`), `share_household_id?`: string, `share_amount?`: number (the shared part; only sent when set or cleared), `share_opt_out?`: boolean (true when "Just me" was picked on an expense in an "always share" category) |
| `qadr_recurring` | `id`: string, `name`: string, `type`: RecurringKind, `amount`: number, `currency?`: string (ISO 4217, defaults to account currency), `amount_type`: RecurringAmountType, `account_id`: string, `category_id`: string, `frequency`: RecurringFrequency, `start_date`: string, `end_date`: string, `status`: RecurringStatus, `notes`: string |
| `qadr_recurring_occurrences` | `id`: string, `recurring_id`: string, `occurrence_date`: string, `transaction_id`: string, `match_source?`: OccurrenceMatchSource, `match_reason?`: string |
| `qadr_recurring_prefs` | `id`: string, `auto_detect`: AutoDetectSetting, `auto_match`: AutoMatchSetting, `dismissed_keys`: string[] |
| `qadr_user_settings` | `id`: string, `user_id`: uuid (unique, owner-only RLS), `reporting_currency`: string (default `'AED'`, `^[A-Z]{3}$`), `confirm_foreign_mode`: `"always" \| "above_threshold" \| "never"` (default `'always'`), `confirm_foreign_threshold`: bigint (default `5000`) |
| `qadr_fx_rates` | Shared public FX cache (no `user_id`, RLS enabled: `SELECT` for `authenticated`, write only via Edge Function `service_role`): `base`: string, `quote`: string, `rate_date`: date, `rate`: numeric(20,10), `provider`: string, `fetched_at`: timestamptz, primary key `(base, quote, rate_date)` |
| `qadr_csv_presets` | `id`: string, `name`: string, `name_key`: string, `config`: unknown |
| `qadr_budgets` | `id`: string, `category_id`: string, `amount`: number (reporting currency minor units), `start_month`: string, `end_month`: string, `household_id?`: string |
| `qadr_goals` | `id`: string, `name`: string, `target_amount`: number, `current_amount`: number, `target_date`: string, `account_id`: string, `color`: string, `emoji?`: string, `kind`: GoalKind, `status`: GoalStatus, `notes`: string |
| `qadr_goal_contributions` | `id`: string, `goal_id`: string, `amount`: number, `date`: string, `transaction_id`: string, `notes`: string |
| `qadr_ml_settings` | `id`: string, `learn_consent`: boolean, `share_consent?`: boolean, `consent_version`: string, `consent_at`: string, `category_map`: unknown |
| `qadr_ml_examples` | `id`: string, `merchant_text`: string, `payee`: string, `amount`: number, `category_id`: string, `source`: "manual" \| "sms" \| "csv", `model_version`: string, `suggested_category`: string, `accepted`: boolean, `created?`: string |
| `qadr_rules` | `id`: string, `name`: string, `enabled`: boolean, `priority`: number, `match_field`: RuleMatchField, `match_type`: RuleMatchType, `pattern`: string, `min_amount?`: number, `max_amount?`: number, `set_category_id?`: string, `add_tags?`: string[], `set_payee?`: string |
| `qadr_notification_prefs` | `id`: string, `email_enabled`: boolean, `upcoming_bill_enabled`: boolean, `upcoming_bill_days`: number, `overdue_enabled`: boolean, `budget_80_enabled`: boolean, `budget_100_enabled`: boolean, `weekly_digest_enabled`: boolean, `digest_day`: DigestDay, `timezone`: string, `channels?`: Record<string, boolean> |
| `qadr_notification_log` | `id`: string, `dedup_key`: string, `channel`: string, `event_type`: string, `period_key`: string, `subject?`: string, `sent_at?`: string |
| `qadr_capture_tokens` | `id`: string, `token_preview`: string, `enabled`: boolean, `default_account_id`: string |
| `qadr_api_keys` | `id`: uuid, `name`: string, `key_preview`: string, `scopes`: string[], `access`: `"read" \| "add" \| "edit"`, `expires_at?`, `last_used_at?`, `created_at`; owner-only `SELECT` and `DELETE`, `key_hash` is never readable, rows only come from `qadr_create_api_key` |
| `qadr_captured_alerts` | `id`: string, `source`: CaptureAlertSource, `subject`: string, `raw_text`: string (always `""` for `sms_native`), `parsed_type`: CaptureAlertType, `parsed_amount`: number, `parsed_date`: string, `parsed_payee`: string, `parsed_notes`: string, `account_hint`: string, `status`: CaptureAlertStatus, `created_at_iso`: string, `account_id?`: string, `suggested_category_id?`: string, `confidence?`: number, `top_suggestions?`: CaptureCategorySuggestion[], `sms_sender?`: string, `card_last4?`: string, `parsed_currency?`: string, `parsed_original_amount?`: number, `parsed_fx_rate?`: number, `parsed_fx_rate_date?`: date, `parsed_fx_source?`: string, `parsed_fx_status?`: string, `warnings?`: string[], `sms_hash?`: string (unique per user when non-empty for idempotent bulk staging), `batch_id?`: string, `merchant_key?`: string, `txn_type?`: string |
| `qadr_learned_templates` | Owner-only RLS cross-device sync of wording-only learned SMS formats (zero user amounts, merchants, or card digits): `id`: string, `template_version`: number, `sender_norm`: string, `skeleton_hash`: string, `pattern`: jsonb, `field_map`: jsonb, `direction`: `"debit" \| "credit"`, `txn_type`: string, `bank_id?`: string, `created_at`: timestamptz, `hits`: number, `last_hit_at?`: timestamptz |
| `qadr_encrypted_sms_clusters` | Owner-only RLS opt-in E2E-encrypted (`AES-256-GCM`) unparsed SMS format clusters (ciphertext only; keys never leave user devices): `id`: uuid, `cluster_hash`: string, `sender_norm`: string, `message_count`: number, `salt_b64`: string, `iv_b64`: string, `ciphertext_b64`: string, `created_at`: timestamptz, `expires_at`: timestamptz (default +7 days) |
| `qadr_net_worth_items` | `id`: string, `name`: string, `kind`: NetWorthKind, `category`: NetWorthCategory, `current_value`: number, `as_of_date`: string, `notes`: string, `color`: string, `emoji?`: string |
| `qadr_net_worth_snapshots` | `id`: string, `item_id`: string, `value`: number, `date`: string, `notes`: string, `revision?`: number |
| `qadr_push_subscriptions` | `id`: string, `endpoint`: string, `p256dh`: string, `auth`: string, `user_agent?`: string, `created_at_iso?`: string |
| `qadr_households` | `id`: string, `name`: string, `owner_id`: string \| null (creator only; roles live on members) |
| `qadr_household_members` | `id`: string, `household_id`: string, `user_id`: string, `role`: HouseholdRole, `status`: HouseholdMemberStatus, `invite_code?`: string, `member_email?`: string, `invited_by?`: string, `invite_expires_at?`: string, `invite_email?`: string, `joined_at?`: string |

Server-side rules that PocketBase enforces today with hooks in `pocketbase/pb_migrations`
and must become triggers or RPC logic:

- deleting a transaction clears its recurring occurrences and goal contributions;
- deleting an account or category is refused while transactions use it, and clears budgets/recurring links;
- deleting a goal, recurring schedule or net-worth item removes its contributions, occurrences or snapshots;
- the recurring type guard on transactions;
- household insert/update guards on accounts, budgets and members (a user can't add themselves to a household they weren't invited to, or make themselves owner);
- `balance_as_of` on accounts;
- idempotency for the `operation_key` RPCs (PocketBase uses `qadr_operations`).

Shared expenses (read-only for the client; written by triggers and `qadr_household_settle`):

| Table | Fields |
| --- | --- |
| `qadr_household_expenses` | `id`, `household_id`, `paid_by`, `transaction_id`, `date`, `payee`, `amount` (shared part), `currency`, `category_id` (household categories only), `note`, `paid_from_account_id?`, `paid_from_label?`, `status` (`open`/`void`) |
| `qadr_household_expense_shares` | `id`, `expense_id`, `household_id`, `user_id` (null: deleted login), `amount`; one row per person per shared expense, written by the server when the expense is shared (members at that moment, weighted by `split`) and rescaled when its amount changes; read-only to clients |
| `qadr_household_settlements` | `id`, `household_id`, `created_by`, `from_user` (null: the household paid), `to_user`, `for_account_id?`, `amount`, `currency`, `date`, `transaction_id?`, `note`; the creator can delete it |
| `qadr_household_departures` | `id`, `household_id`, `user_id`, `member_email`, `role`, `reason` (`left`/`removed`), `currency`, `total`, `by_currency`, `missing`, `left_at`; written by leave/remove with the position at that moment; members and the person who left can read it |
| `qadr_household_delete_requests` | `household_id`, `user_id`, `created`; owners' asks to delete the household, read-only to members |
| `qadr_household_activity` | `id`, `household_id`, `actor_id`, `kind` (`expense_shared`, `settled`, `member_joined`, `member_left`, `member_removed`, `role_changed`), `subject_id`, `details`, `created`; members read it, nobody writes it (triggers do). Read the latest 30 with `household_id=eq.<id>&order=created.desc&limit=30` |

`qadr_households` also has `currency`, `settle_mode` (`reimburse`/`split`) and `split` (weights by user id).

## RPCs (`/rest/v1/rpc/...`)

| Function | Arguments | Returns |
| --- | --- | --- |
| `qadr_household_invite` | `household_id`, `role` (`owner`/`editor`/`viewer`), `invite_email?` | household member (pending, 7-day `invite_expires_at`) |
| `qadr_household_set_role` | `member_id`, `role` | household member (owners only; refuses to leave no owner) |
| `qadr_household_leave` | `household_id`, `successor_member_id?`, `keep_balance?` | `{ deleted }` (last owner must name a successor while others remain; refuses while you owe or are owed money unless `keep_balance`) |
| `qadr_household_remove_member` | `member_id`, `keep_balance?` | nothing (owners only; also revokes pending invites; refuses while the member has an open balance unless `keep_balance`) |
| `qadr_household_delete` | `household_id`, `confirm_name` | `{ deleted, waiting_for? }` (owners; the household's name typed out; with several owners every owner must ask within 7 days; a plain delete is refused while others are members) |
| `qadr_household_cancel_delete` | `household_id` | nothing (withdraws your own ask) |
| `qadr_household_join` | `code` | `{ household, member }` |
| `qadr_share_account` | `account_id`, `household_id` | account (not for household-owned accounts) |
| `qadr_account_give_to_household` | `account_id` | account (`household_owned: true`; only the person who shared it) |
| `qadr_account_return_to_member` | `account_id`, `member_id` | account (household owners only) |
| `qadr_household_settle` | `household_id`, `amount`, `to_user?`, `from_user?`, `for_account_id?`, `from_account_id?`, `to_account_id?`, `settle_date?`, `note?`, `currency?` | settlement (owners and editors; in split mode `from_user` is you unless an owner records it for someone else with a `note`; `for_account_id` must be a household account or one that paid a shared expense here; `currency` must be the household's or one its expenses use; with both accounts it also records the transfer, between your own and household-owned accounts) |
| `qadr_household_delete_settlement` | `settlement_id`, `remove_transfer?` | nothing (the creator only; the transfer it recorded stays unless `remove_transfer`) |
| `qadr_household_balances` | `p_household_id` | jsonb `{household_id, currency, mode, people:[{user_id, active, total, missing[], by_currency{}}], debts:[{from,to,amount,currency}]}`; totals in the household currency using the latest stored rate on or before today (members only) |
| `qadr_household_set_expense_shares` | `p_expense_id`, `p_people?` (uuid[]), `p_amounts?` (`{user id: minor units}`) | the expense's new parts. Only the payer or an owner; people must be active members or the payer; amounts must add up to the expense; neither resets to the household's usual split |
| `qadr_share_budget` | `budget_id`, `household_id` | budget |
| `qadr_contribute_goal` | `goal_id`, `payload` | `{ goal, contribution, transaction }` |
| `qadr_remove_goal_contribution` | `contribution_id` | goal |
| `qadr_import_captured_alert` | `alert_id`, `transaction` | transaction |
| `qadr_save_net_worth_item` | `draft`, `item_id`, `operation_key` | `{ item, snapshots }` |
| `qadr_save_net_worth_valuation` | `item_id`, `value`, `date`, `notes`, `operation_key` | `{ item, snapshots }` |
| `qadr_delete_net_worth_snapshot` | `snapshot_id` | `{ item, snapshots }` |
| `qadr_rotate_capture_token` | none | `{ id, token, token_preview, enabled, default_account_id }` |
| `qadr_create_api_key` | `p_name`, `p_scopes`, `p_expires_days?`, `p_access?` | `{ id, key, name, key_preview, scopes, access, expires_at, last_used_at, created_at }`; `key` is returned this once |
| `qadr_update_transactions` | `rows` | transactions |
| `qadr_delete_account` | none | nothing; deletes the auth user, all `qadr_*` rows and the user's receipt files |

`qadr_import_captured_alert` must set `user_id` from `auth.uid()`, only import an alert that is
still `pending`, and be safe to call twice (the Android workers retry it after network errors).

## Edge Functions

| Function | Auth | Purpose |
| --- | --- | --- |
| `notify-test` | user JWT | send a test notification email, returns `{ ok, message }` |
| `push-test` | user JWT | send a test Web Push, returns `{ ok, message }` |
| `inbound-capture` | capture token in the body | email/Shortcut/Tasker alerts into `qadr_captured_alerts` |
| `fx-rate` | user JWT | lookup/cache historical FX rate for `{ from, to, date }` (never accepts amounts, merchants, accounts, or user data); reads/writes `qadr_fx_rates` via service role and returns `{ rate, rate_date, provider }` |
| `zewar-link` | user JWT | Connect Zewar: `{ action: "status" \| "connect" \| "attach" \| "move" \| "hide" \| "disconnect" }`. Trades Zewar's one-time code for a link token, keeps the token in `qadr_zewar_links` (service role only, never returned), and returns Zewar's jewellery totals by metal and purity for the app to value, plus `shares` and each shared investment and property already valued in AED fils (`investments`). `hide { ids }` keeps Zewar lines removed in the app away. Items made for those lines carry `qadr_net_worth_items.zewar_id` |
| `api` | API key (`Authorization: Bearer sfk_...`) | API for a person's own programs, see [api.md](api.md). Reads, and adds or edits transactions, through the `qadr_api_*` functions, which only the service role can call |

## Storage

Private bucket `receipts`, object key `<transaction_id>/<filename>`. Policies must check that the
transaction in the first path segment belongs to `auth.uid()` (the path has no user id in it).
Deleting a transaction or the account should also delete its receipt objects; the client only
removes them when a receipt is explicitly removed from a transaction.

## Android background SMS sync

The Android app keeps the supabase-js session in the Android Keystore
(`SecureAuthStore.kt`, storage key `qadr-supabase-auth`) instead of `localStorage`. The
background workers read the same session, refresh it through
`POST /auth/v1/token?grant_type=refresh_token` when it expires within 45 seconds, and write the
rotated tokens back; the app picks them up on its next request or when it resumes. So SMS capture
keeps working after the app is closed, as long as the refresh token is valid.

Requests the workers send (all with `apikey` and `Authorization: Bearer <access token>`):

| What | Request |
| --- | --- |
| Auto-added transaction | `POST /rest/v1/qadr_transactions` (`Prefer: return=minimal`), client uuid `id`, `user_id`, `type`, `amount`, `date`, `account_id`, `to_account_id`, `category_id`, `payee`, `notes`, `tags`, `splits`, `original_currency`, `original_amount`, `fx_rate`, `fx_rate_date`, `fx_source`, `fx_status` |
| Confirm foreign amount from notification | `PATCH /rest/v1/qadr_transactions?id=eq.<id>` with `{ amount, fx_rate, fx_source: "user_confirmed", fx_status: "exact" }` (queued offline on network errors) |
| FX rate lookup | `POST /functions/v1/fx-rate` with `{ from, to, date }` only (never SMS text, merchant, amount, or account) |
| Undo from the notification | `DELETE /rest/v1/qadr_transactions?id=eq.<id>` |
| Low-confidence draft | `POST /rest/v1/qadr_captured_alerts`, client uuid `id`, `source = "sms_native"`, masked `raw_text`, parsed fields (including foreign-currency fields), `sms_sender`, `card_last4`, `confidence`, `top_suggestions` |
| Categorize from the notification | `POST /rest/v1/rpc/qadr_import_captured_alert` with `{ alert_id, transaction }` |
| Dismiss from the notification | `PATCH /rest/v1/qadr_captured_alerts?id=eq.<id>` with `{ status }` |
| Consented learning example | `POST /rest/v1/qadr_ml_examples` (only when the user turned learning on) |

Raw SMS text never leaves the phone; drafts carry the masked preview only.

A 401 makes the worker refresh once and retry; a refused refresh means the user must open the
app and sign in again. A 403 (RLS refusal) is treated as permanent and the queued write is dropped.
