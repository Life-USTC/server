import { bindings, defineConfig, type WorkerConfig } from "@cloudflare/config";
import { unstable_readConfig } from "wrangler";

// Vite runs the SvelteKit app alone. Wrangler preview also loads the outer
// Worker, including its exported Durable Object classes.
function localBindings(dev: ReturnType<typeof unstable_readConfig>) {
  const env: NonNullable<WorkerConfig["env"]> = {};
  for (const [key, value] of Object.entries(dev.vars ?? {})) {
    env[key] =
      typeof value === "string" ? bindings.text(value) : bindings.json(value);
  }
  for (const { binding, id, localConnectionString } of dev.hyperdrive) {
    env[binding] = bindings.hyperdrive({
      id,
      dev: { connectionString: localConnectionString },
    });
  }
  for (const { binding, id } of dev.kv_namespaces)
    env[binding] = bindings.kv({ id });
  for (const { binding, bucket_name } of dev.r2_buckets)
    env[binding] = bindings.r2({ name: bucket_name });
  for (const { binding, database_id } of dev.d1_databases)
    env[binding] = bindings.d1({ id: database_id });
  for (const { name, namespace_id, simple } of dev.ratelimits)
    env[name] = bindings.rateLimit({ namespace: namespace_id, simple });
  for (const { binding, queue } of dev.queues.producers ?? [])
    env[binding] = bindings.queue({ name: queue });
  if (dev.images?.binding) env[dev.images.binding] = bindings.images();
  if (dev.version_metadata)
    env[dev.version_metadata.binding] = bindings.versionMetadata();
  return env;
}

export default defineConfig(() => {
  // Vite's --mode selects an env file independently of dev or build.
  const local = process.env.NODE_ENV?.trim() === "development";
  const config = unstable_readConfig({
    config: local ? "wrangler.dev.jsonc" : "wrangler.jsonc",
  });
  if (!config.compatibility_date)
    throw new Error("Missing Worker compatibility date");
  return {
    worker: {
      name: "life-ustc-sveltekit",
      compatibilityDate: config.compatibility_date,
      compatibilityFlags: config.compatibility_flags,
      env: local ? localBindings(config) : {},
    },
  };
});
