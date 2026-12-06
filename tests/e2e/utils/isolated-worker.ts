import { type ChildProcess, fork } from "node:child_process";
import { createHmac } from "node:crypto";
import {
  createWriteStream,
  mkdirSync,
  mkdtempSync,
  readFileSync,
} from "node:fs";
import { access, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { type APIRequestContext, test as base } from "@playwright/test";
import { getCookies } from "better-auth/cookies";
import type { unstable_startWorker } from "wrangler";
import {
  begin,
  profilePlaywright,
  setCase,
  span,
} from "../../ci/ci-profile.mjs";
import {
  type DatabaseTemplate,
  databaseConnectionsFromEnvironment,
  type IsolatedDatabase,
  type OwnedDatabaseTemplate,
  ownDatabaseTemplate,
  ownIsolatedDatabase,
} from "../../shared/isolated-database-lifecycle";
import { getWorkerProcessEnvironment } from "./worker-database-env";

// A CI job has one Playwright invocation in its own network namespace. Each
// worker runs cases serially and tears down its process group before reuse.
// Keep listeners below the kernel's ephemeral range, used by clients/inspectors.
function privateWorkerPort(workerIndex: number) {
  const base = process.env.E2E_WORKER_PORT_BASE;
  if (!base) return 0;
  const port = Number(base) + workerIndex;
  const ephemeralStart = Number(
    readFileSync("/proc/sys/net/ipv4/ip_local_port_range", "utf8").split(
      /\s+/,
    )[0],
  );
  if (
    !/^\d+$/.test(base) ||
    !Number.isSafeInteger(port) ||
    Number(base) < 1024 ||
    port >= ephemeralStart
  )
    throw new Error(
      "Private Worker port must be below the ephemeral port range",
    );
  return port;
}

const authSecret = "e2e-dev-secret-not-for-production";
type Cookie = { name: string; value: string; url: string };
type Actor = { id: string; cookie: Cookie; request: APIRequestContext };
export type IsolatedWorker = {
  origin: string;
  database: IsolatedDatabase;
  outboundJsonObservations: { matched: string[]; rejected: string[] };
  createActor: (options?: { isAdmin?: boolean }) => Promise<Actor>;
  createSession: (userId: string) => Promise<Actor>;
};

function withTimeout<T>(promise: Promise<T>, ms: number, message: string) {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}
async function stopWorker(child: ChildProcess, exited: Promise<void>) {
  function stopProcessGroup() {
    if (!child.pid) return;
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
    }
  }
  let sendError: unknown;
  if (child.exitCode === null && child.signalCode === null && child.connected) {
    try {
      child.send({ type: "stop" });
    } catch (error) {
      sendError = error;
      child.kill("SIGTERM");
    }
  }
  try {
    await withTimeout(
      exited,
      15_000,
      "Private Worker did not stop within 15 seconds",
    );
  } catch (error) {
    stopProcessGroup();
    await exited;
    throw error;
  } finally {
    // A closed leader can leave workerd alive after an early crash. Always
    // terminate the owned group before deleting its database and persistence.
    stopProcessGroup();
  }
  if (sendError) throw sendError;
  if (child.exitCode !== null && child.exitCode !== 0)
    throw new Error(
      `Private Worker exited with code ${child.exitCode}; see isolated-worker.log`,
    );
}

/**
 * Application HTTP/browser cases, including anonymous reads, own their DB,
 * workerd process, origin and storage: reads can populate caches or queue work.
 * Arrange/observe with database.owner; createActor/createSession bypass sign-in.
 * Self-contained platform tests can own a separate Wrangler harness without DB.
 */
export const test = base.extend<
  {
    isolatedWorker: IsolatedWorker;
    workerBindings: Record<string, string>;
    workerOutboundJson:
      | { url: string; json: unknown; status?: number }
      | { url: string; json: unknown; status?: number }[]
      | undefined;
    workerOutboundRejectOrigins: string[];
    _workerResources: { start: () => Promise<IsolatedWorker> };
  },
  {
    databaseTemplate: DatabaseTemplate;
    _templateResources: OwnedDatabaseTemplate;
  }
