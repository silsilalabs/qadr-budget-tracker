#!/usr/bin/env bash
# Runs the household RLS checks, each test file on its own throwaway database.
# Uses the standard PGHOST / PGPORT / PGUSER variables, for example:
#   PGHOST=localhost PGUSER=postgres supabase/tests/run.sh
# For a test file NAME.test.sql, an optional NAME.seed.sql runs after the
# migrations up to 20261209 and before all newer ones (to test upgrades).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
mig="$here/../migrations"
log="$(mktemp)"
status=0
for test in "$here"/*.test.sql; do
  name="$(basename "$test" .test.sql)"
  db="qadr_rls_${name}_$$"
  psql -d postgres -q -c "create database $db" >/dev/null
  run() { psql -d "$db" -q -v ON_ERROR_STOP=1 -f "$1" >/dev/null 2>"$log" || { cat "$log"; return 1; }; }
  if run "$here/supabase_stub.sql" &&
     for f in "$mig"/2026120*.sql; do run "$f" || exit 1; done &&
     { [ ! -f "$here/$name.seed.sql" ] || run "$here/$name.seed.sql"; } &&
     for f in "$mig"/*.sql; do
       case "$(basename "$f")" in 2026120*) ;; *) run "$f" || exit 1 ;; esac
     done; then
    echo "== $name"
    if ! psql -d "$db" -q -v ON_ERROR_STOP=1 -f "$test" >"$log" 2>&1; then status=1; fi
    grep -E "ok:|FAILED|ERROR|PASSED" "$log" | sed -E 's/^psql:[^ ]+ NOTICE:  //' || true
  else
    status=1
  fi
  psql -d postgres -q -c "drop database if exists $db" >/dev/null
done
exit $status
