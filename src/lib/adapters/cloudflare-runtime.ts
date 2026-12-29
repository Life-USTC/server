import { AsyncLocalStorage } from "node:async_hooks";
import type { CatalogGenerationNamespace } from "../cache/catalog-generation-protocol";

export type CloudflareR2Object = {
  body?: ReadableStream<Uint8Array>;
  checksums?: { sha256?: ArrayBuffer };
  customMetadata?: Record<string, string>;
  etag?: string;
  httpMetadata?: { contentType?: string };
  range?: { offset?: number; length?: number; suffix?: number };
  size: number;
  version?: string;
};

export type CloudflareR2Bucket = {
  delete(key: string | string[]): Promise<void>;
  get(
    key: string,
    options?: { range: { offset: number; length: number } },
  ): Promise<
    (CloudflareR2Object & { body: ReadableStream<Uint8Array> }) | null
  >;
  get(
    key: string,
    options: { onlyIf: Headers; range?: { offset: number; length: number } },
  ): Promise<CloudflareR2Object | null>;
  head(key: string): Promise<CloudflareR2Object | null>;
  list(options: {
    prefix: string;
    startAfter?: string;
    limit: number;
    include?: ["httpMetadata"];
  }): Promise<{
    objects: (CloudflareR2Object & { key: string })[];
    truncated: boolean;
  }>;
  put(
    key: string,
    value:
      | ReadableStream<Uint8Array>
      | ArrayBuffer
      | ArrayBufferView
      | string
      | null,
    options?: {
      customMetadata?: Record<string, string>;
      httpMetadata?: { contentType?: string };
      sha256?: ArrayBuffer | string;
      onlyIf?: { etagDoesNotMatch?: string; etagMatches?: string };
    },
  ): Promise<unknown>;
};

export type CloudflareImageTransformationResult = {
  contentType(): string;
  image(): ReadableStream<Uint8Array>;
  response(): Response;
};

export type CloudflareImageTransformer = {
  output(options: {
    format: "image/webp";
    quality?: number;
  }): Promise<CloudflareImageTransformationResult>;
  transform(options: {
    fit: "cover" | "scale-down";
    gravity?: "auto" | "center" | "face";
    height: number;
    width: number;
  }): CloudflareImageTransformer;
};

export type CloudflareImagesBinding = {
  input(stream: ReadableStream<Uint8Array>): CloudflareImageTransformer;
};

export type CloudflareAnalyticsEngineDataPoint = {
  blobs?: ((ArrayBuffer | string) | null)[];
  doubles?: number[];
  indexes?: ((ArrayBuffer | string) | null)[];
};

export type CloudflareAnalyticsEngineDataset = {
  writeDataPoint(event?: CloudflareAnalyticsEngineDataPoint): void;
};

export type CloudflareRateLimiter = {
  limit(options: { key: string }): Promise<{ success: boolean }>;
};

export type CloudflareAssetsBinding = {
  fetch(request: Request): Promise<Response>;
};

type CloudflareExecutionContext = {
  tracing?: CloudflareTracing;
  waitUntil(promise: Promise<unknown>): void;
};

export type CloudflareCache = {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
};

type CloudflareCacheStorage = {
  open(name: string): Promise<CloudflareCache>;
};

type CloudflareTaskScheduler = (promise: Promise<unknown>) => void;

export type CloudflareTraceSpan = {
  readonly isTraced: boolean;
  setAttribute(key: string, value?: boolean | number | string): void;
};

type CloudflareTracing = {
  enterSpan<T>(name: string, callback: (span: CloudflareTraceSpan) => T): T;
};

export type CloudflareQueueSendOptions = {
  contentType?: string;
  delaySeconds?: number;
};

export type CloudflareQueue = {
  send(message: unknown, options?: CloudflareQueueSendOptions): Promise<void>;
  sendBatch?(
    messages: Array<{ body: unknown; options?: CloudflareQueueSendOptions }>,
  ): Promise<void>;
};

