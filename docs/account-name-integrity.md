# Scoped account names

Qadr compares names after trimming Unicode whitespace, normalizing to NFC, and lowercasing with Unicode's locale-independent casing. A personal account belongs to its owner even when shared into a household. A joint account belongs to the household, not its creator. The same name is allowed in different scopes.

The Supabase migration `20261212000700_account_name_integrity.sql` initializes a private claim table atomically. It does not rename, merge, delete, or rewrite any account or transaction. Legacy duplicate accounts can still be edited if their normalized names and scopes stay unchanged. A new account, rename, or ownership move must claim a free name in its destination. A Give, Return, or household dissolution with a collision fails without changing data. Rename one of the conflicting accounts explicitly before retrying. Ordinary sharing and unsharing do not change ownership.

## Rollout

- Apply after the household accounts migration on a UTF-8 PostgreSQL instance with the standard `und-x-icu` collation (Supabase's ICU-enabled build). The migration takes a short lock that blocks account writes, not normal reads. Run at a low-traffic time. Seeding reads account names into a private SHA-256 claim table without exposing them through the API.
- The app-side restore preflight works before or after the SQL. Existing clients without the app guard still get the database constraint once it is applied. No new APK is required for database enforcement.
- File exports remain readable and unchanged. Portable personal restore will never match a joint or peer-owned account by name. It stops before writes if the backup contains a household-owned account or an account shared with a household, multiple identified source owners, or an ambiguous/same-scope name conflict. This does not recreate household membership or reassign joint history.
- If the guard must be removed, stop account writes for the brief rollback and remove only the two new triggers and their private schema in the same transaction. Do not touch account or transaction rows. Do not refresh collation versions or upgrade the ICU data without rebuilding the internal claims from the actual accounts; rerunning this migration does that under the account write lock.
