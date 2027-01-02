# Testing business workflows

Use [Playwright Test](https://playwright.dev/docs/writing-tests) directly in
[tests/workflows/](../tests/workflows/), with native `page`, `request`, `expect`
and hooks. Workflows verify saved state, subsequent reads, permissions and cleanup
through real HTTP/browser entrypoints. Use accessible roles, names and labels.
`page.request` shares the browser session. Use [shared setup](../tests/workflows/setup.ts)
for seeded accounts and the isolated database. Keep the operation under test and its
expected result in the workflow. Share repeated data preparation when it
makes the scenario easier to read. Avoid custom runners, source-text
assertions, mocks and production test hooks. Keep workflow helpers under
`tests/workflows/`. The production stylesheet and release fingerprint ignore
these test inputs.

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

[CI](../.github/workflows/ci.yml) builds one preview in parallel with static
checks. Pull requests into `dev` that only add or edit regular Markdown guides
under `docs/` or feature and policy YAML skip the build and Playwright matrix.
CI parses the changed YAML and keeps the static and API checks. The database
checks in the first group run with the full matrix. Renames,
deletions, GraphQL SDL and mixed changes run the full suite.

Actions schedules all 24 shards without a workflow concurrency cap on the
matrix. Each job runs Playwright once, with one worker, a private PostgreSQL
service and a local Wrangler preview. Cases in the same shard share server
state. Use independent records and clean up changes to shared data.

To reproduce a shard, use a fresh test database and run
`bun run test --fully-parallel --shard=1/24`. Add `--list` to inspect the
selection without starting the preview. Failed tests retain their traces.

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

## 数据库安装与升级

CI 使用两个独立的 PostgreSQL 16 实例。空库安装运行候选版的全部迁移和角色初始化，生成授权基线。
升级检查按上一正式版的锁文件安装依赖，用该版建库、初始化角色并填入测试数据，随后只执行候选版的增量迁移。
两条路径都检查账户、收藏、待办、课程订阅、通知和 OAuth 权限，并验证跨账户隔离和导入角色的审计写入范围。
升级库的授权和行级安全策略还须与空库安装一致。

开发 PR 使用检查开始时的 `main`。发布 PR 使用目标分支的基准提交，推送到 `main` 后使用推送前的提交。
已发布的迁移文件必须保持不变。需要修正数据时，新增迁移并在 [tests/database](../tests/database) 补充样本和断言。

## 核对运行时角色

在独立的 PostgreSQL 16 实例上，用与目标库相同的代码版本完成迁移和角色初始化。
用这个干净库生成参照值。以下命令使用已配置的 PostgreSQL 连接服务，默认只读。

```bash
check=prisma/roles/runtime-baseline.sql
expected=$(psql -X "service=reference" -f "$check")
psql -X "service=target" -v expected="$expected" -f "$check"
```

检查覆盖数据库及 `public` 下五个运行时角色和 `PUBLIC` 的直接授权、行级安全策略及安全定义者函数的归属。
出现差异时，先核对实例、迁移版本、对象归属和自定义授权。密码、角色成员关系和未来对象的默认授权另行管理。

确需重置现有对象授权时，在维护窗口用具备对象管理权限的账号执行下列命令。
脚本会重新应用仓库的授权规则，可能撤销自定义授权。校验不通过会回滚整个事务。

```bash
psql -X "service=target" -v expected="$expected" \
  -v repair_database="$TARGET_DATABASE" -v repair_as="$TARGET_ADMIN" -f "$check"
```

## PostgreSQL query plans

Run `bun --no-env-file scripts/check-query-plans.ts` with the restricted
application `DATABASE_URL` to measure a test snapshot. Compare the same
data before and after changes. The read-only check reports execution time
and rejects missing limits, oversized pages and temporary writes.

CI clones the seeded database into a separate database for the plan check,
adds 64 publications, then drops the clone. To reproduce with the local URLs
above, run this in Bash after seeding and before starting the preview.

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
