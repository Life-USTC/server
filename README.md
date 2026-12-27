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
  campus items with revision evidence under `proposal`. This preview records
  usage only. It leaves published items and alerts unchanged.

The Worker sends the question or public source material and relevant tool results to
DeepSeek Flash. Limit access to trusted operators and apply channel quotas.
Each response includes tool names and aggregate token usage on successful
inference. The runtime allows three read calls and four model requests per run.

### Agent search

Apply the search embedding migration and runtime grants before updating the
Worker. Bind Workers AI as `AI` and the 1024-dimensional cosine Vectorize
index `life-ustc-agent-bge-m3-v1` as `AGENT_VECTORS`. The ten-minute schedule
processes up to 256 public records per namespace per invocation. BGE-M3 embeds
catalog titles, organizers and venues in `event`, and visible published item
text in `item`. Edits to indexed fields reset the database checkpoint.
The checkpoint records an accepted upsert. Vectorize may take additional
time to make it searchable. Rebuilding an empty index also requires resetting
both `searchEmbeddingVersion` columns to null.

The tools merge keyword and semantic matches, then check visibility, dates
and current occurrence status in Postgres. An exact event title on the
requested day can be resolved locally. Missing bindings or a four-second
inference and search timeout leave keyword results available. News uses
the existing folded publication search and `PUBLICATION_VECTORS`. Each tool
returns up to six candidates in `results` and indicates truncation with
`more`. Only displayed candidates are available for citations or linking.

### Publication processing

Apply the database migration and runtime grants first. Set the model key as a
Worker secret. The channel secret is only needed for trusted channel requests.
The existing ten-minute schedule checks the database control for this version.
A recent, active administrator starts or pauses it at `/admin/campus`.
Start with a small daily allowance and zero archive days. Increase the
backfill window to process older articles without triggering alerts. Pausing
stops new claims and lets in-flight work finish.

