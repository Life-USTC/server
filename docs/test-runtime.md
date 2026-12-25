# Testing business workflows

Use [Playwright Test](https://playwright.dev/docs/writing-tests) directly in
[tests/workflows/](../tests/workflows/), with native `page`, `request`, `expect`
and hooks. Workflows verify saved state, subsequent reads, permissions and cleanup
through real HTTP/browser entrypoints. Use accessible roles, names and labels;
`page.request` shares the browser session. Do not add custom fixtures, wrappers,
source-text assertions, mocks or production test hooks.

[Configuration](../playwright.config.ts) runs one worker against a disposable
seeded database with restricted application roles: API journeys plus desktop and
mobile Chromium. Native `webServer` builds the current source, starts `preview`
on loopback port 3100 by default and terminates it with SIGTERM. An occupied
port fails the run. Local state lives in `.agent-work/playwright/`. Native
`--project` and `--grep` filters work.

The Playwright preview uses a fixed value for `AUTH_SECRET` so that a second
run can read the same disposable database. Start with a fresh test database
if that value changes.

For concurrent runs, use a separate worktree and disposable database for each
run. Select an unused port in the second worktree with
`PLAYWRIGHT_PORT=3146 bun run test --project=api`. This keeps the preview,
health check and request origin on the same port. The operating system assigns
a separate Wrangler inspector port to each preview, so both can start at once.
Two runs in one worktree can still overwrite each other’s build, local bindings
and Playwright traces.

[CI](../.github/workflows/ci.yml) groups native Playwright shards and builds the
shared preview in one job, in parallel with static checks. It counts the cases in each project and
file. Each shard uses that test-list entry so Playwright only loads the file
it needs. For example, list the second desktop case in the directory workflow
using the same arguments as the job log.

```sh
mkdir -p .agent-work
printf '%s\n' '[chromium] › directory.browser.spec.ts' > .agent-work/test-list.txt
bun run test --list --fully-parallel --test-list=.agent-work/test-list.txt --shard=2/7
```

CI distributes shards across up to eight concurrent jobs. Each job runs at
most 40 cases, so 320 executions fit in one wave. At 321 cases, CI schedules
two waves of eight jobs.

Every job installs Chromium once and shares its dependencies, PostgreSQL
service and preview across its shards. After restoring the preview, the job
regenerates SvelteKit's TypeScript configuration for its checkout. The matrix waits for
a successful preview upload. A missing archive fails the affected job
without triggering a second build. Playwright and Wrangler
start fresh for every case. They reuse compiled Node modules from the runner’s
temporary directory for that job only.

Each job runs Prisma migrations once on an empty PostgreSQL database. The
first group compares that database with `prisma/schema.prisma` before cloning.
`prisma migrate diff` reports a mismatch without applying SQL. PostgreSQL
functions, triggers and policies still need workflow coverage.

Each shard clones the untouched schema with `createdb --template`, applies
the restricted role grants to its own database and seeds fresh records. Its one
case runs with a new Worker and separate local binding storage. The shard drops
its own database on exit, including on failure, to keep database files within the
tmpfs budget. Failed shards leave their reports and traces in numbered directories
in the job artifact. Later shards still run, and any failed shard fails the job.
The CI gate checks the static job, discovery and the full matrix on a
GitHub-hosted runner.

## Local setup

Tests need a disposable PostgreSQL 16 database and PostgreSQL client tools.
Set the Worker database bindings before running tests. The Playwright launch
checks for an implicit connection to the default development database before
building its preview. Test discovery with `--list` needs no database.
Install Chromium once with `bunx playwright install --with-deps chromium`.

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
DATABASE_URL="$FUNCTION_OWNER_DATABASE_URL" bun x --no-install prisma migrate diff \
  --from-config-datasource --to-schema prisma/schema.prisma --exit-code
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

Wrangler provides local R2, KV, queue and catalog-generation bindings without
cloud credentials. The preview needs no analytics database. Stop the private
PostgreSQL database after testing or interrupted runs.

The default preview has no Google Analytics stream. Run
`PLAYWRIGHT_GA=1 bun run test google-analytics.browser.spec.ts` to exercise
the opt-in and withdrawal paths with a test measurement ID. The browser
blocks the Google script request before it leaves the test process.

## GraphQL request limits

With the same disposable database and environment, use these commands in
place of `bun run test` to check both local Worker modes.

```bash
bun run test --project=api graphql-limits.api.spec.ts
NODE_ENV=production bun run test --project=api graphql-limits.api.spec.ts
```

The default preview and CI exercise development introspection and its depth
limit. The second run checks that the production bundle rejects schema
discovery for anonymous and signed-in requests. Both runs use the local
preview. The unfinished upload takes about five seconds and checks the
Worker's read deadline. It does not establish whether an already-started
mutation can be rolled back.

## PostgreSQL query plans

Run `bun --no-env-file scripts/check-query-plans.ts` with the restricted
application `DATABASE_URL` to measure a test snapshot. Compare the same
data before and after changes. The read-only check reports execution time
and rejects missing limits, oversized pages and temporary writes.

CI measures the same workload regardless of which Playwright case runs
first. It clones the seeded shard before that case, adds 64 publications
to the copy, then drops it. To reproduce with the local URLs above, run
the following in Bash after seeding and before starting the preview.

```bash
(
  set -e
  plans=life_ustc_test_plans
  createdb --maintenance-db="$FUNCTION_OWNER_DATABASE_URL" --template=life_ustc_test "$plans"
  trap 'dropdb --maintenance-db="$FUNCTION_OWNER_DATABASE_URL" "$plans"' EXIT
  psql "${FUNCTION_OWNER_DATABASE_URL%/*}/$plans" -Xq -v ON_ERROR_STOP=1 -f scripts/seed-query-plans.sql
  DATABASE_URL="${DATABASE_URL%/*}/$plans" SQL_MAX_BLOCKS=512 \
    bun --no-env-file scripts/check-query-plans.ts --full-pages
)
```

Both publication queries must fill their pages within 512 shared block
accesses each. The embedding query must return exactly the worker batch
size. The semester read retains its tighter 128-block ceiling.