>({
  playwright: [
    async ({ playwright }, use) => {
      await profilePlaywright(playwright, use);
    },
    { scope: "worker" },
  ],
  workerBindings: {},
  workerOutboundJson: [undefined, { option: true }],
  workerOutboundRejectOrigins: [[], { option: true }],
  _templateResources: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright requires destructured fixture dependencies.
    async ({}, use, workerInfo) => {
      mkdirSync(workerInfo.project.outputDir, { recursive: true });
      const template = ownDatabaseTemplate(
        databaseConnectionsFromEnvironment(process.env),
      );
      const errors: unknown[] = [];
      try {
        await use(template);
      } catch (error) {
        errors.push(error);
      }
      const cleanup = await Promise.allSettled([template.dispose()]);
      errors.push(
        ...cleanup.flatMap((result) =>
          result.status === "rejected" ? [result.reason] : [],
        ),
      );
      if (errors.length === 1) throw errors[0];
      if (errors.length)
        throw new AggregateError(errors, "Database template fixture failed");
    },
    { scope: "worker", timeout: 60_000 },
  ],
  databaseTemplate: [
    async ({ _templateResources }, use) => {
      await _templateResources.initialize();
      await use(_templateResources);
    },
    { scope: "worker", timeout: 60_000 },
  ],
  _workerResources: [
    async (
      {
        databaseTemplate,
        playwright,
        workerBindings,
        workerOutboundJson,
        workerOutboundRejectOrigins,
      },
      use,
      testInfo,
    ) => {
      setCase(testInfo.testId);
      const lifecycle = begin("case.lifecycle", { case: testInfo.testId });
      const database = ownIsolatedDatabase(databaseTemplate);
      const abort = new AbortController();
      let starting: Promise<IsolatedWorker> | undefined;
      let directory: string | undefined;
      let child: ChildProcess | undefined;
      let exited: Promise<void> | undefined;
      const requests: APIRequestContext[] = [];
      const acquisitions = new Set<Promise<Actor>>();
      function acquire(operation: () => Promise<Actor>): Promise<Actor> {
        // Register ownership before asynchronous allocation can begin. Callers
        // that resume after native teardown must not allocate new resources.
        const pending = Promise.resolve().then(() => {
          abort.signal.throwIfAborted();
          return operation();
        });
        acquisitions.add(pending);
        void pending.then(
          () => acquisitions.delete(pending),
          () => acquisitions.delete(pending),
        );
        return pending;
      }
      const log = createWriteStream(testInfo.outputPath("isolated-worker.log"));
      const failures: unknown[] = [];
      const outboundJsonObservations = {
        matched: [] as string[],
        rejected: [] as string[],
      };
      log.on("error", (error) => failures.push(error));
      const logClosed = new Promise<void>((resolve) =>
        log.once("close", resolve),
      );
      const start = () => {
        if (starting) throw new Error("Private Worker was started twice");
        starting = (async () => {
          abort.signal.throwIfAborted();
          const entrypoint = resolve(".svelte-kit/test-worker/entry.mjs");
          await access(entrypoint).catch((cause) => {
            throw new Error(
              "Prebuilt test Worker is unavailable. Run bun run build:test-worker after bun run build.",
              { cause },
            );
          });
          await span("db.initialize", () => database.initialize(abort.signal), {
            case: testInfo.testId,
          });
          abort.signal.throwIfAborted();
          directory = mkdtempSync(join(tmpdir(), "life-ustc-worker-"));
          const requestedPort = privateWorkerPort(testInfo.workerIndex);
          const expectedOrigin = requestedPort
            ? `http://localhost:${requestedPort}`
            : undefined;
          let port: number | undefined;
          const environment = getWorkerProcessEnvironment({
            ...process.env,
            FUNCTION_OWNER_DATABASE_URL: database.connections.owner,
            DATABASE_URL: database.connections.app,
            AUTH_DATABASE_URL: database.connections.auth,
            MAINTENANCE_DATABASE_URL: database.connections.maintenance,
            CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE:
              database.connections.app,
            CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE_AUTH:
              database.connections.auth,
            CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE_MAINTENANCE:
              database.connections.maintenance,
            WRANGLER_SEND_METRICS: "false",
            WRANGLER_LOG_PATH: testInfo.outputPath("wrangler.log"),
          });
          const forkReady = begin("worker.fork_to_ready", {
            case: testInfo.testId,
          });
          child = fork(
            resolve("tests/ci/fixtures/isolated-worker-process.mjs"),
            [],
            {
              // Wrangler's project-local bundles must also belong to this case,
              // including when a killed child cannot remove them itself.
              cwd: directory,
              env: {
                ...environment,
                CI_PROFILE_DIR: process.env.CI_PROFILE_DIR,
                CI_PROFILE_CASE: testInfo.testId,
              },
              detached: true,
              execArgv: [],
              silent: true,
            },
          );
          for (const stream of [child.stdout, child.stderr]) {
            stream
              ?.on("error", (error) => failures.push(error))
              .pipe(log, {
                end: false,
              });
          }
          // close follows actual process exit AND stdio closure. IPC errors
          // are observations, never evidence that a live child has stopped.
          exited = new Promise<void>((resolve) =>
            child?.once("close", () => resolve()),
          );
          child.on("error", (error) => failures.push(error));
          const ready = new Promise<void>((resolve, reject) => {
            child?.once("error", reject);
            child?.once("exit", (code, signal) =>
              reject(
                new Error(
                  `Private Worker exited before ready (${code ?? signal})`,
                ),
              ),
            );
            child?.on(
              "message",
              (message: {
                type?: string;
                port?: number;
                message?: string;
                matched?: boolean;
                url?: string;
              }) => {
                if (
                  message.type === "outbound-json" &&
                  typeof message.url === "string" &&
                  typeof message.matched === "boolean"
                ) {
                  outboundJsonObservations[
                    message.matched ? "matched" : "rejected"
                  ].push(message.url);
                }
                if (message.type === "error")
                  reject(new Error(message.message));
                if (message.type === "ready") {
                  if (
                    !Number.isInteger(message.port) ||
                    !message.port ||
                    message.port < 1 ||
                    message.port > 65535
                  )
                    reject(
                      new Error("Private Worker reported an invalid port"),
                    );
                  else {
                    port = message.port;
                    resolve();
                  }
                }
              },
            );
          });
          void ready.catch(() => undefined);
          const cancelled = new Promise<never>((_, reject) => {
            abort.signal.addEventListener(
              "abort",
              () => reject(abort.signal.reason),
              { once: true },
            );
          });
          void cancelled.catch(() => undefined);
          abort.signal.throwIfAborted();
          const options: Parameters<typeof unstable_startWorker>[0] = {
            config: resolve("wrangler.e2e.jsonc"),
            entrypoint,
            build: {
              bundle: true,
              moduleRules: [{ type: "ESModule", globs: ["**/*.js"] }],
              findAdditionalModules: true,
              moduleRoot: resolve(".svelte-kit/test-worker"),
            },
            envFiles: [],
            bindings: Object.fromEntries(
              Object.entries({
                ...workerBindings,
                ...(expectedOrigin
                  ? { APP_PUBLIC_ORIGIN: expectedOrigin }
                  : {}),
              }).map(([name, value]) => [
                name,
                { type: "plain_text" as const, value },
              ]),
            ),
            dev: {
              remote: false,
              server: { hostname: "127.0.0.1", port: requestedPort },
              inspector: { port: 0 },
              persist: directory,
              logLevel: "error",
              watch: false,
              generateTypes: false,
            },
          };
          child.send({
            type: "start",
            options,
            expectedOrigin,
            outboundJson: workerOutboundJson,
            rejectOrigins: workerOutboundRejectOrigins,
          });
          await withTimeout(
            Promise.race([ready, cancelled]),
            60_000,
            "Private Worker startup timed out; see isolated-worker.log",
          );
          forkReady();
          abort.signal.throwIfAborted();
          const origin = `http://localhost:${port}`;
          abort.signal.throwIfAborted();
          const health = await span(
            "worker.health",
            () =>
              fetch(`${origin}/api/health`, {
                signal: abort.signal,
              }),
            { case: testInfo.testId },
          );
          const healthBody = await health.text();
          abort.signal.throwIfAborted();
          if (health.status !== 200 || healthBody !== "ok\n")
            throw new Error(
              `Private Worker failed health check: ${health.status} ${healthBody.slice(0, 300)}`,
            );
          async function createSession(id: string): Promise<Actor> {
            abort.signal.throwIfAborted();
            await database.owner.user.findUniqueOrThrow({ where: { id } });
            abort.signal.throwIfAborted();
            const sessionToken = crypto.randomUUID();
            await database.owner.session.create({
              data: {
                userId: id,
                sessionToken,
                expires: new Date(Date.now() + 60 * 60 * 1000),
              },
            });
            abort.signal.throwIfAborted();
            const signature = createHmac("sha256", authSecret)
              .update(sessionToken)
              .digest("base64");
            const cookie = {
              name: getCookies({ baseURL: origin }).sessionToken.name,
              value: encodeURIComponent(`${sessionToken}.${signature}`),
              url: origin,
            };
            const request = await playwright.request.newContext({
              baseURL: origin,
              extraHTTPHeaders: {
                cookie: `${cookie.name}=${cookie.value}`,
                origin,
              },
            });
            // A context can arrive after cancellation. Own it before rejecting
            // so teardown can dispose it after all acquisitions have settled.
            requests.push(request);
            abort.signal.throwIfAborted();
            return { id, cookie, request };
          }
          return {
            origin,
            database,
            outboundJsonObservations,
            createSession: (id) => acquire(() => createSession(id)),
            createActor: ({ isAdmin = false } = {}) =>
              acquire(async () => {
                const id = crypto.randomUUID();
                await database.owner.user.create({
                  data: {
                    id,
                    email: `${id}@isolated-worker.test`,
                    emailVerified: true,
                    username: `iw${id.replaceAll("-", "").slice(0, 17)}`,
                    name: "Isolated Worker actor",
                    isAdmin,
                  },
                });
                abort.signal.throwIfAborted();
                return createSession(id);
              }),
          };
        })();
        void starting.catch(() => undefined);
        return starting;
      };
      try {
        // Register native teardown before the dependent fixture allocates or waits.
        await use({ start });
      } catch (error) {
        failures.push(error);
      }
      {
        abort.abort(new Error("Private Worker resources disposed"));
        await starting?.catch(() => undefined);
        // Do not snapshot request contexts or drop the database while a delayed
        // actor/session acquisition can still commit or return a new context.
        await Promise.allSettled([...acquisitions]);
        const results = await Promise.allSettled(
          requests.map((request) => request.dispose()),
        );
        // The child must have stopped before FORCE drop; otherwise deferred work
        // could reconnect to a database after fixture cleanup has begun.
        if (child && exited) {
          try {
            const workerChild = child;
            const workerExited = exited;
            await span(
              "worker.stop",
              () => stopWorker(workerChild, workerExited),
              {
                case: testInfo.testId,
              },
            );
          } catch (error) {
            results.push({ status: "rejected", reason: error });
          }
        }
        log.end();
        await logClosed;
        results.push(
          ...(await Promise.allSettled([
            span("db.dispose", () => database.dispose(), {
              case: testInfo.testId,
            }),
            ...(directory
              ? [
                  span(
                    "worker.remove_persistence",
                    () =>
                      rm(String(directory), { recursive: true, force: true }),
                    { case: testInfo.testId },
                  ),
                ]
              : []),
          ])),
        );
        const errors = failures.concat(
          results.flatMap((result) =>
            result.status === "rejected" ? [result.reason] : [],
          ),
        );
        lifecycle(errors.length === 0);
        setCase(undefined);
        if (errors.length === 1) throw errors[0];
        if (errors.length)
          throw new AggregateError(errors, "Private Worker lifecycle failed");
      }
    },
    { timeout: 90_000 },
  ],
  isolatedWorker: [
    async ({ _workerResources }, use) => {
      await use(await _workerResources.start());
    },
    { timeout: 90_000 },
  ],
  baseURL: async ({ isolatedWorker }, use) => {
    await use(isolatedWorker.origin);
  },
});
