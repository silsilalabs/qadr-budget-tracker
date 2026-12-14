# Household workspaces & personal-card attribution rollout

Household workspaces give **Me**, each **Household**, and **Everything** separate accounts, categories, and budgets:

1. Within a household workspace, household-owned items (**Owned by this household**) appear first and existing personal items shared into the household (**Shared from a personal workspace**) appear in a secondary section without quietly converting ownership, IDs, balances, or history.
2. A household owner or editor can record an unsplit household expense on a personal card using a category owned by that household. The charge stays on the card, projects only the explicitly shared fields (`date`, `payee`, `amount`, `currency`, `category_id`, `paid_by`, and optional card name if opted in) into `qadr_household_expenses`, counts once toward the household budget, is excluded from personal spending, and counts once in Everything.

## Database migrations

- `supabase/migrations/20261212001000_personal_card_household_attribution.sql`: installs `qadr_attribute_personal_expense(...)` and `qadr_create_personal_attributed_expense(...)`, extends `qadr_owned_category_capability(p_household_id)` with `can_attribute_personal_expenses`, and keeps older-client and portable JSON backup guards strict.
- `supabase/migrations/20261214000000_auto_enroll_household_workspaces.sql`: enrolled every household in the pilot.
- `supabase/migrations/20261218000800_remove_household_pilot_switches.sql`: removes the pilot switches (`qadr_owned_category_rollout`, `qadr_owned_household_allowlist` and the auto-enrol trigger). Access to household-owned categories, budgets, expense assignment and personal-card attribution now follows membership and role alone.

## Applying to Supabase

Push migrations via `supabase db push` (or run the migrations in order in the SQL Editor). No per-household SQL is needed for existing or future households.

Run the SQL authorization test suite against disposable Postgres:

```bash
PGHOST=<host> PGPORT=<port> PGUSER=postgres supabase/tests/run.sh
```

## Compatibility & explicit boundaries

- **Older clients**: Legacy table RLS continues hiding `household_owned` categories and budgets. `qadr_protect_owned_category_link()` rejects direct REST/older-client updates that change `category_id`, `share_household_id`, `share_amount`, or `account_id` on an attributed row, and blocks bulk updates (`qadr_bulk_update_transactions`) from clearing or overwriting owned category links.
- **Portable JSON backups**: Both `qadr_can_roundtrip_portable_backup()` (server) and `createBackup()` (client) refuse legacy JSON export when any transaction references a household-owned category, preventing silent loss of attribution links on restore.
- **Split transactions**: Untouched and explicitly disabled in the UI when a household-owned category is selected, and rejected server-side (`splits <> '[]'::jsonb`). Users can save as a single expense or pick a personal category to split.
- **Bulk imports (CSV / SMS / PDF) & bulk edit**: Untouched for household-owned categories; imported transactions continue using personal/legacy categories and can be attributed individually afterward.
- **Unchanged domains**: Net Worth calculations, asset records, loan payoff, and recurring schedules are untouched.

## Pausing

There is no longer a pilot switch to pause household workspaces. To stop writes for everyone, revoke execute on the owned-item RPCs; to stop one household, its owner can remove its members or delete it.

Even after leaving a household, the personal card owner can still remove household attribution (`p_household_id => null`) via `qadr_attribute_personal_expense` to move their expense cleanly back to their personal workspace.
