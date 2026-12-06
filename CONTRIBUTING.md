# Contributing

Start with the [README quick start](README.md#quick-start).
[Local development](docs/local-development.md) covers the disposable database and
application setup for native Playwright workflows. [Testing](docs/test-runtime.md)
explains their scope. `bun run check` runs formatting, lint and type checks;
`bun run test` runs complete business workflows through HTTP and the browser.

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
schema changes, regenerate the [SDL snapshot](docs/graphql/schema.graphql):

With the local development app running, use the standard GraphQL introspection
query and GraphQL.js `buildClientSchema` / `printSchema` to regenerate the SDL.
Review the resulting contract alongside the resolver change.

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

## Catalog database

Server owns the PostgreSQL schema, migrations, API and cache endpoint. Seed
application tests with PostgreSQL rows. Snapshot generation and import testing
belong to [Static](https://github.com/Life-USTC/static) and
[Bridge](https://github.com/Life-USTC/static-import-bridge), respectively.
