# Contributing

Start with the [README quick start](README.md#quick-start).
[Testing](docs/test-runtime.md) covers the disposable database setup and native
Playwright business workflows. `bun run check` validates formatting, lint and
application/test types; `bun run test` exercises HTTP and browser journeys.

## Behavior and specifications

Business operations live in `src/features/<domain>/server`; REST, GraphQL, MCP,
and Web expose those operations through their respective adapters.
The [documentation index](docs/index.md) locates feature behavior and shared
policies. For a behavior change, update the affected requirements alongside the
implementation; [specification authoring](docs/specification-authoring.md)
explains the YAML vocabulary.

## API contracts

Edit the REST contract in [OpenAPI](public/openapi.generated.json) alongside API changes.
The compatibility workflow checks it against the base branch with oasdiff.

For GraphQL behavior changes, update affected requirements, including
[graphql.yaml](docs/features/graphql.yaml) where applicable. When the executable
schema changes, run `bun run graphql:schema` to regenerate the
[SDL snapshot](docs/graphql/schema.graphql). This uses the installed
dependencies and runs without a Worker or database. Review and commit the
snapshot alongside the schema change. `bun run check` verifies that the
snapshot matches the executable schema.

The [API compatibility workflow](.github/workflows/api-compatibility.yml) compares both contracts with the base branch. GraphQL uses the breaking and dangerous change categories
from GraphQL.js, allowing optional argument and input-field additions. Their
intentional-breaking-change labels are
`api-breaking-approved` and `graphql-breaking-approved`; these waive base
compatibility, not validation of the current contract.

## Pull requests

Branch from the latest `origin/dev`. Target `dev`, the default branch, and
squash-merge after review and successful checks. Link completed issues with
`Closes #123`. GitHub closes them at integration, which can precede production.
If an older work branch targets `main`, change its base to `dev`, review the
diff and rerun checks against the new base before merging.

Use the [PR template](.github/PULL_REQUEST_TEMPLATE.md) to explain the behavior
change, validation results, and applicable compatibility or migration concerns.
The [CI workflow](.github/workflows/ci.yml) runs on pull requests; its jobs and
the compatibility workflow provide the review checks.

## Releases

The [release workflow](.github/workflows/release-pr.yml) is scheduled on
`dev` every Tuesday at 09:17 Asia/Shanghai (01:17 UTC). It opens one
`dev` → `main` PR when there are pending changes. It skips empty batches
and leaves an existing PR alone. The workflow has no deployment or merge step.

[GitHub can delay scheduled runs](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).
If the release PR is late or you need an earlier release, run **Open release PR**
on `dev` from Actions or use `gh workflow run release-pr.yml --ref dev` in
the Server repository. Both paths use the same duplicate check.

1. If GitHub prompts for approval on a bot-created PR, a maintainer selects
   **Approve workflows to run**. Verify **CI**, **OpenAPI compatibility**,
   **GraphQL compatibility** and [**Release source**](.github/workflows/release-source.yml).
   Review any deliberate contract changes again against production.
2. Review the complete diff and database migrations. New merges into `dev`
   update the open batch. Recheck the latest revision before publishing.
   Fix issues through ordinary PRs to `dev`.
3. A maintainer selects **Create a merge commit**. Keep `dev` and its history
   so the next comparison starts after the released changes. Do not squash,
   rebase, reset or delete the release branch.
4. Verify the `main` push checks, [database deployment](.github/workflows/db-migrate-deploy.yml)
   when applicable, Workers Builds result and production `/api/health`.
   For a rollback, revert the affected changes through `dev` and open an
   early release. Check migration compatibility before reverting code.

## Production Worker releases

Keep one automatic Workers Builds trigger on `main` and watch all paths.
Leave non-production branch builds disabled while PR previews are unused.
GitHub still builds and tests the Playwright preview for pull requests. Use
`bun install --frozen-lockfile` as the Workers Builds build command and
`bun run release:worker` as its production deploy command.
To inspect the decision locally without publishing,
run `bun run release:worker --check` from a clean, committed checkout.

The deploy command compares the committed tree with the input fingerprint
recorded on the single Wrangler deployment serving all traffic. It excludes
Playwright specs, documentation Markdown, feature and policy YAML, and GitHub
Markdown and YAML. Tailwind ignores those directories as well. Keep generated
contracts, migrations, application code and build inputs in the fingerprint.
If a previously excluded file becomes a build input, change the exclusion in
the same commit.

When inputs match across different commits, GitHub checks still run and the
live Worker keeps its version and HTML caches. A failed or superseded build
cannot hide pending runtime changes behind a later tests-only commit. Missing
deployment metadata, split traffic and rerunning the deployed commit all
select a full build. After changing build-time settings outside Git, use the
full build and deploy commands if the current commit was previously skipped.

The Wrangler build step in Cloudflare Workers Builds waits for successful CI on
the exact `main` push. It also checks the database migration workflow, requiring
an exact-head migration run for changes covered by its path filter. A failed
check, incomplete checks after 12 minutes, or a superseded commit stops the
upload. Use the Workers Builds check on the GitHub commit to find the associated
Worker version. Retry that build after rerunning a failed GitHub check.

The first check runs immediately. While the exact CI run is pending, the gate
checks once a minute to conserve GitHub API quota. It checks every 30 seconds
during run discovery and migration checks. With less than 90 seconds left,
the next wait is capped at 30 seconds to leave time for the final reads.

The gate retries a transient GitHub read at most twice within the same
12-minute deadline. It honors GitHub's retry delay and exhausted rate-limit
window. A 403 or 429 without timing information waits at least a minute
before retrying, following [GitHub's recommendations](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api#handle-rate-limit-errors-appropriately).
An HTTP 403 alone does not identify the cause. A persistent error stops the
upload.

The gate reads public GitHub Actions results. An optional
`RELEASE_GITHUB_TOKEN` build secret with Actions and Contents read access can
raise the API limit for shared runners.

### Production diagnostics

The production Worker disables automatic invocation records in
[Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/).
Keep `logs.head_sampling_rate` at `1` so Cloudflare does not sample out
application errors or slow requests. The [application sampler](src/lib/log/request-log-sampling.ts)
still limits routine success logs. [Traces](https://developers.cloudflare.com/workers/observability/traces/)
sample 20% of invocations separately. Use Workers metrics for traffic and
error rates and Analytics Engine for application aggregates.

After release, filter by the deployed version and check for application
events and spans over a busy interval. Expect no new `cf-worker-event`
records for that version. To restore per-invocation diagnostics for future
traffic, set `observability.logs.invocation_logs` to `true` in
[wrangler.jsonc](wrangler.jsonc) and follow the usual release process.

## Catalog database

Server owns the PostgreSQL schema, migrations, API and cache endpoint. Seed
application tests with PostgreSQL rows. Snapshot generation and import testing
belong to [Static](https://github.com/Life-USTC/static) and
[Bridge](https://github.com/Life-USTC/static-import-bridge), respectively.

## Handwritten SQL

Use Prisma tagged templates for values. Select identifiers and sort directions
from fixed SQL fragments. Keep separators and wrappers in `Prisma.join` literal.
Pass driver values separately from the SQL text.

`bun run check:sql` runs as part of the static CI check. It checks application,
script and Prisma source files for unsafe APIs and unreviewed SQL construction.
The only raw fragments are validated model projections and bounded publication
limits. The latter preserve small literal limits for PostgreSQL query planning.
Review the input sources of any changed builder or adapter fragment, including
the allowlist in `scripts/check-sql.ts`. The check does not trace arbitrary data
flow or validate SQL migrations. Review dynamic SQL in migrations separately.

For long reads, keep the main query readable in execution order. Name nested
predicates and projections after their business purpose. Put fixed fragments
at module scope and keep request values bound where they enter the query.
Keep related CTEs together and preserve one statement when the result depends
on a shared snapshot. When reorganizing SQL, compare the generated query and
bindings and run the affected workflows against PostgreSQL.

### TypedSQL

For a large fixed read or a write that returns rows, put one statement in
`prisma/sql/<queryName>.sql`. Import its generated function from
`@/generated/prisma/sql/<queryName>` and call `$queryRawTyped` on the same client
or transaction that owns the request's RLS context. Check nullability at outer
joins and aggregates. Keep dynamic predicates in reviewed Prisma fragments.

Keep `NOW() IS NOT NULL` on the device approval, decision and grant reads.
Those reads need fresh authorization state. The stable function keeps them
out of [Hyperdrive's query cache](https://developers.cloudflare.com/hyperdrive/concepts/query-caching/).
The [query plan checks](docs/test-runtime.md#postgresql-query-plans) verify
the fixed embedding limit against the worker's batch size.

For direct adapter reads, pass a generated query and its parameter metadata
to `typedStatement`. Verify the decoded shape of JSON results. Use
`prismaStatement` only for Prisma SQL with integer and text parameters.
Keep the adapter's role and transaction intact. Use `$executeRaw` when a
write needs the affected row count.

Use a disposable, fully migrated PostgreSQL database for generation. Set
`FUNCTION_OWNER_DATABASE_URL` to its schema owner's URL for these commands.

```sh
bun run sql:format
DATABASE_URL="$FUNCTION_OWNER_DATABASE_URL" bun run sql:generate
DATABASE_URL="$FUNCTION_OWNER_DATABASE_URL" bun run sql:check
bun run check
```

Commit the SQL, matching modules and `inputs.json` in `prisma/typed-sql`.
Remove the corresponding module when deleting a query. Offline builds verify
source and schema hashes, check both Prisma package versions and restore
the Worker and Node modules. CI regenerates both clients from a freshly
migrated schema and compares their output with the committed files.
Regenerate after changing the Prisma schema or upgrading Prisma. Run the
affected workflows with restricted runtime roles.
