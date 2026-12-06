import { once } from "node:events";
import { getCompileCacheDir } from "node:module";
import { MockAgent, setGlobalDispatcher } from "undici";
import { emit, span } from "../ci-profile.mjs";

emit("child.boot", { compile_cache: getCompileCacheDir() ?? null });

let server;
let network;
let starting;
let stopping;

function mockNetwork(outboundJson, rejectOrigins) {
  if (!outboundJson && !rejectOrigins.length) return;
  network = new MockAgent();
  setGlobalDispatcher(network);
  for (const { url, json, status = 200 } of outboundJson
    ? Array.isArray(outboundJson)
      ? outboundJson
      : [outboundJson]
    : []) {
    const target = new URL(url);
    network
      .get(target.origin)
      .intercept({ path: target.pathname + target.search, method: "GET" })
      .reply(() => {
        process.send?.({ type: "outbound-json", matched: true, url });
        return {
          statusCode: status,
          data: JSON.stringify(json),
          responseOptions: { headers: { "content-type": "application/json" } },
        };
      })
      .persist();
  }
  for (const origin of rejectOrigins) {
    network
      .get(origin === "*" ? /.*/ : origin)
      .intercept({ path: /.*/, method: /.*/ })
      .reply((options) => {
        process.send?.({
          type: "outbound-json",
          matched: false,
          url: `${options.origin}${options.path}`,
        });
        throw new Error("Unexpected request to an owned provider origin");
      })
      .persist();
  }
}
async function start(
  options,
  outboundJson,
  rejectOrigins = [],
  expectedOrigin,
) {
  const { unstable_startWorker } = await span(
    "wrangler.import",
    () => import("wrangler"),
  );
  server = await span("wrangler.construct", () =>
    unstable_startWorker({
      ...options,
      dev: {
        ...options.dev,
        outboundService: (request) => globalThis.fetch(request.url, request),
      },
    }),
  );
  // Listener readiness precedes runtime reload; wait for the SDK event as well.
  const initialReload = once(server.raw, "reloadComplete");
  await span("worker.initial_reload", async () => {
    await server.ready;
    await initialReload;
  });
  const url = await server.url;
  const origin = `http://localhost:${url.port}`;
  if (expectedOrigin) {
    if (
      origin !== expectedOrigin ||
      options.bindings.APP_PUBLIC_ORIGIN?.value !== origin
    )
      throw new Error(
        "Private Worker origin differs from its reserved listener",
      );
    emit("worker.origin_configured_once", { port: Number(url.port) });
    mockNetwork(outboundJson, rejectOrigins);
    return Number(url.port);
  }
  const reloaded = once(server.raw, "reloadComplete");
  const finishPatch = (await import("../ci-profile.mjs")).begin(
    "worker.origin_reload",
  );
  const updated = await server.patchConfig({
    bindings: {
      ...options.bindings,
      APP_PUBLIC_ORIGIN: { type: "plain_text", value: origin },
    },
  });
  if (!updated) throw new Error("Private Worker origin update failed");
  await reloaded;
  finishPatch();
  // Runtime initialization may perform tool requests; mocks belong to app traffic.
  mockNetwork(outboundJson, rejectOrigins);
  return Number(url.port);
}
function stop() {
  stopping ??= (async () => {
    await starting?.catch(() => undefined);
    await span("worker.sdk_dispose", () => server?.dispose());
    await network?.close();
  })();
  return stopping;
}
process.on("message", (message) => {
  if (message.type === "start" && !starting) {
    starting = start(
      message.options,
      message.outboundJson,
      message.rejectOrigins,
      message.expectedOrigin,
    );
    void starting.then(
      (port) => process.connected && process.send?.({ type: "ready", port }),
      async (error) => {
        console.error(error);
        if (process.connected)
          process.send?.({ type: "error", message: String(error) });
        await stop();
        process.exitCode = 1;
        if (process.connected) process.disconnect();
      },
    );
  }
  if (message.type === "stop") {
    void stop().finally(() => {
      if (process.connected) process.disconnect();
    });
  }
});
process.on("disconnect", () => void stop());
process.on("SIGTERM", () => void stop().finally(() => process.exit()));
