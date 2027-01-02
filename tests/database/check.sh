#!/usr/bin/env bash
# CI only. Each path starts with its own empty PostgreSQL 16 service, including roles.
set -euo pipefail
export LC_ALL=C PGHOST=127.0.0.1 PGPORT=${PGPORT:-5432}
export PGUSER=postgres PGPASSWORD=postgres PGDATABASE=life_ustc_test
export DATABASE_URL="postgresql://postgres:postgres@$PGHOST:$PGPORT/$PGDATABASE"
export DEV_ADMIN_PASSWORD=dev-admin-password DEV_DEBUG_PASSWORD=dev-debug-password
psql_ci() { psql -XqAt -v ON_ERROR_STOP=1 "$@"; }

test "$(psql_ci -c "SELECT current_database() = 'life_ustc_test'
  AND NOT EXISTS (SELECT FROM pg_tables WHERE schemaname='public')
  AND NOT EXISTS (SELECT FROM pg_roles WHERE rolname LIKE 'life\_ustc\_%')")" = t || {
  echo 'Expected a dedicated, empty PostgreSQL test service' >&2
  exit 1
}

source_tree=${1:-.}
if [[ "$source_tree" != . ]]; then
  : "${FRESH_BASELINE:?Missing fresh installation baseline}"
  # Prisma deploy alone does not reject edits to already applied migrations.
  released=("$source_tree"/prisma/migrations/*/migration.sql)
  candidate=(prisma/migrations/*/migration.sql)
  for i in "${!released[@]}"; do
    old=${released[i]}
    if [[ ${old#"$source_tree"/} != "${candidate[i]:-}" ]] || ! cmp "$old" "${candidate[i]}"; then
      echo "Released migration changed or missing: $old" >&2
      exit 1
    fi
  done
fi

scopes() {
  (cd "$1" && bun --no-env-file -e '
    import { OAUTH_PROVIDER_SCOPES } from "./src/lib/oauth/scope-registry.ts";
    console.log(JSON.stringify(OAUTH_PROVIDER_SCOPES));
  ')
}

check_data() {
  psql_ci -v scopes="$1" -f tests/database/assert-data.sql
  PGPASSWORD=runtime-test-password psql_ci -U life_ustc_runtime \
    -v student="$student" -v admin="$admin" -f tests/database/assert-owner.sql
}

(cd "$source_tree" && bun run db:migrate:deploy)
psql_ci --single-transaction -v database_name="$PGDATABASE" \
  -v app_password=runtime-test-password -v auth_password=auth-runtime-test-password \
  -v maintenance_password=maintenance-runtime-test-password \
  -f "$source_tree/prisma/roles/production-runtime-bootstrap.sql"
(cd "$source_tree" && ALLOW_DATABASE_SEED=true sh prisma/seed.sh)
initial_scopes=$(scopes "$source_tree")
psql_ci -v scopes="$initial_scopes" -f tests/database/fixture.sql
student=$(psql_ci -c "SELECT id FROM \"User\" WHERE email='dev-user@debug.local'")
admin=$(psql_ci -c "SELECT id FROM \"User\" WHERE email='dev-admin@debug.local'")

if [[ "$source_tree" != . ]]; then
  check_data "$initial_scopes"
  # Match the deployment workflow. Reapplying grants or seeds here would hide drift.
  bun run db:migrate:deploy
  psql_ci -v expected="$FRESH_BASELINE" -f prisma/roles/runtime-baseline.sql
fi

bun run db:migrate:check
current_scopes=$(scopes .)
check_data "$current_scopes"
psql_ci -f tests/database/assert-importer.sql

if [[ "$source_tree" == . ]]; then
  baseline=$(psql_ci -f prisma/roles/runtime-baseline.sql)
  echo "baseline=$baseline" >> "${GITHUB_OUTPUT:?Missing job output file}"
fi
