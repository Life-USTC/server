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

Use the [PR template](.github/PULL_REQUEST_TEMPLATE.md) to explain the behavior
change, validation results, and applicable compatibility or migration concerns.
The [CI workflow](.github/workflows/ci.yml) runs on pull requests; its jobs and
the compatibility workflow provide the review checks.

## Production Worker releases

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

## Catalog database

Server owns the PostgreSQL schema, migrations, API and cache endpoint. Seed
application tests with PostgreSQL rows. Snapshot generation and import testing
belong to [Static](https://github.com/Life-USTC/static) and
[Bridge](https://github.com/Life-USTC/static-import-bridge), respectively.
