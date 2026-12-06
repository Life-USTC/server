#!/usr/bin/env bash
set -euo pipefail
: "${FUNCTION_OWNER_DATABASE_URL:?}"
: "${DATABASE_URL:?}"
: "${TEST_DATABASE_TEMPLATE:?}"
# The job owns its PostgreSQL service. Keep destructive probes in a private DB.
database="test_permissions_${RANDOM}_${RANDOM}"
owner_url="${FUNCTION_OWNER_DATABASE_URL%/*}/$database"
app_url="${DATABASE_URL%/*}/$database"
failure_log=$(mktemp)
trap 'rm -f "$failure_log"; psql "$FUNCTION_OWNER_DATABASE_URL" -Xq --set=ON_ERROR_STOP=1 --command="DROP DATABASE IF EXISTS \"$database\" WITH (FORCE)"' EXIT
psql "$FUNCTION_OWNER_DATABASE_URL" -Xq --set=ON_ERROR_STOP=1 \
  --command="CREATE DATABASE \"$database\" TEMPLATE \"$TEST_DATABASE_TEMPLATE\""
# Database-level ACLs are not inherited from PostgreSQL templates.
psql "$owner_url" -Xq --set=ON_ERROR_STOP=1 --single-transaction \
  --file=tests/integration/fixtures/rls-runtime-bootstrap.sql
psql "$owner_url" -Xq --set=ON_ERROR_STOP=1 <<'SQL'
CREATE TABLE "RuntimeGrantProbe" (id serial PRIMARY KEY, secret text);
CREATE VIEW "RuntimeGrantProbeView" AS SELECT secret FROM "RuntimeGrantProbe";
GRANT SELECT (secret) ON "RuntimeGrantProbe" TO life_ustc_runtime;
SQL
psql "$owner_url" -Xq --set=ON_ERROR_STOP=1 --single-transaction \
  --file=tests/integration/fixtures/rls-runtime-bootstrap.sql
test "$(psql "$app_url" -XqAt --set=ON_ERROR_STOP=1 --command="
  SELECT has_table_privilege(current_user, '\"RuntimeGrantProbe\"', 'SELECT')
    OR has_table_privilege(current_user, '\"RuntimeGrantProbeView\"', 'SELECT')
    OR has_column_privilege(current_user, '\"RuntimeGrantProbe\"', 'secret', 'SELECT')
    OR has_sequence_privilege(current_user, '\"RuntimeGrantProbe_id_seq\"', 'USAGE');")" = f
for query in 'SELECT secret FROM "RuntimeGrantProbe"' 'SELECT secret FROM "RuntimeGrantProbeView"' 'SELECT nextval('\''"RuntimeGrantProbe_id_seq"'\'')'; do
  if psql "$app_url" -Xq --set=ON_ERROR_STOP=1 --command="$query"; then
    echo 'Runtime unexpectedly accessed an unlisted relation' >&2; exit 1
  fi
done
table_privileges=$(psql "$app_url" -XqAt --file=tests/integration/fixtures/app-runtime-table-privileges.sql)
column_privileges=$(psql "$app_url" -XqAt --file=tests/integration/fixtures/app-runtime-column-privileges.sql)
sequence_privileges=$(psql "$app_url" -XqAt --file=tests/integration/fixtures/app-runtime-sequence-privileges.sql)
function_privileges=$(psql "$app_url" -XqAt --file=tests/integration/fixtures/app-runtime-function-privileges.sql | paste -sd, -)
verify_runtime() {
  psql "$app_url" -Xq --set=ON_ERROR_STOP=1 \
    --set=expected_role=life_ustc_runtime --set=expected_schema_privileges=public:USAGE \
    --set="expected_table_privileges=$table_privileges" \
    --set="expected_column_privileges=$column_privileges" \
    --set="expected_sequence_privileges=$sequence_privileges" \
    --set="expected_function_privileges=$function_privileges" \
    --file=prisma/roles/verify-app-runtime.sql
}
reject_runtime() {
  if verify_runtime > "$failure_log" 2>&1; then
    echo 'Permission preflight accepted a broken runtime contract' >&2
    exit 1
  fi
  grep -q 'app runtime RLS preflight failed' "$failure_log"
}
verify_runtime
for table in Comment Description DescriptionEdit Homework CommentAttachment User; do
  psql "$owner_url" -Xq --set=ON_ERROR_STOP=1 --command="ALTER TABLE \"$table\" DISABLE ROW LEVEL SECURITY"
  reject_runtime
  psql "$owner_url" -Xq --set=ON_ERROR_STOP=1 --command="ALTER TABLE \"$table\" ENABLE ROW LEVEL SECURITY"
done
psql "$owner_url" -Xq --set=ON_ERROR_STOP=1 --command='ALTER TABLE "User" NO FORCE ROW LEVEL SECURITY'
reject_runtime
psql "$owner_url" -Xq --set=ON_ERROR_STOP=1 --command='ALTER TABLE "User" FORCE ROW LEVEL SECURITY'
psql "$owner_url" -Xq --set=ON_ERROR_STOP=1 --command='ALTER POLICY "Description_active_insert" ON "Description" TO life_ustc_auth_runtime'
reject_runtime
psql "$owner_url" -Xq --set=ON_ERROR_STOP=1 --command='ALTER POLICY "Description_active_insert" ON "Description" TO PUBLIC'
psql "$owner_url" -Xq --set=ON_ERROR_STOP=1 --command='CREATE POLICY "unexpected_runtime_access" ON "Description" FOR ALL TO life_ustc_runtime USING (true) WITH CHECK (true)'
reject_runtime
psql "$owner_url" -Xq --set=ON_ERROR_STOP=1 --command='DROP POLICY "unexpected_runtime_access" ON "Description"'
verify_runtime
