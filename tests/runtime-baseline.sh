#!/usr/bin/env bash
# Run on the disposable PostgreSQL service after bootstrap, before starting the Worker.
set -euo pipefail
adminURL="${FUNCTION_OWNER_DATABASE_URL%/*}/postgres"
target=life_ustc_test_roles
targetURL="${FUNCTION_OWNER_DATABASE_URL%/*}/$target"
check=prisma/roles/runtime-baseline.sql
expected=$(PGOPTIONS='-c default_transaction_read_only=on' psql -Xq "$FUNCTION_OWNER_DATABASE_URL" -f "$check")

createdb --maintenance-db="$adminURL" --template=life_ustc_test "$target"
trap 'dropdb --maintenance-db="$adminURL" "$target"' EXIT

baseline() {
  psql -Xq "$targetURL" -f "$check" -v repair_as=postgres "$@"
}
reject() {
  local message=$1 result
  shift
  if result=$(baseline "$@" 2>&1); then
    echo 'Expected a rejected baseline check' >&2
    exit 1
  fi
  grep -Fq "$message" <<< "$result" || { echo "$result" >&2; exit 1; }
}

# PostgreSQL copies the schema but not the database ACL from the template.
baseline -v expected="$expected" -v repair_database="$target"
PGOPTIONS='-c default_transaction_read_only=on' baseline -v expected="$expected"
psql -Xq -v ON_ERROR_STOP=1 "$targetURL" <<'SQL'
REVOKE SELECT ON public."Course" FROM life_ustc_runtime;
GRANT DELETE ON public."Teacher" TO life_ustc_runtime;
ALTER POLICY "UserAssistant_owner_isolation" ON public."UserAssistant" TO PUBLIC;
SQL

before=$(baseline)
PGOPTIONS='-c default_transaction_read_only=on' reject 'mismatch in policy, table' -v expected="$expected"
reject 'requires a reference' -v repair_database="$target"
reject 'Wrong target' -v expected="$expected" -v repair_database=wrong_name
reject 'Wrong repair login' -v expected="$expected" -v repair_database="$target" -v repair_as=other
reject 'Runtime baseline check failed' -v expected='{}' -v repair_database="$target"
# Even the failed post-repair comparison must leave all changes uncommitted.
test "$(baseline)" = "$before"
for _ in 1 2; do
  baseline -v expected="$expected" -v repair_database="$target"
  baseline -v expected="$expected"
done
