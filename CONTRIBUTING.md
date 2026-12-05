# Contributing

Start with the [README quick start](README.md#quick-start).
[Local development](docs/local-development.md) covers the separate database and
role setup for integration, Worker HTTP, and browser tests;
[test runtime and fixtures](docs/test-runtime.md) explains which layer to use.
Commands are defined in [package.json](package.json); `bun run check` runs the
static, type, unit, and browser component checks.

## Behavior and specifications

Business operations live in `src/features/<domain>/server`; REST, GraphQL, MCP,
and Web expose those operations through their respective adapters.
The [documentation index](docs/index.md) locates feature behavior and shared
policies. For a behavior change, update the affected requirements alongside the
implementation; [specification authoring](docs/specification-authoring.md)
explains the YAML vocabulary and validation.

## API contracts

Edit the REST contract in [OpenAPI](public/openapi.generated.json) alongside API changes.
The compatibility workflow checks it against the base branch with oasdiff.

For GraphQL behavior changes, update affected requirements, including
[graphql.yaml](docs/features/graphql.yaml) where applicable. When the executable
schema changes, regenerate the [SDL snapshot](docs/graphql/schema.graphql):

```bash
bunx vitest run --update tests/unit/lib/graphql/graphql-schema-snapshot.test.ts
bunx vitest run tests/unit/lib/graphql/graphql-schema-snapshot.test.ts
```

The [OpenAPI](.github/workflows/openapi-compatibility.yml) and
[GraphQL](.github/workflows/graphql-compatibility.yml) PR jobs compare contracts
with the base branch. Their intentional-breaking-change labels are
`api-breaking-approved` and `graphql-breaking-approved`; these waive base
compatibility, not validation of the current contract.

## Pull requests

Use the [PR template](.github/PULL_REQUEST_TEMPLATE.md) to explain the behavior
change, validation results, and applicable compatibility or migration concerns.
The [CI workflow](.github/workflows/ci.yml) runs on pull requests; its jobs and
the compatibility workflows provide the review checks.

## Import school catalog data locally

The [Static publisher](https://github.com/Life-USTC/static) builds the SQLite
snapshot. The [Bridge](https://github.com/Life-USTC/static-import-bridge)
owns the production webhook, queue, importer image and recovery instructions.
Server owns migrations, role grants and the catalog cache purge endpoint. The
static import CI job runs a pinned Bridge release against the migrations and
grants in this checkout. Update its image reference when adopting a new importer.

For local development, apply the migrations and point the local loader at a
complete SQLite snapshot using the local importer connection.

```sh
STATIC_SNAPSHOT_PATH=../static/build/life-ustc-static.sqlite \
ALLOW_SKIPPING_POST_IMPORT_CACHE_PURGE=true scripts/load-static-sqlite.sh
```

`OfficialCatalogRecord` indexes substitution and directory records by course
code. Study documents use `plan/<id>` and `module/<id>` keys. Expanded study-plan
memberships remain in SQLite.

Static import reads `snapshot-manifest.json` before downloading. If the raw snapshot SHA and transform revision are already committed, it returns an unchanged report without downloading either artifact. Otherwise `static:load:manifest` verifies compressed and raw SHA-256/size values while streaming them into the snapshot cache, then uses the normal importer with a restricted database role. Apply schema migrations before importing. `STATIC_SNAPSHOT_PATH` and `STATIC_SNAPSHOT_URL` loading remains available for local and recovery use.

The loader compares mapped content by semester before writing sections, schedules,
exams and their relations. Official profiles have a separate content digest.
Group digests use namespaced rows in `StaticImportState`, committed with the data
under the existing import lock and transaction. Exam availability participates in
the digest so a failed source cannot be confused with a confirmed empty result.
The first run after a transform revision change processes every group; subsequent
runs skip unchanged groups while still reconciling section presence. Complete
SQLite snapshots remain the recovery input; no delta files or extra migration
are required.
