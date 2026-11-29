# Test runtime and fixtures

Setup and role environment variables: [local development](local-development.md).
Choose the runtime for the boundary being tested. Keep formatting, lint and
type checks as the first, inexpensive gate. Behavioral tests should connect an
input to an observable result or persisted side effect; page visits alone are
route smoke coverage, not business coverage. Do not retain one-off migration
replays or diagnostic event instrumentation as permanent suites. Retain a
regression only while its current invariant has a distinct failure mode that is
not covered more cheaply at another boundary. Source-structure guards are for
lasting architectural rules, not mirrors of the current implementation.

| Boundary                          | Entry point                                                              | What it exercises                                                       |
| --------------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| Pure logic / mocked orchestration | [Unit config](../vitest.config.ts)                                       | Node code without real DB or Worker bindings                            |
| Database                          | [isolatedDatabaseTest](../tests/shared/isolated-database.ts)             | Private migrated DB with production roles and RLS                       |
| Node protocol                     | [nodeProtocolTest](../tests/shared/node-protocol-fixture.ts)             | Handlers with restricted DB roles and explicit test bindings            |
| MCP SDK                           | [isolatedMcpTest](../tests/integration/mcp/_harness/isolated-context.ts) | SDK client/server over in-memory transport and synthetic authentication |
| Worker HTTP / browser             | [isolated Worker](../tests/e2e/utils/isolated-worker.ts)                 | Compiled application in workerd, real HTTP and Worker bindings          |

Node protocol and in-memory MCP tests do not establish real Worker HTTP
or authentication behavior. Runtime ownership contracts live beside the APIs:
[Node](../tests/shared/node-runtime.ts),
[Worker](../tests/e2e/utils/owned-worker.ts),
[browser](../tests/e2e/utils/owned-page.ts), and
[MCP](../tests/integration/mcp/_harness/isolated-context.ts).

## Database and Worker isolation

Each application case owns an empty migrated DB clone; `owner` arranges data and
observes persisted effects while application calls use restricted app/auth/maintenance
connections. Worker cases, including anonymous reads, also own their process,
origin and storage: a read can populate caches or enqueue background work.
`createActor` / `createSession` bypass sign-in; use the real sign-in flow when testing it.
Self-contained platform checks can own a separate Wrangler harness without a DB;
[request-ID checks](../tests/e2e/src/app/infrastructure/worker-request-id-platform.test.ts)
are one example.

## Runner configuration and retries

[Test tags](../tests/ci/test-tags.ts) identify the operation under test and drive
[CI grouping](../tests/ci/test-matrix.ts). Runner settings live in the
[integration config](../vitest.integration.config.ts),
[Worker HTTP config](../playwright.api.config.ts), and
[browser config](../playwright.config.ts); CI overrides live in the
[workflow](../.github/workflows/ci.yml).

CI pools all features into native engine shards, rather than serializing three
engines inside each domain job. Integration shards target 600 collected cases;
Worker HTTP shards target 600 cases and browser shards target 550 cases each.
Playwright cases are interleaved across files and projects into native test lists,
so long cases from one file do not collect in the same contiguous shard. Each job
checks the exact native selection before execution; an empty or mismatched
selection fails. Vitest retains native file sharding. Every case keeps its
database/Worker isolation. Playwright jobs use 32 workers and Vitest runs four files
in parallel. Fewer, larger jobs reduce duplicate remote-cache transfers. Test temporary
files use the runner work volume through `TMPDIR`. The matrix admits up to 64 shards at once. The ephemeral runner pool must have capacity for these jobs alongside
the other workflow checks; queue time counts toward end-to-end CI latency. The
current pool allows 24 runners and keeps two ready for short follow-up jobs,
including the aggregate gate.

The PostgreSQL image job resolves the current `postgres:16` manifest digest and
uses it with the runner OS/architecture as a GitHub Actions cache key. On a miss,
it pulls and exports the public image once, then saves it before matrix jobs
start. Matrix jobs restore that archive with `actions/cache/restore`; missing
archives retain the registry fallback. Each private daemon still runs
`docker pull postgres:16` to check for updates. No node cache mount is required.

Each database keeps a private 4 GiB memory filesystem, with normal transaction
and WAL settings. Readiness must pass before migrations, and cleanup removes the
private container even when tests fail. The cache stores only the public image,
never database contents.

`setup-bun` manages its executable cache. `actions/cache` stores Bun dependency
downloads and Prisma assets, keyed by the lockfile, Bun version, OS and architecture.
The composite selects a job-local Bun cache explicitly, overriding any inherited
node cache location. `bun install --frozen-lockfile` runs on every checkout.
The static-import image is built directly: restoring its large intermediate
dependency layer from a remote BuildKit cache was slower than a fresh install.
The runner toolchain image already contains Chromium. CI checks/installs the
pinned revision directly instead of restoring another browser archive over the
image; missing browser/system dependencies still use the native install fallback.

Build collects all three inventories concurrently, alongside the application
build after generating types. Discovery still executes native declarations,
validates every active case's feature tag, and rejects collection errors.
Build's summary lists the generated engine shards. Job and report names share
identifiers such as `browser-1` and `http-1`; the summary shows each fraction.
Shards balance case counts (files for Vitest), not recorded durations. Feature
tags remain available for independent local execution and in test reports.

Per-request `maxRetries: 1` is reserved for observations without side effects
when a connection resets; the call site records why retrying is safe. A GET alone
does not establish safety: catalog-link resolution records visits.
[Retry regressions](../tests/integration/playwright-request-retry.test.ts)
verify transport behavior, not call-site selection.

## Browser coverage

[Page inventory](../tests/e2e/src/app/_shared/page-inventory.ts) lists desktop/mobile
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

### Owned browser transport

The isolated Worker fixture gives each case a loopback SOCKS5 proxy via
Playwright's public context `proxy` option. Only the exact owned `localhost`
hostname and port select IPv4; other authorities retain normal address selection.
`@pondwader/socks5-server` handles the protocol through its documented connection
handler and custom-Duplex entry point. The fixture owns both raw socket endpoints,
without HTTP parsing, URL rewriting, cookie copying or process-global agents.
HTTP, HTTPS and redirects retain the original browser-managed cookie jar.

`withSettledPageWrites` retains native `route.fetch({ maxRedirects: 0 })`, zero
retries, observation before fulfillment and its write drain. The original browser
context and its associated requests close before the proxy, then the
Worker/database owner. Proxy disposal joins listener startup
and **both source and target socket close events**; late handshakes cannot allocate
a target after teardown. Native cases cover HTTP/non-owned HTTPS, cookie boundaries,
redirects, resets, cancellation and partial startup. HTTPS controls generate a
disposable certificate with OpenSSL and verify default certificate rejection.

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