Each revision and version has one job. New work has priority. A two-minute
lease guards the final write. The queue stops retrying after three attempts.
Each invocation handles up to 24 claims and stops starting work after two
minutes. The Worker skips text over 16,000 characters. For sparse text, it
can send up to eight registered images totaling 5 MiB to the same
[vision model](https://api-docs.deepseek.com/guides/vision/).

The Worker checks the public revision and source evidence before publishing.
It skips unsupported items, including poster-only dates and ambiguous Young
links, while preserving independently supported content. Old pending proposals
go through the same checks without new inference or alerts. No article requires
an administrator decision. Official Young records remain unchanged.

The results at `/admin/campus` group linked articles by official Young session.
Each article-to-session link counts once. Standalone activities, service notices
and application deadlines count once per occurrence. Each result links back to
its current public sources. The settings button controls article processing.

### Agent observability

Filter [Cloudflare Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/)
for `agent.run.finish` to inspect runs from scheduled article analysis, the web
assistant, the channel endpoint and QQ. The log includes a run ID, model, tool
names, duration, token counts and a bounded failure category when available.
Retries have separate IDs. The local accounting ledger expires after 30 days.
The channel limit is 500 runs per Shanghai day. Article processing has its
own adjustable allowance of 200 by default.

Enable [Agent tracing](https://developers.cloudflare.com/agents/runtime/observability/tracing/)
in Cloudflare Observability settings. Open Agents → `life-ustc` → Timeline to
inspect model requests and tool calls. The trace ID is the run UUID without
hyphens. The Worker exports spans through `OTLP` in the background. Export
failure cannot trigger another inference.

Public article analysis uses [DeepSeek strict function calls](https://api-docs.deepseek.com/guides/tool_calls/#strict-mode-beta).
The model can submit a structured answer on the first round or after up to
three lookups. The Server checks the answer against the original sources,
including dates, quotes and event IDs, before applying publication rules.

To route article analysis through [AI Gateway](https://developers.cloudflare.com/ai-gateway/usage/providers/deepseek/),
set `PUBLICATION_AI_GATEWAY_ID` to an authenticated, BYOK-only gateway ID.
The `AI` binding authenticates to Cloudflare and forwards the existing
`DEEPSEEK_API_KEY` as the provider credential. Keep this key in the local
secret file or Worker secrets. The Worker bypasses the response cache and
never retries a Gateway failure against the direct provider endpoint.

Content recording defaults off. Set `PUBLICATION_AI_LOG_CONTENT=true` to
record public text articles, instructions, tool arguments, lookup results and
model submissions. Open Activity for the conversation or use the model span's
`cloudflare.ai_gateway.log.id` to find the full request and response under
AI Gateway → Logs. Gateway metadata includes `trace_id`, `publication_id`,
`revision_id` and the request round. Long Activity attributes are bounded.
Poster inputs keep payload logging off. Private conversations, QQ and free-text
questions bypass this Gateway and retain metadata-only traces. Workers Logs
and the accounting ledger never receive conversation bodies.

For a local integration test, copy the development Wrangler configuration,
keep database bindings local and set both `ai` and `otlp` to remote bindings
named `AI` and `OTLP`. Supply the two settings above to that configuration.
Use `wrangler dev --config <local-config>` without `--local` or `--remote`.
The ordinary local preview omits these remote bindings.
See [campus agent requirements](docs/features/agent.yaml).

### Web assistant

Apply the `UserAssistant` migration and refresh the runtime grants. Set
`WEB_AGENT_ENABLED=true` and the Worker secret `DEEPSEEK_API_KEY` to offer
`/assistant` from `/search`. Model access defaults to off. The public channel
credential cannot open or read a Web thread. When model access is off,
owners can still review outstanding previews and erase the thread.

Each account has one private thread. Starting it requires permission to send
the question, up to four earlier exchanges and relevant tool results to
DeepSeek. A separate opt-in allows limited calendar and open to-do reads.
The assistant can preview a new to-do or notice keyword. A signed-in reader
must confirm the stored proposal within ten minutes. Clearing the thread
revokes access. Existing to-dos and subscriptions remain in the workspace.

The Worker keeps ten exchanges for up to seven days since last use. Daily
maintenance deletes expired threads without reading their contents. A turn
allows four model requests and six read operations in 45 seconds. A stale
attempt releases its claim after 75 seconds. The Shanghai-day limits are
20 attempts per account and 500 site-wide. Check `AgentRun` rows with
`purpose = 'web'` for timing, tool names, usage and completion status.

### QQ conversations

The same Worker can run the full QQ adapter in addition to the single-question
channel. Apply the Agent ledger migrations and grants. Set `DEEPSEEK_API_KEY`
on the Worker and a dedicated random `QQ_AGENT_SECRET` of at least 32 characters
on both ends. Keep it separate from the model and public channel keys. The
routes return 503 when disabled. Enable `BOT_AGENT_RUNTIME=worker` on the
[Bot](https://github.com/Life-USTC/bot) only after this Worker is available
at its trusted HTTPS origin. Drain pending jobs before switching modes. To
disable, switch the Bot back first, then remove the QQ secret.

- `POST /_internal/agent/qq` accepts a version 1 envelope with message history,
  mode, tool names and an optional command manual. Send `X-QQ-Agent-Key`,
  `X-QQ-Version: 1`, `X-QQ-Scope` (`direct` or `shared`) and the adapter's
  opaque `X-QQ-Lane` and `X-QQ-Turn` identifiers. Each step can make four model
  requests and six total reads or host requests within 60 seconds.
  `reply` includes verified source paths. `handoff` requests a named host
  operation. Only the Bot can authorize, confirm, execute and deliver it.
- `POST /_internal/agent/qq/media` accepts bounded octet streams with
  `X-QQ-Media`, `X-QQ-Extension` and a known length. The adapter prepares the
  bytes. The Worker sends them to DeepSeek for transcription (8 MiB and
  120 seconds of audio), document recognition or file upload (25 MiB).
  A media request has 150 seconds. File references are signed for the
  originating conversation and can become invalid on key rotation.
- Tell users that history, text including names, tool results and submitted
  materials can go to DeepSeek. Native file uploads use the same retention
  policy as the Bot's direct path and can remain until deleted. The Worker
  retains no QQ chat transcript. Check `AgentRun` purposes beginning with
  `qq_` for timing, tool names, token counts and status. Limits per Shanghai
  day are 5,000 channel steps, 500 media steps, 200 steps per conversation
  and 24 per job. Budget reservations include failures and resumed steps.