export type CloudflareKVNamespace = {
  delete(key: string): Promise<void>;
  get<T = unknown>(
    key: string,
    options: { cacheTtl?: number; type: "json" },
  ): Promise<T | null>;
  getWithMetadata?<M>(
    key: string,
    options: { cacheTtl: number; type: "stream" },
  ): Promise<{ value: ReadableStream<Uint8Array> | null; metadata: M | null }>;
  put(
    key: string,
    value: string,
    options?: { expirationTtl?: number; metadata?: object },
  ): Promise<void>;
};

type CloudflareVectorIndex = {
  upsert(
    rows: { id: string; namespace?: string; values: number[] }[],
  ): Promise<{ mutationId: string }>;
  query(
    values: number[],
    options: { namespace?: string; topK: number; returnValues: true },
  ): Promise<{ matches: { id: string; score: number }[] }>;
};

type CloudflareRuntimeEnv = Record<string, unknown> & {
  ANALYTICS?: CloudflareAnalyticsEngineDataset;
  AUDIT_LOG_WRITES?: CloudflareQueue;
  ASSETS?: CloudflareAssetsBinding;
  CALENDAR_EXPORT_REBUILD?: CloudflareQueue;
  CALENDAR_EXPORTS?: CloudflareKVNamespace;
  AI?: {
    toMarkdown?(
      file: { name: string; blob: Blob },
      options: {
        conversionOptions: {
          output: { format: "text" };
          pdf: { metadata: false };
        };
      },
    ): Promise<
      | { format: "text" | "markdown"; data: string }
      | { format: "error"; error: string }
    >;
    fetch?(url: string, init: RequestInit): Promise<Response>;
    run(
      model: "@cf/baai/bge-m3",
      input: { text: string[] },
    ): Promise<{ data?: number[][] }>;
  };
  OTLP?: { ingest(payload: Record<string, unknown>): Promise<Response> };
  AGENT_VECTORS?: CloudflareVectorIndex;
  PUBLICATION_VECTORS?: CloudflareVectorIndex;
  PUBLIC_CACHE?: CloudflareKVNamespace;
  CATALOG_GENERATIONS?: CatalogGenerationNamespace;
  HYPERDRIVE?: {
    connectionString?: unknown;
  };
  HYPERDRIVE_AUTH?: {
    connectionString?: unknown;
  };
  HYPERDRIVE_MAINTENANCE?: {
    connectionString?: unknown;
  };
  HYPERDRIVE_SEMESTER_READ?: {
    connectionString?: unknown;
  };
  IMAGES?: CloudflareImagesBinding;
  R2_UPLOADS?: CloudflareR2Bucket;
  R2_PUBLICATIONS?: CloudflareR2Bucket;
  USER_BATCH_WRITE_RATE_LIMITER?: CloudflareRateLimiter;
  USER_WRITE_RATE_LIMITER?: CloudflareRateLimiter;
};

type CloudflareRuntimeContext = {
  // Inherit request metadata across nested hooks without sharing DB lifetimes.
  requestCache: Map<symbol, unknown>;
  cache: Map<symbol, unknown>;
  cacheStorage?: CloudflareCacheStorage;
  cleanups: Set<() => Promise<void> | void>;
  tasks: Set<Promise<unknown>>;
  env?: CloudflareRuntimeEnv;
  request?: CloudflareRequestContext;
  invalidateCatalogRepresentations?: () => Promise<void>;
  scheduleTask?: CloudflareTaskScheduler;
  tracing?: CloudflareTracing;
};

export type CloudflareRequestContext = {
  method: string;
  requestId: string;
  route: string;
};

const globalForCloudflareRuntime = globalThis as typeof globalThis & {
  __lifeUstcCloudflareRuntimeStorage?: AsyncLocalStorage<CloudflareRuntimeContext>;
};

// The outer Worker entry (src/worker.ts) and the SvelteKit server are separate
// bundles, each with its own copy of this module. Keep the request-context
// storage on globalThis so the SvelteKit hooks see the context the Worker
// entry established — adapter-cloudflare 8 no longer passes `event.platform`,
// and the `cloudflare:workers` module does not expose `ctx.exports`, which
// the catalog cache invalidator needs.
const cloudflareRuntimeStorage =
  globalForCloudflareRuntime.__lifeUstcCloudflareRuntimeStorage ??
  new AsyncLocalStorage<CloudflareRuntimeContext>();
globalForCloudflareRuntime.__lifeUstcCloudflareRuntimeStorage =
  cloudflareRuntimeStorage;

