import { AsyncLocalStorage } from "node:async_hooks";
import { subscribe } from "node:diagnostics_channel";
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { performance } from "node:perf_hooks";

const directory = process.env.CI_PROFILE_DIR;
const rows = [];
let activeCase;
export function setCase(value) {
  activeCase = value;
}
const role = process.argv.some((a) => a.includes("profile-system"))
  ? "profiler"
  : process.argv.some((a) => a.includes("isolated-worker-process"))
    ? "wrangler-node"
    : "test-node";
if (directory) mkdirSync(directory, { recursive: true });
function flush() {
  if (directory && rows.length)
    appendFileSync(
      join(directory, `events-${process.pid}.jsonl`),
      rows.splice(0).join("\n") + "\n",
    );
}
export function emit(name, fields = {}) {
  if (!directory) return;
  rows.push(
    JSON.stringify({
      name,
      pid: process.pid,
      role,
      case: process.env.CI_PROFILE_CASE ?? activeCase,
      time_ms: performance.timeOrigin + performance.now(),
      ...fields,
    }),
  );
  if (rows.length >= 128) flush();
}
export function begin(name, fields = {}) {
  if (!directory) return () => {};
  const start = performance.timeOrigin + performance.now();
  const cpu = process.cpuUsage();
  return (ok = true) =>
    emit(name, {
      start_ms: start,
      duration_ms: performance.timeOrigin + performance.now() - start,
      self_cpu_us: process.cpuUsage(cpu),
      ok,
      ...fields,
    });
}
export async function span(name, action, fields = {}) {
  const end = begin(name, fields);
  try {
    const result = await action();
    end();
    return result;
  } catch (error) {
    end(false);
    throw error;
  }
}
export const enabled = Boolean(directory);
if (directory) {
  const pending = new WeakMap();
  subscribe("undici:request:create", ({ request }) =>
    pending.set(request, { start: performance.now() }),
  );
  subscribe("undici:request:headers", ({ request, response }) => {
    const item = pending.get(request);
    if (item) item.status_code = response.statusCode;
  });
  for (const [channel, ok] of [
    ["undici:request:trailers", true],
    ["undici:request:error", false],
  ]) {
    subscribe(channel, ({ request, error }) => {
      const item = pending.get(request);
      if (!item) return;
      pending.delete(request);
      let host;
      try {
        host = new URL(String(request.origin)).hostname;
      } catch {
        host = "unknown";
      }
      emit("node.http", {
        host,
        method: request.method,
        status_code: item.status_code,
        error_code: error?.code,
        ...(host === "workers.cloudflare.com"
          ? { path: new URL(request.path, String(request.origin)).pathname }
          : {}),
        duration_ms: performance.now() - item.start,
        ok,
      });
    });
  }
  const timer = setInterval(flush, 1000);
  timer.unref();
  process.once("exit", () => {
    emit("process.final", {
      cpu_us: process.cpuUsage(),
      resource: process.resourceUsage(),
    });
    flush();
  });
}
const browsers = new WeakSet();
const contexts = new WeakSet();
function observe(context) {
  if (contexts.has(context)) return;
  contexts.add(context);
  const contextCase = activeCase;
  const pages = new WeakSet();
  const page = (p) => {
    if (pages.has(p)) return;
    pages.add(p);
    const record = (request, ok) => {
      let host;
      try {
        host = new URL(request.url()).hostname;
      } catch {
        return;
      }
      const timing = request.timing();
      emit("browser.http", {
        case: contextCase,
        host,
        method: request.method(),
        resource_type: request.resourceType(),
        timing,
        ok,
      });
    };
    p.on("requestfinished", (r) => record(r, true));
    p.on("requestfailed", (r) => record(r, false));
  };
  context.on("page", page);
  context.pages().forEach(page);
}
function instrument(browser) {
  if (browsers.has(browser)) return browser;
  browsers.add(browser);
  for (const name of ["newContext", "newPage"]) {
    const original = browser[name].bind(browser);
    browser[name] = async (...args) => {
      const result = await span(`browser.${name}`, () => original(...args));
      observe(name === "newPage" ? result.context() : result);
      return result;
    };
  }
  return browser;
}
export async function profilePlaywright(playwright, use) {
  if (!directory) return use(playwright);
  const restore = [];
  const requests = playwright.request;
  const originalContext = requests.newContext;
  const nested = new AsyncLocalStorage();
  requests.newContext = async function (...args) {
    const context = await originalContext.apply(this, args);
    for (const method of [
      "get",
      "post",
      "put",
      "patch",
      "delete",
      "head",
      "fetch",
    ]) {
      const original = context[method];
      context[method] = function (...values) {
        if (nested.getStore()) return original.apply(this, values);
        return nested.run(true, () =>
          span("api.http", () => original.apply(this, values), { method }),
        );
      };
    }
    return context;
  };
  restore.push(() => (requests.newContext = originalContext));
  for (const name of ["chromium", "firefox", "webkit"]) {
    const type = playwright[name];
    const original = type.launch;
    type.launch = async function (...args) {
      return instrument(
        await span("browser.launch", () => original.apply(this, args)),
      );
    };
    restore.push(() => (type.launch = original));
  }
  try {
    return await use(playwright);
  } finally {
    for (const restoreMethod of restore) restoreMethod();
  }
}
