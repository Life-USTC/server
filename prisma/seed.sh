#!/usr/bin/env sh
set -eu
if [ "${ALLOW_DATABASE_SEED:-}" != "true" ]; then
  echo "Refusing to seed without ALLOW_DATABASE_SEED=true" >&2
  exit 1
fi
: "${DATABASE_URL:?DATABASE_URL is required to seed}"

# Generate both hashes before connecting; send only psql variables on stdin.
seed_variables="$(bun prisma/seed-credentials.ts)"
exec psql -X -v ON_ERROR_STOP=1 --set=allow_database_seed=true "$DATABASE_URL" \
  -f - -f prisma/seed.sql <<EOF
$seed_variables
EOF
