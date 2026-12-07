# Running business workflows locally

Start with the [README](../README.md#quick-start). Tests need a disposable
PostgreSQL 16 database and PostgreSQL client tools. Install Chromium once with
`bunx playwright install --with-deps chromium`.

Create a private database service; choose a free loopback port and unique
container name when sharing a machine:

```bash
docker run --detach --rm --name life-ustc-workflows \
  --env POSTGRES_DB=life_ustc_test --env POSTGRES_PASSWORD=postgres \
  --publish 127.0.0.1:55432:5432 postgres:16
docker exec life-ustc-workflows pg_isready -U postgres -d life_ustc_test
```

After PostgreSQL accepts connections, run from the repository root:

```bash
(
set -e
export FUNCTION_OWNER_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55432/life_ustc_test
export DATABASE_URL=postgresql://life_ustc_runtime:runtime-test-password@127.0.0.1:55432/life_ustc_test
export AUTH_DATABASE_URL=postgresql://life_ustc_auth_runtime:auth-runtime-test-password@127.0.0.1:55432/life_ustc_test
export MAINTENANCE_DATABASE_URL=postgresql://life_ustc_maintenance_runtime:maintenance-runtime-test-password@127.0.0.1:55432/life_ustc_test
export CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE="$DATABASE_URL"
export CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE_AUTH="$AUTH_DATABASE_URL"
export CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE_MAINTENANCE="$MAINTENANCE_DATABASE_URL"
export DEV_ADMIN_PASSWORD=dev-admin-password DEV_DEBUG_PASSWORD=dev-debug-password
DATABASE_URL="$FUNCTION_OWNER_DATABASE_URL" bun run db:migrate:deploy
psql "$FUNCTION_OWNER_DATABASE_URL" -X --set=ON_ERROR_STOP=1 \
  --set=database_name=life_ustc_test \
  --set=app_password=runtime-test-password \
  --set=auth_password=auth-runtime-test-password \
  --set=maintenance_password=maintenance-runtime-test-password \
  --file=prisma/roles/production-runtime-bootstrap.sql
ALLOW_DATABASE_SEED=true DATABASE_URL="$FUNCTION_OWNER_DATABASE_URL" sh prisma/seed.sh
bun run test
)

docker rm -f -v life-ustc-workflows
```

Playwright owns the application process. Locally it can reuse an existing server
on port 3100; stop that server after source changes when a fresh build is needed.
CI always builds and starts its own server. Wrangler provides local R2, KV,
queue and catalog generation bindings without cloud credentials. A fresh local
catalog serves origin data until its first generation is published. Stop the
private database after testing, including interrupted runs.

## Catalog generation rollout

Deploy the coordinator using `wrangler.catalog-generation.jsonc` before binding
the application to it. During a gradual rollout, every version handling imports,
bus administration or description writes must publish to that coordinator before
reader traffic moves to generation-keyed caching. Seed both replicas through the
authenticated post-import invalidation flow. The existing Worker entrypoint and
zone purges remain part of that flow.
