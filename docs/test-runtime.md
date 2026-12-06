# Testing the server

For setup, roles and commands, see [local development](local-development.md). Choose the smallest runtime that can expose the failure.

| Failure                                                  | Where to test                                                                                                                                      |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Incorrect calculation or error handling                  | [Vitest unit tests](../tests/unit/)                                                                                                                |
| Component geometry, keyboard input or client state       | [Svelte browser component tests](../tests/components/)                                                                                             |
| Incorrect persisted data, grants or row visibility       | [Database integration tests](../tests/integration/)                                                                                                |
| Incorrect protocol mapping                               | [Node handler fixture](../tests/shared/node-protocol-fixture.ts) or [in-memory MCP fixture](../tests/integration/mcp/_harness/isolated-context.ts) |
| Worker binding, redirect, authentication or HTTP caching | [Worker HTTP tests](../playwright.api.config.ts)                                                                                                   |
| A user journey involving navigation, hydration or writes | [Playwright browser tests](../playwright.config.ts)                                                                                                |

Use independent observations for writes. Arrange data through the database owner, perform the operation with the application's restricted role, then check the committed effect. Use real sign-in when authentication itself is under test. Role-grant tests run serially because they change PostgreSQL cluster state.

Each case owns its database and Worker. Finish response consumption and deferred work before teardown. Retry an observation only when repeating it has no side effects. For example, following a catalog link records a visit.

Mobile smoke tests sample public, signed-in and admin layouts. Check the intended destination as well as accessibility and overflow. Keep route-specific regressions beside the feature journey. Social-card cases compare raw and hydrated metadata in both locales and seed private values to detect leaks.

The [role preflight](../prisma/roles/verify-app-runtime.sql) compares target metadata with independently reviewed grants. Family-level integration tests exercise the actual read and write policies.
