# Test runtime and fixtures

Setup and role environment variables: [local development](local-development.md).
Choose the runtime for the boundary being tested. Keep formatting, lint and
type checks as the first, inexpensive gate. Behavioral tests should connect an
input to an observable result or persisted side effect; page visits alone are
route smoke coverage, not business coverage. Do not retain one-off migration
replays or diagnostic event instrumentation as permanent suites. Retain a
regression only while its current invariant has a distinct failure mode that is
not covered more cheaply at another boundary. Use native lint and type checks
for source constraints. Tests assert application behavior, not source text,
documentation inventories, registry parity or checker output.

| Boundary                          | Entry point                                                                    | What it exercises                                                        |
| --------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| Browser components                | [Component config](../vitest.components.config.ts) (`bun run test:components`) | Real Svelte components and CSS in Chromium, without a database or Worker |
| Pure logic / mocked orchestration | [Unit config](../vitest.config.ts)                                             | Node code without real DB or Worker bindings                             |
| Database                          | [isolatedDatabaseTest](../tests/shared/isolated-database.ts)                   | Private migrated DB with production roles and RLS                        |
| Node protocol                     | [nodeProtocolTest](../tests/shared/node-protocol-fixture.ts)                   | Handlers with restricted DB roles and explicit test bindings             |
| MCP SDK                           | [isolatedMcpTest](../tests/integration/mcp/_harness/isolated-context.ts)       | SDK client/server over in-memory transport and synthetic authentication  |
| Worker HTTP / browser             | [isolated Worker](../tests/e2e/utils/isolated-worker.ts)                       | Compiled application in workerd, real HTTP and Worker bindings           |

Node protocol and in-memory MCP tests do not establish real Worker HTTP
or authentication behavior. Runtime ownership contracts live beside the APIs:
[Node](../tests/shared/node-runtime.ts),
[Worker](../tests/e2e/utils/owned-worker.ts),
[browser](../tests/e2e/utils/owned-page.ts), and
[MCP](../tests/integration/mcp/_harness/isolated-context.ts).

## Component and unit scope

Use browser component tests for rendering, responsive geometry, keyboard interaction,
and client-side state. Keep pure transformations in Node unit tests. Tests sit at
these boundaries so a presentation change does not require starting PostgreSQL and
workerd. Real authentication, database permissions, transport contracts and complete
navigation journeys remain in the integration and Worker/browser suites.

Assert observable results rather than component source spelling, Tailwind class
strings or internal helper calls. Static source guards are reserved for durable
architectural rules.

Browser journeys live in `tests/e2e/pages`, grouped by feature. Use `protocol-worker`
for browser/HTTP workflows with state and effect observations; `authenticated-worker`
adds OAuth and MCP scenarios. The names describe the fixture boundary rather than
an unrelated feature that first introduced it.

## Database and Worker isolation

Each application case owns an empty migrated DB clone; `owner` arranges data and
observes persisted effects while application calls use restricted app/auth/maintenance
connections. Worker cases, including anonymous reads, also own their process,
origin and storage: a read can populate caches or enqueue background work.
`createActor` / `createSession` bypass sign-in; use the real sign-in flow when testing it.
Wrangler loads the prebuilt Worker and owns readiness, updates and disposal.
Undici `MockAgent` supplies scoped network fixtures.
HTTP routing belongs to SvelteKit; tests do not discover or dispatch route files.
Self-contained platform checks can own a separate Wrangler harness without a DB;
[request-ID checks](../tests/e2e/pages/infrastructure/worker-request-id-platform.test.ts)
are one example.

## Runner configuration and retries

Runner settings live in the [integration config](../vitest.integration.config.ts),
[Worker HTTP config](../playwright.api.config.ts), and
[browser config](../playwright.config.ts).

The [CI workflow](../.github/workflows/ci.yml) uses native sharding and worker
selectors. Integration tests exercise Node services and database contracts; HTTP
tests exercise the compiled Worker without a browser; browser tests exercise its
UI. Each case retains its own database and Worker resources.

Database-permission tests run serially because role grants are PostgreSQL cluster
state. Their opt-in flags select this separate suite; database-role validation
remains mandatory for every database suite.

Two capacity settings need special care: PostgreSQL's lock table must accommodate
concurrent schema setup, and `GOMAXPROCS` bounds nested esbuild parallelism on large
runner nodes. See the workflow for current values. Runner capacity and checkout
volumes belong to infra; application dependency caches use GitHub Actions.

Per-request `maxRetries: 1` is reserved for observations without side effects
when a connection resets; the call site records why retrying is safe. A GET alone
does not establish safety: catalog-link resolution records visits.

## Browser coverage

[Page inventory](../tests/e2e/pages/_shared/page-inventory.ts) lists desktop/mobile
route samples; it does not establish behavior coverage.
[Mobile route health](../tests/e2e/mobile-pages/route-health.ts) owns generic
status, title, overflow and accessibility smoke. The shared page helper only
handles dynamic samples and route-specific behavior; do not add static heading
or copy presence assertions to it.
The [accessibility helper](../tests/e2e/utils/ui-quality.ts) runs the selected WCAG A/AA axe rules, including contrast and target size.
Serious/critical violations fail the gate; incomplete results are reported for
review. A passing audit does not establish full accessibility coverage.

Account browser scenarios can attach an independent persisted-state callback as
the fifth field of a planned write in
[accountRun](../tests/e2e/utils/account-fixture.ts). The owned request proxy waits
for both response and state checks before releasing the response to the browser;
a response assertion failure still runs the state check. Define expectations from
scenario inputs, including intermediate values before a rollback. The profile
save journey uses this boundary while retaining both reloads, visible toasts and
post-drain state/audit checks. Writes made through `page.request` use the native
Worker transport ledger and cannot satisfy a browser state callback.

Calendar effect observations use a fresh native request context for each phase.
For the isolated Worker's HTTP `localhost` origin, those anonymous probes connect
to its IPv4 listener directly while retaining the original `Host` header. This
avoids address-family fallback during each connection without changing browser
cookies, WebAuthn or OAuth origins. HTTPS and other hosts retain their original
endpoint. Each phase still consumes its responses and disposes its context, even
when observation fails.

Node prefers IPv4 for API requests; Chromium resolves localhost to IPv4 through
its native launch configuration.
Playwright owns URLs, cookies, redirects and external resource connections.
`withSettledPageWrites` retains native `route.fetch({ maxRedirects: 0 })`, zero
retries and its write drain; the browser closes before the Worker/database owner.

CI runs `bun test ./tests/bun` once in the first Integration shard. The static
import image job also imports a demo snapshot and verifies committed records in
PostgreSQL.
Database fixtures
clone the schema-only template prepared once before the test run. The workflow
uses native `pg_dump`/`psql`; TypeScript fixtures do not launch CLI processes.

## Runtime role preflight

`prisma/roles/verify-app-runtime.sql` reports role/grant metadata and boolean
checks. Supply the reviewed expected privilege allowlists described in its
header; do not construct the expected contract from a potentially drifted target.
The owner-family check validates its exact owner predicate. The separate
`collaborative_policy_inventory` check requires enabled/forced RLS and the
reviewed runtime-applicable policy names, commands, roles and permissiveness for
Comment, Description, DescriptionEdit, Homework, CommentAttachment and User;
unexpected runtime policies fail the preflight. This inventory does not compare
the collaborative policy expressions. Their family integration suites establish
read/write semantics, including public reads and restricted actor behavior.
A passing disposable-database preflight does not establish production effective
permissions or completion of the importer identity rollout.
