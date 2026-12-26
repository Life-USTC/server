# Life@USTC Server

The Life@USTC campus app and API for Web, CLI, Bot, iOS, and MCP clients.

Production: [life-ustc.tiankaima.dev](https://life-ustc.tiankaima.dev)

Use `dev` for development and pull requests. Each Tuesday a
[release PR](CONTRIBUTING.md#releases) collects pending changes for `main`,
the production branch.

Product requirements, feature scope, permissions, and interface presentation are
maintained as structured specifications. Start with the [documentation index](docs/index.md)
and the YAML files in [docs/features/](docs/features/).

## Quick start

Needs Node.js 24 (also used by CI), Bun (version in `.bun-version`), Docker
Compose, and PostgreSQL 16 client tools (`psql`).

```bash
bun install --frozen-lockfile && bun run hooks:install
cp .env.example .env
docker compose -f docker-compose.dev.yml up --detach --wait
bun run db:migrate:deploy
ALLOW_DATABASE_SEED=true bunx prisma db seed
bun run dev            # http://127.0.0.1:3000
bun run check          # formatting, lint and type checks
```

## JSON API help

The root returns named URLs and URI templates such as `course_url` and
`courses_url`. The Web reference links to **Endpoint JSON** for each API path.
Start at [GET /api](https://life-ustc.tiankaima.dev/api) or follow the
`rel="service-doc"` link on an API response. Follow `children[].help` to
browse a group or inspect a route. Use the documented template for help,
keeping real IDs and credentials out of the query.

```sh
curl -sS https://life-ustc.tiankaima.dev/api
curl -sSG https://life-ustc.tiankaima.dev/api --data-urlencode 'help=/api/catalog/courses/{jwId}'
curl -sSG https://life-ustc.tiankaima.dev/api --data-urlencode 'help=/api/workspace/todos'
```

Each lookup returns the available operations, their parameters, security
requirements, request bodies, responses and referenced components from
[OpenAPI](public/openapi.generated.json). Looking up a write operation
does not execute it. The GraphQL and MCP entries describe how to discover
their schemas and tools.

## Development and validation

`bun install --frozen-lockfile` runs `prepare` to generate framework types and
both Prisma clients without a database. `dev`, `build` and `check` refresh these
outputs after schema or binding changes. Generated files in `src/generated/`,
`.svelte-kit/`, `node_modules/$app/` and `worker-configuration.d.ts` stay out of Git.
Database migration and seeding are explicit, separate operations.

Use `bun run prepare` to regenerate both Prisma clients. PostgreSQL enforces
the partial unique indexes in `prisma/schema.prisma`. Prisma 7.10 omits their
predicates in single-row lookups and upserts, so [client generation](scripts/generate-prisma.ts)
excludes those keys. Use a primary key or an explicit filter for these rows.
Keep the full schema for [migration checks](docs/test-runtime.md).

- `bun run dev`: Vite with HMR, using the adapter's local binding proxy.
- `bun run build && bun run preview`: build and run the complete Worker locally.
- `bun run check`: Biome and Svelte/TypeScript checks, including the tests.
- `bun run test`: native [Playwright business workflows](docs/test-runtime.md).

Vite stages the SvelteKit Worker and assets under
`.svelte-kit/cloudflare/workers/default`. This bundle is an input to both
Wrangler configurations. Keep it out of the Cloudflare CLI deployment directory
so Wrangler targets the complete application in `src/worker.js`, including API
routing, scheduled work and queues.

Keep production bindings in `wrangler.jsonc` and local bindings in
`wrangler.dev.jsonc`. For Vite development, `cloudflare.config.ts` maps the local
bindings into the SvelteKit platform proxy. If you add a new kind of binding,
update that mapping. Use the full Worker preview to test exported Durable
Object classes. Preview serves the last build. Dev and preview both use port
3000 by default, so stop one before starting the other.

For specifications, API contracts and contribution workflow, read
[CONTRIBUTING.md](CONTRIBUTING.md).

## Check website analytics

Only the configured public origin offers Google Analytics. Visitors opt in
before the tag loads, and can withdraw on `/privacy`. Follow the
[browser workflow](docs/test-runtime.md#local-setup) for local testing.

For read-only checks, use a GA4 property Viewer with the
`https://www.googleapis.com/auth/analytics.readonly` OAuth scope outside the
Worker. Use the numeric property ID from Analytics Admin. To find it via API,
list [account summaries](https://developers.google.com/analytics/devguides/config/admin/v1/rest/v1beta/accountSummaries/list)
and match `webStreamData.measurementId` in the property's
[data streams](https://developers.google.com/analytics/devguides/config/admin/v1/rest/v1beta/properties.dataStreams/list)
to `PUBLIC_GA_MEASUREMENT_ID`.

Filter reports to that numeric `streamId`. Request `activeUsers` and
`screenPageViews` with [runRealtimeReport](https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1beta/properties/runRealtimeReport)
by `minutesAgo` for the last 30 minutes. Use
[runReport](https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1beta/properties/runReport)
with a date range and `dateHour` or `date` for history in the property's time zone.
For distinct visitors over a whole period, omit the time dimension in a
separate request. Adding the bucket counts double-counts returning visitors.
These reports cover consenting web visitors. The platform dashboard measures
active accounts independently using Analytics Engine.

For behavior counts, request `eventCount` by `eventName` and `pagePath`.
Paths are fixed page groups. The browser sends the following details only
after consent to the current scope.

| GA4 event                   | What it records                                                                                                                                              |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `view_search_results`       | One completed search from the page or dialog (`search_surface`). `result_count` counts displayed public matches and `result_status` is `results` or `empty`. |
| `search_error`              | One failed search request by `search_surface`, separate from zero matches.                                                                                   |
| `select_content`            | Public result category (`content_type`), one-based `result_position` in that category and `search_surface`.                                                  |
| `form_start`, `form_submit` | First edit per cycle and each validated submission by `form_id` (`course-filters` or `section-filters`).                                                     |
| `site_navigation`           | Completed transitions from `from_page` to the current group by `navigation_type` (`link`, `goto`, `form`, `back` or `forward`).                              |

The [searchTerm dimension](https://developers.google.com/analytics/devguides/reporting/data/v1/api-schema)
only covers full matches in the [preset vocabulary](src/lib/metrics/google-analytics.ts).
Other searches omit `search_term`. No private results contribute to counts or
selections. For breakdowns by parameters without a built-in dimension, a
property editor must register [event-scoped custom dimensions](https://support.google.com/analytics/answer/14239696)
or numeric custom metrics. Sending a parameter does not create a reporting field.

## Internal campus agent

The existing Worker serves `POST /_internal/agent` for trusted channels. Set
`CAMPUS_AGENT_SECRET` to a dedicated random secret shared with the Bot and
`DEEPSEEK_API_KEY` only on the Worker. Without either secret it returns 503.
Send the channel secret in `X-Campus-Agent-Key` over HTTPS. Never embed it in
a browser or mobile client. There is no user session or workspace access.

- Send `{"question":"今天图书馆有什么讲座？"}` for a single public lookup.
  The answer includes paths derived from actual tool results.
- Send `{"publicationId":"<public ID>"}` for candidate summaries, tags and
  campus items with revision evidence. Missing or oversized text needs review.
  No writes, user notifications or automatic background processing occur.

The Worker sends the question or public text and relevant tool results to
DeepSeek Flash. Limit access to trusted operators and apply channel quotas.
Each response includes tool names and aggregate token usage on successful
inference. The runtime allows three read calls and four model requests per run.