function normalizeCloudflareRuntimeEnv(env: unknown) {
  return env && typeof env === "object"
    ? (env as CloudflareRuntimeEnv)
    : undefined;
}

function normalizeCloudflareCacheStorage() {
  const value = (globalThis as typeof globalThis & { caches?: unknown }).caches;
  if (!value || typeof value !== "object" || !("open" in value)) {
    return undefined;
  }
  const cacheStorage = value as Partial<CloudflareCacheStorage>;
  return typeof cacheStorage.open === "function"
    ? (cacheStorage as CloudflareCacheStorage)
    : undefined;
}

function normalizeCloudflareTaskScheduler(
  executionContext: unknown,
): CloudflareTaskScheduler | undefined {
  if (
    !executionContext ||
    typeof executionContext !== "object" ||
    !("waitUntil" in executionContext)
  ) {
    return undefined;
  }
  const context = executionContext as Partial<CloudflareExecutionContext>;
  if (typeof context.waitUntil !== "function") return undefined;

  return (promise) => {
    context.waitUntil?.(promise);
  };
}

function getCurrentCloudflareRuntimeEnv() {
  return cloudflareRuntimeStorage.getStore()?.env;
}

async function cleanupCloudflareRuntimeContext(
  context: CloudflareRuntimeContext,
) {
  // waitUntil work can acquire clients after the response has finished. Keep
  // their request scope alive until all scheduled work (including followups)
  // settles, then disconnect clients and release their cached engine state.
  while (context.tasks.size > 0) {
    await Promise.allSettled([...context.tasks]);
  }
  const cleanupResults = await Promise.allSettled(
    [...context.cleanups].map((cleanup) => Promise.resolve().then(cleanup)),
  );
  context.cache.clear();
  context.cleanups.clear();
  const failures = cleanupResults
    .filter(
      (cleanupResult): cleanupResult is PromiseRejectedResult =>
        cleanupResult.status === "rejected",
    )
    .map((cleanupResult) => cleanupResult.reason);
  if (failures.length === 1) throw failures[0];
  if (failures.length > 1) {
    throw new AggregateError(failures, "Cloudflare runtime cleanup failed");
  }
}

function responseWithRuntimeCleanup(
  response: Response,
  cleanup: () => Promise<void>,
) {
  if (!response.body) return response;
  const reader = response.body.getReader();
  const body = new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        try {
          const chunk = await reader.read();
          if (!chunk.done) {
            controller.enqueue(chunk.value);
            return;
          }
          await cleanup();
          controller.close();
        } catch (error) {
          await cleanup().catch(() => undefined);
          controller.error(error);
        }
      },
      async cancel(reason) {
        try {
          await reader.cancel(reason);
        } finally {
          await cleanup();
        }
      },
    },
    { highWaterMark: 0 },
  );
  return new Response(body, response);
}

function normalizeCatalogInvalidator(executionContext: unknown) {
  const context = executionContext as
    | {
        exports?: {
          PublicSsr?: (options: Record<string, never>) => {
            purgeCatalogRepresentations(options?: {
              navigation: boolean;
            }): Promise<{
              ok: boolean;
              reason?: string;
            }>;
          };
        };
      }
    | undefined;
  const exports = context?.exports;
  const publicSsr = exports?.PublicSsr;
  if (typeof publicSsr !== "function") return undefined;
  return async () => {
    const result = await publicSsr({}).purgeCatalogRepresentations({
      navigation: true,
    });
    if (!result.ok) {
      throw new Error(`Public SSR cache purge failed: ${result.reason}`);
    }
  };
}

