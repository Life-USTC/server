import { fileURLToPath } from "node:url";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config.ts";

export default defineConfig((environment) =>
  mergeConfig(viteConfig(environment), {
    server: { host: "127.0.0.1" },
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url)),
        "#lib": fileURLToPath(new URL("./src/lib", import.meta.url)),
      },
    },
    test: {
      include: ["tests/components/**/*.test.ts"],
      attachmentsDir: ".agent-work/component-artifacts",
      setupFiles: ["vitest-browser-svelte", "./tests/components/setup.ts"],
      browser: {
        enabled: true,
        headless: true,
        provider: playwright(),
        instances: [{ browser: "chromium" }],
      },
    },
  }),
);
