import adapterCloudflare from "@sveltejs/adapter-cloudflare";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";
import "dotenv/config";
import { copyFileSync, mkdirSync } from "node:fs";
import { basename, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { sveltekit } from "@sveltejs/kit/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

function prismaWasmModulePlugin() {
  const wasmFile = "query_compiler_fast_bg.wasm";
  const wasmModuleSuffix = `${wasmFile}?module`;
  let resolvedWasmPath: string | null = null;

  return {
    name: "prisma-wasm-module",
    apply: "build" as const,
    enforce: "pre" as const,
    resolveId(source: string, importer?: string) {
      if (!source.endsWith(wasmModuleSuffix) || !importer) return null;
      resolvedWasmPath = fileURLToPath(
        new URL(source.slice(0, -"?module".length), pathToFileURL(importer)),
      );
      // Keep the import beside the compiler chunk, where generateBundle copies it.
      return { id: `./${wasmModuleSuffix}`, external: true };
    },
    generateBundle() {
      if (!resolvedWasmPath) return;
      const outputPath = `.svelte-kit/output/server/chunks/${basename(
        resolvedWasmPath,
      )}`;
      mkdirSync(dirname(outputPath), { recursive: true });
      copyFileSync(resolvedWasmPath, outputPath);
    },
  };
}

const FONT_ASSET_PATTERN = /\.(?:eot|otf|ttf|woff2?)(?:\?.*)?$/i;

// Expose the deployed commit through SvelteKit’s /_app/version.json.
const buildCommit = process.env.WORKERS_CI_COMMIT_SHA?.trim();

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
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  build: {
    assetsInlineLimit: (path) =>
      FONT_ASSET_PATTERN.test(path) ? false : undefined,
  },
  environments: {
    client: {
      build: {
        rolldownOptions: {
          output: {
            codeSplitting: {
              groups: [
                {
                  // Small shell/read helpers otherwise become separate requests.
                  // Keep Svelte runtime and feature UI outside this plain utility group.
                  name: "shell-primitives",
                  test: /[\\/]src[\\/]lib[\\/](?:browser[\\/]local-storage|navigation[\\/]internal-routes)\.ts$/,
                },
                {
                  // Collection pages share these layout and filter wrappers;
                  // bundle them together to avoid a request per small component.
                  name: "collection-primitives",
                  test: /[\\/]src[\\/]lib[\\/]components[\\/](?:CollectionEmpty\.svelte|MobileListCard\.svelte|ResponsiveCollection\.svelte|collection-responsive-breakpoint\.ts|PageLayout\.svelte|SearchField\.svelte|FilterToolbar\.svelte)$/,
                },
              ],
            },
          },
        },
      },
    },
  },
  plugins: [
    prismaWasmModulePlugin(),
    tailwindcss(),
    sveltekit({
      inlineStyleThreshold: 1024,
      preprocess: vitePreprocess(),
      adapter: adapterCloudflare({
        config: "wrangler.adapter.jsonc",
        platformProxy: { configPath: "wrangler.dev.jsonc" },
      }),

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