export function runWithCloudflareRuntimeEnv<T>(
  env: unknown,
  callback: () => T | Promise<T>,
  executionContext?: unknown,
): Promise<T> {
  const parentContext = cloudflareRuntimeStorage.getStore();
  const tracing =
    executionContext &&
    typeof executionContext === "object" &&
    "tracing" in executionContext &&
    executionContext.tracing &&
    typeof executionContext.tracing === "object" &&
    "enterSpan" in executionContext.tracing &&
    typeof executionContext.tracing.enterSpan === "function"
      ? (executionContext.tracing as CloudflareTracing)
      : parentContext?.tracing;
  const context: CloudflareRuntimeContext = {
    requestCache: parentContext?.requestCache ?? new Map(),
    cache: new Map(),
    cacheStorage: normalizeCloudflareCacheStorage(),
    cleanups: new Set(),
    tasks: new Set(),
    env: normalizeCloudflareRuntimeEnv(env) ?? parentContext?.env,
    request: parentContext?.request,
    // SvelteKit and the outer Worker are separate bundles. Reconstruct this
    // capability from platform.ctx rather than relying on shared module state.
    invalidateCatalogRepresentations:
      normalizeCatalogInvalidator(executionContext) ??
      parentContext?.invalidateCatalogRepresentations,
    scheduleTask:
      normalizeCloudflareTaskScheduler(executionContext) ??
      parentContext?.scheduleTask,
    tracing,
  };
  const scheduleTask = context.scheduleTask;
  if (scheduleTask) {
    context.scheduleTask = (task) => {
      context.tasks.add(task);
      void task.then(
        () => context.tasks.delete(task),
        () => context.tasks.delete(task),
      );
      scheduleTask(task);
    };
  }

  return cloudflareRuntimeStorage.run(context, async () => {
    let cleanupPromise: Promise<void> | undefined;
    const cleanup = () => {
      cleanupPromise ??= cleanupCloudflareRuntimeContext(context).finally(
        () => undefined,
      );
      return cleanupPromise;
    };
    const finish = () => {
      if (context.tasks.size > 0 && scheduleTask) {
        // Response EOF must not wait for usage aggregation or other deferred
        // writes. The platform still owns the final disconnect operation.
        scheduleTask(cleanup());
        return Promise.resolve();
      }
      return cleanup();
    };
    let result: T;
    try {
      result = await callback();
    } catch (error) {
      await finish().catch(() => undefined);
      throw error;
    }
    if (result instanceof Response && result.body) {
      return responseWithRuntimeCleanup(result, finish) as T;
    }
    await finish();
    return result;
  });
}

export function registerCloudflareRuntimeCleanup(
  cleanup: () => Promise<void> | void,
) {
  cloudflareRuntimeStorage.getStore()?.cleanups.add(cleanup);
}

export function runCloudflareTraceSpan<T>(
  name: string,
  attributes: Record<string, boolean | number | string | undefined>,
  callback: (span?: CloudflareTraceSpan) => T,
): T {
  const tracing = cloudflareRuntimeStorage.getStore()?.tracing;
  if (!tracing) return callback(undefined);

  return tracing.enterSpan(name, (span) => {
    for (const [key, value] of Object.entries(attributes)) {
      if (value !== undefined) span.setAttribute(key, value);
    }
    return callback(span);
  });
}

export function getCloudflareRuntimeContext() {
  const context = cloudflareRuntimeStorage.getStore();
  return context?.env ? context : undefined;
}

export function getCloudflareRequestContext() {
  return cloudflareRuntimeStorage.getStore()?.request;
}

export function setCloudflareRequestContext(request: CloudflareRequestContext) {
  const context = cloudflareRuntimeStorage.getStore();
  if (context) context.request = request;
}

