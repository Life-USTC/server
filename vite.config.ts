import adapterCloudflare from "@sveltejs/adapter-cloudflare";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";
import "dotenv/config";
import { readFileSync, renameSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { sveltekit } from "@sveltejs/kit/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";

// Expose the deployed commit through SvelteKit’s /_app/version.json.
const buildCommit = process.env.WORKERS_CI_COMMIT_SHA?.trim();
const cloudflare = adapterCloudflare({ remoteBindings: false });

export default defineConfig(({ command }) => ({
  json: { stringify: false },
  resolve: {
    alias: {
      // Match the generated client to the runtime; no WASM emulation in Node.
      "@/generated/prisma/client": fileURLToPath(
        new URL(
          command === "serve"
            ? "./src/generated/prisma-node/client"
            : "./src/generated/prisma/client",
          import.meta.url,
        ),
      ),
      "@/generated/prisma/sql": fileURLToPath(
        new URL(
          command === "serve"
            ? "./src/generated/prisma-node/sql"
            : "./src/generated/prisma/sql",
          import.meta.url,
        ),
      ),
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  build: {
    // The font policy allows same-origin files. Even small KaTeX faces
    // must keep their own URLs instead of becoming inline data URIs.
    assetsInlineLimit(file) {
      if (/\.(?:woff2?|ttf|otf)$/i.test(file)) return false;
    },
  },
  environments: {
    ssr: {
      build: {
        rolldownOptions: {
          external: [
            // Wrangler chooses the development condition for local preview.
            "esm-env",
            // Bundle packages shared with src/worker.js only once.
            /^@prisma\//,
            /^pg(?:\/|$)/,
            /^zod(?:\/|$)/,
            /^dayjs(?:\/|$)/,
            "ical-generator",
          ],
        },
      },
    },
    client: {
      build: {
        rolldownOptions: {
          output: {
            codeSplitting: {
              groups: [
                {
                  // Both start imports must stay out of the UI chunk. Evaluating the
                  // client before kit.init() sets the version makes every build look stale.
                  name: "shell-primitives",
                  test: (id) => {
                    const path = id.replaceAll("\\", "/");
                    return (
                      path.endsWith("/src/lib/browser/local-storage.ts") ||
                      path.endsWith("/src/lib/navigation/internal-routes.ts") ||
                      path.endsWith(
                        "/@sveltejs/kit/src/runtime/client/payload.js",
                      ) ||
                      path.endsWith("vite/preload-helper.js")
                    );
                  },
                },
                {
                  // Collection pages share these layout and filter wrappers;
                  // bundle them together to avoid a request per small component.
                  name: "collection-primitives",
                  test: /[\\/]src[\\/]lib[\\/]components[\\/](?:CollectionEmpty\.svelte|MobileListCard\.svelte|ResponsiveCollection\.svelte|collection-responsive-breakpoint\.ts|PageLayout\.svelte|SearchField\.svelte|FilterToolbar\.svelte)$/,
                },
                {
                  // All routes render the shell. Keep its shared controls and
                  // icons together instead of fetching each one separately.
                  name: "app-shell",
                  test: /[\\/]src[\\/]routes[\\/]\+layout\.svelte$/,
                },
              ],
            },
          },
        },
      },
    },
  },
  plugins: [
    {
      name: "prisma-wasm-module",
      apply: "build",
      enforce: "pre",
      resolveId(source, importer) {
        const wasmFile = "query_compiler_fast_bg.wasm";
        if (!source.endsWith(`${wasmFile}?module`) || !importer) return null;
        this.emitFile({
          type: "asset",
          fileName: `chunks/${wasmFile}`,
          source: readFileSync(
            new URL(
              source.slice(0, -"?module".length),
              pathToFileURL(importer),
            ),
          ),
        });
        return { id: `./${wasmFile}?module`, external: true };
      },
    } satisfies Plugin,
    tailwindcss(),
    sveltekit({
      inlineStyleThreshold: 1024,
      preprocess: vitePreprocess(),
      adapter: {
        ...cloudflare,
        async adapt(builder) {
          await cloudflare.adapt(builder);
          // Only src/worker.js is deployable. Keep the inner Worker with
          // SvelteKit's intermediates so the two CLIs see one build target.
          const target = builder.getBuildDirectory("cloudflare");
          builder.rimraf(target);
          renameSync(".cloudflare/output/v1", target);
        },
      },
      csrf: {
        // OAuth token and device endpoints accept cross-origin form requests. The
        // production hook in src/hooks.server.ts is the single CSRF gate so it can
        // exempt only those endpoints while rejecting cross-site forms elsewhere.
        trustedOrigins: ["*"],
      },
      files: { assets: "public" },
      version: {
        name:
          buildCommit && /^[0-9a-f]{40}$/.test(buildCommit)
            ? buildCommit
            : Date.now().toString(),
      },
    }),
  ],
  ssr: {
    resolve: {
      conditions:
        command === "serve" ? ["node", "development"] : ["cloudflare"],
    },
    external: [
      "better-auth",
      "@better-auth/oauth-provider",
      "@better-auth/mcp",
      "@better-auth/cimd",
    ],
  },
}));
