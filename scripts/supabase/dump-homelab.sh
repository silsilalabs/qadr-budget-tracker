#!/usr/bin/env bash
# Dump the self-hosted (homelab) Qadr Supabase so it can be restored into Supabase Cloud.
# Read-only on the source: it only runs pg_dump and copies files.
#
# Usage (on a machine that can reach the homelab database):
#   SOURCE_DB_URL='postgresql://postgres:<password>@<host>:5432/postgres' ./scripts/supabase/dump-homelab.sh [out-dir]
# or, on the homelab host itself with the standard docker compose stack:
#   DB_CONTAINER=supabase-db ./scripts/supabase/dump-homelab.sh [out-dir]
#
# By default only the schema is dumped (Qadr Cloud starts with empty data).
# Set WITH_DATA=1 to also dump auth users, public data and storage object rows.
#
# Optional: FUNCTIONS_DIR=/path/to/supabase/docker/volumes/functions to copy Edge Function sources,
#           STORAGE_DIR=/path/to/supabase/docker/volumes/storage to copy receipt files.
set -euo pipefail

OUT="${1:-qadr-homelab-dump-$(date +%Y%m%d-%H%M%S)}"
mkdir -p "$OUT"

run_pg_dump() {
  if [[ -n "${DB_CONTAINER:-}" ]]; then
    docker exec -i "$DB_CONTAINER" pg_dump -U postgres -d postgres "$@"
  else
    : "${SOURCE_DB_URL:?Set SOURCE_DB_URL or DB_CONTAINER}"
    pg_dump "$SOURCE_DB_URL" "$@"
  fi
}

echo "1/4 public schema (tables, RLS, triggers, functions)"
run_pg_dump --schema-only --schema=public --no-owner --no-privileges > "$OUT/schema_public.sql"

echo "2/4 storage policies and buckets"
run_pg_dump --schema-only --schema=storage --no-owner --no-privileges > "$OUT/schema_storage.sql"
run_pg_dump --data-only --table=storage.buckets --column-inserts > "$OUT/storage_buckets.sql"

if [[ "${WITH_DATA:-0}" == "1" ]]; then
  echo "3/4 data: auth users/identities/MFA, public tables, storage object rows"
  run_pg_dump --data-only --column-inserts \
    --table=auth.users --table=auth.identities --table=auth.mfa_factors \
    > "$OUT/data_auth.sql"
  run_pg_dump --data-only --schema=public --column-inserts --disable-triggers > "$OUT/data_public.sql"
  run_pg_dump --data-only --table=storage.objects --column-inserts > "$OUT/data_storage_objects.sql"
else
  echo "3/4 data skipped (set WITH_DATA=1 to include it)"
fi

echo "4/4 Edge Functions and receipt files"
[[ -n "${FUNCTIONS_DIR:-}" ]] && cp -r "$FUNCTIONS_DIR" "$OUT/functions"
[[ -n "${STORAGE_DIR:-}" ]] && cp -r "$STORAGE_DIR" "$OUT/storage_files"

if [[ "${WITH_DATA:-0}" == "1" ]]; then
  echo "Row counts for the check after restore:"
  grep -oE '^INSERT INTO public\.[a-z_]+' "$OUT/data_public.sql" | sort | uniq -c | tee "$OUT/row_counts.txt"
fi

echo "Done: $OUT  (with WITH_DATA=1 it holds personal financial data and password hashes; keep it private, never commit it)"