export function getCloudflareRuntimeEnvInput(): Partial<NodeJS.ProcessEnv> {
  const env = getCurrentCloudflareRuntimeEnv();
  if (!env) return {};

  return Object.fromEntries(
    Object.entries(env).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
}

export function hasCloudflareRuntimeEnv() {
  return Boolean(getCurrentCloudflareRuntimeEnv());
}

export function getCloudflareHyperdriveConnectionString() {
  const value = getCurrentCloudflareRuntimeEnv()?.HYPERDRIVE?.connectionString;
  return typeof value === "string" ? value.trim() || undefined : undefined;
}

export function getCloudflareAuthHyperdriveConnectionString() {
  const value =
    getCurrentCloudflareRuntimeEnv()?.HYPERDRIVE_AUTH?.connectionString;
  return typeof value === "string" ? value.trim() || undefined : undefined;
}

export function getCloudflareMaintenanceHyperdriveConnectionString() {
  const value =
    getCurrentCloudflareRuntimeEnv()?.HYPERDRIVE_MAINTENANCE?.connectionString;
  return typeof value === "string" ? value.trim() || undefined : undefined;
}

export function getCloudflareSemesterReadConnectionString() {
  const value =
    getCurrentCloudflareRuntimeEnv()?.HYPERDRIVE_SEMESTER_READ
      ?.connectionString;
  return typeof value === "string" ? value.trim() || undefined : undefined;
}

export function getCloudflareR2UploadsBucket() {
  return getCurrentCloudflareRuntimeEnv()?.R2_UPLOADS;
}

export function getCloudflareImagesBinding() {
  return getCurrentCloudflareRuntimeEnv()?.IMAGES;
}

export function getCloudflareR2PublicationsBucket() {
  return getCurrentCloudflareRuntimeEnv()?.R2_PUBLICATIONS;
}

export function getCloudflareAnalyticsEngineDataset() {
  return getCurrentCloudflareRuntimeEnv()?.ANALYTICS;
}

export function getCloudflareAuditLogWriteQueue() {
  return getCurrentCloudflareRuntimeEnv()?.AUDIT_LOG_WRITES;
}

export function getCloudflareAssetsBinding() {
  return getCurrentCloudflareRuntimeEnv()?.ASSETS;
}

export function getCloudflareCalendarExportsNamespace() {
  return getCurrentCloudflareRuntimeEnv()?.CALENDAR_EXPORTS;
}

export function getCloudflareCalendarExportRebuildQueue() {
  return getCurrentCloudflareRuntimeEnv()?.CALENDAR_EXPORT_REBUILD;
}

export function getPublicationVectorBindings() {
  const env = getCurrentCloudflareRuntimeEnv();
  return env?.AI && env.PUBLICATION_VECTORS
    ? { ai: env.AI, index: env.PUBLICATION_VECTORS }
    : undefined;
}

export function getAgentVectorBindings() {
  const env = getCurrentCloudflareRuntimeEnv();
  return env?.AI && env.AGENT_VECTORS
    ? { ai: env.AI, index: env.AGENT_VECTORS }
    : undefined;
}

export function getCloudflarePublicCacheNamespace() {
  return getCurrentCloudflareRuntimeEnv()?.PUBLIC_CACHE;
}

export function getCloudflareCatalogGenerationNamespace() {
  return getCurrentCloudflareRuntimeEnv()?.CATALOG_GENERATIONS;
}

export function getCloudflareNamedCache(name: string) {
  return cloudflareRuntimeStorage.getStore()?.cacheStorage?.open(name);
}

export function getCloudflareOtlp() {
  return getCurrentCloudflareRuntimeEnv()?.OTLP;
}

export function getCloudflareDocumentConverter() {
  const ai = getCurrentCloudflareRuntimeEnv()?.AI;
  return ai?.toMarkdown?.bind(ai);
}

export function getCloudflareAiGatewayFetch() {
  const ai = getCurrentCloudflareRuntimeEnv()?.AI;
  return ai?.fetch?.bind(ai);
}

export function getCloudflareRuntimeTaskScheduler() {
  return cloudflareRuntimeStorage.getStore()?.scheduleTask;
}

export function getCloudflareTaskScheduler(platform: unknown) {
  const schedule = getCloudflareRuntimeTaskScheduler();
  if (schedule) return schedule;
  if (!platform || typeof platform !== "object") return undefined;
  const value = platform as { context?: unknown; ctx?: unknown };
  const context = value.ctx ?? value.context;
  return normalizeCloudflareTaskScheduler(context);
}

export function getCloudflareUserMutationRateLimiter(tier: "batch" | "write") {
  const env = getCurrentCloudflareRuntimeEnv();
  return tier === "batch"
    ? env?.USER_BATCH_WRITE_RATE_LIMITER
    : env?.USER_WRITE_RATE_LIMITER;
}

export async function invalidateCloudflareCatalogRepresentations() {
  const context = getCloudflareRuntimeContext();
  // Node tools have no shared HTML cache.
  if (!context) return;
  if (!context.invalidateCatalogRepresentations) {
    // Vite's platform proxy provides bindings but has no Worker HTML cache.
    if (context.env?.NODE_ENV === "development") return;
    throw new Error("Public SSR cache invalidator is unavailable");
  }
  await context.invalidateCatalogRepresentations();
}
