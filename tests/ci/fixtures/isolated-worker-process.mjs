import { MockAgent, setGlobalDispatcher } from "undici";
import { createTestHarness } from "wrangler";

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
async function start(options, outboundJson, rejectOrigins = []) {
  server = createTestHarness(options);
  const { url } = await server.listen();
  const origin = `http://localhost:${url.port}`;
  await server.update({
    ...options,
    workers: options.workers.map((worker) => ({
      ...worker,
      vars: { ...worker.vars, APP_PUBLIC_ORIGIN: origin },
    })),
  });
  // Harness initialization may perform tool requests; mocks belong to app traffic.
  mockNetwork(outboundJson, rejectOrigins);
  return Number(url.port);
}
function stop(debug = false) {
  stopping ??= (async () => {
    await starting?.catch(() => undefined);
    if (debug) server?.debug();
    await server?.close();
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
    );
    void starting.then(
      (port) => process.connected && process.send?.({ type: "ready", port }),
      async (error) => {
        console.error(error);
        if (process.connected)
          process.send?.({ type: "error", message: String(error) });
        await stop(true);
        process.exitCode = 1;
        if (process.connected) process.disconnect();
      },
    );
  }
  if (message.type === "stop") {
    void stop(message.debug).finally(() => {
      if (process.connected) process.disconnect();
    });
  }
});
process.on("disconnect", () => void stop());
process.on("SIGTERM", () => void stop().finally(() => process.exit()));
