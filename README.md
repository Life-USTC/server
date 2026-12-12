# Life@USTC Server

The Life@USTC campus app and API for Web, CLI, Bot, iOS, and MCP clients.

Production: [life-ustc.tiankaima.dev](https://life-ustc.tiankaima.dev)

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

## Development and validation

`bun install --frozen-lockfile` runs `prepare` to generate framework types and
both Prisma clients without a database. `dev`, `build` and `check` refresh these
outputs after schema or binding changes. Generated files in `src/generated/`,
`.svelte-kit/`, `node_modules/$app/` and `worker-configuration.d.ts` stay out of Git.
Database migration and seeding are explicit, separate operations.

- `bun run dev`: Vite with HMR, using the adapter's local binding proxy.
- `bun run build && bun run preview`: build and run the complete Worker locally.
- `bun run check`: Biome and Svelte/TypeScript checks, including the tests.
- `bun run test`: native [Playwright business workflows](docs/test-runtime.md).

`vite.config.ts` owns SvelteKit and bundling; `wrangler.adapter.jsonc` describes
the adapter output. `wrangler.jsonc` owns production and `wrangler.dev.jsonc`
owns local Worker bindings. Both dev and preview use port 3000; stop one first.
Preview serves the last build. Vite's binding proxy cannot run exported Durable
Object classes; use preview for those paths ([adapter limits](https://svelte.dev/docs/kit/adapter-cloudflare#Testing-locally)).

For specifications, API contracts and contribution workflow, read
[CONTRIBUTING.md](CONTRIBUTING.md).
