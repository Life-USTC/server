# Testing business workflows

Tests live in [tests/workflows/](../tests/workflows/) and use
[Playwright Test](https://playwright.dev/docs/writing-tests) directly.
The single [configuration](../playwright.config.ts) runs API workflows and the
same browser journeys on desktop Chromium and mobile Chromium.

Use the built-in `page`, `request`, `expect` and hooks. The native
[`webServer`](https://playwright.dev/docs/test-webserver) builds the app and
starts ordinary local Wrangler with the development configuration. Browser
[`page.request`](https://playwright.dev/docs/api-testing) shares session cookies
with the page. Sign in through the real authentication API and use accessible
roles, names and labels to interact with the UI.

Each workflow follows an operation through saved state, subsequent reads and
cleanup, including permissions where relevant. Prefer a complete user outcome
over isolated assertions about implementation statements. Do not add custom
runners, fixtures, request wrappers, database clones, source-text assertions,
mock services, or production hooks for tests.

The suite uses one worker and a disposable seeded PostgreSQL database with the
same restricted roles as the application. Workflows create unique records and
remove them through business operations. They do not mutate production data.
Run [local setup](local-development.md) before `bun run test`; native Playwright
filters such as `--project=api` and `--grep` work without another script.

`bun run check` runs formatting, lint and type checks. The separate API
compatibility workflow uses oasdiff and GraphQL.js against the base branch.
