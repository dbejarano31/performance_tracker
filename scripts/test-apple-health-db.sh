#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
test_output="$(mktemp "${TMPDIR:-/tmp}/performance-health-db.XXXXXX")"
trap 'rm -f "$test_output"' EXIT
# Roll back both the provisional migration and all fixtures. No reset, Auth HTTP
# requests, real rows selected, or changes to the running dashboard schema.
{
  printf 'begin;\n'
  cat supabase/migrations/20261208090000_apple_health_ingestion.sql
  sed '/^begin;$/d; /^rollback;$/d' supabase/tests/database/apple_health.test.sql
  printf 'rollback;\n'
} | docker exec -i supabase_db_performance_tracker psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres > "$test_output"
cat "$test_output"
if rg 'not ok|Looks like you (planned|failed|ran)' "$test_output"; then exit 1; fi
