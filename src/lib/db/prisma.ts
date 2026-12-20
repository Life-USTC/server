import { getOptionalTrimmedEnv } from "@/app-env";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  getCloudflareRuntimeContext,
  hasCloudflareRuntimeEnv,
  registerCloudflareRuntimeCleanup,
} from "@/lib/adapters/cloudflare-runtime";
import { localizedNamesExtension } from "@/lib/db/prisma-localized-names";
import { createBasePrisma, logPrismaQuery } from "@/lib/db/prisma-query-events";
import { shouldEnablePrismaQueryLogging } from "@/lib/db/prisma-query-logging";
import {
  getUserRlsContextLocale,
  getUserRlsTransactionClient,
  runWithUserRlsContext,
} from "@/lib/db/rls-context";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  prismaQueryLoggerAttached: boolean | undefined;
};

let basePrisma: PrismaClient | undefined;

const cloudflarePrismaCacheKey = Symbol("life-ustc.cloudflare.prisma");

type CloudflarePrismaCache = {
  base?: PrismaClient;
  extended: Map<string, unknown>;
  queryLoggerAttached?: boolean;
};

function getCloudflarePrismaCache() {
  const context = getCloudflareRuntimeContext();
  if (!context) return undefined;

  const cached = context.cache.get(cloudflarePrismaCacheKey) as
    | CloudflarePrismaCache
    | undefined;
  if (cached) return cached;

  const cache: CloudflarePrismaCache = { extended: new Map() };
  context.cache.set(cloudflarePrismaCacheKey, cache);
  return cache;
}

function createPrismaClient(cache?: CloudflarePrismaCache) {
  const client = createBasePrisma();
  if (!shouldEnablePrismaQueryLogging()) {
    return client;
  }

  if (cache) {
    if (!cache.queryLoggerAttached) {
      (client as PrismaClient<"query">).$on("query", logPrismaQuery);
      cache.queryLoggerAttached = true;
    }
    return client;
  }

  if (!globalForPrisma.prismaQueryLoggerAttached) {
    (client as PrismaClient<"query">).$on("query", logPrismaQuery);
    globalForPrisma.prismaQueryLoggerAttached = true;
  }
  return client;
}

function getBasePrisma() {
  if (hasCloudflareRuntimeEnv()) {
    const cache = getCloudflarePrismaCache();
    if (cache) {
      if (!cache.base) {
        cache.base = createPrismaClient(cache);
        registerCloudflareRuntimeCleanup(() => cache.base?.$disconnect());
      }
      return cache.base;
    }

    const client = createPrismaClient();
    registerCloudflareRuntimeCleanup(() => client.$disconnect());
    return client;
  }

  const cached = globalForPrisma.prisma ?? basePrisma;
  if (cached) {
    return cached;
  }

  const client = createPrismaClient();

  if (getOptionalTrimmedEnv("NODE_ENV") !== "production") {
    globalForPrisma.prisma = client;
  }
  basePrisma = client;

  return client;
}

export const prisma = new Proxy({} as PrismaClient, {
  get(_target, property, receiver) {
    const client = getUserRlsTransactionClient() ?? getBasePrisma();
    const value = Reflect.get(client, property, receiver);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

export function withUserDbContext<T>(
  userId: string,
  action: (
    tx: import("@/generated/prisma/client").Prisma.TransactionClient,
  ) => Promise<T>,
) {
  return runWithUserRlsContext(getBasePrisma(), userId, action);
}

/** Pin the snapshot when setting the owner, before a directory query can
 * wait on a table lock. This also keeps all child queries in a multi-query
 * read on that snapshot. Other reads and writes use the normal isolation. */
export function withUserDbReadSnapshot<T>(
  userId: string,
  action: Parameters<typeof withUserDbContext<T>>[1],
) {
  const client = getBasePrisma();
  return runWithUserRlsContext(
    {
      $transaction: (read) =>
        client.$transaction(read, { isolationLevel: "RepeatableRead" }),
    },
    userId,
    action,
  );
}

function assertLocalizedPrismaOutsideRlsContext() {
  if (getUserRlsTransactionClient()) {
    throw new Error(
      "Localized Prisma clients cannot be used inside an RLS context; use the transaction client",
    );
  }
}

function guardLocalizedPrismaClient<T extends object>(client: T): T {
  const guarded = new WeakMap<object, object>();

  const guard = (target: object): object => {
    const cached = guarded.get(target);
    if (cached) return cached;

    const proxy = new Proxy(target, {
      get(current, property) {
        assertLocalizedPrismaOutsideRlsContext();
        const value = Reflect.get(current, property, current);
        if (typeof value === "function") {
          return (...args: unknown[]) => {
            assertLocalizedPrismaOutsideRlsContext();
            const result = Reflect.apply(value, current, args);
            return property === "$extends" &&
              result !== null &&
              (typeof result === "object" || typeof result === "function")
              ? guard(result)
              : result;
          };
        }
        return value !== null && typeof value === "object"
          ? guard(value)
          : value;
      },
    });
    guarded.set(target, proxy);
    return proxy;
  };

  return guard(client) as T;
}

const _makeExtendedClient = (locale: string) =>
  guardLocalizedPrismaClient(prisma.$extends(localizedNamesExtension(locale)));

type ExtendedPrismaClient = ReturnType<typeof _makeExtendedClient>;

const extendedClientCache = new Map<string, ExtendedPrismaClient>();

export const getPrisma = (locale: string): ExtendedPrismaClient => {
  const activeTx = getUserRlsTransactionClient();
  if (activeTx) {
    const activeLocale = getUserRlsContextLocale();
    if (activeLocale === undefined) {
      throw new Error(
        "Localized Prisma clients cannot be used inside an RLS context",
      );
    }
    if (activeLocale !== locale) {
      throw new Error(
        "Localized Prisma clients require a matching localized RLS context",
      );
    }
    return activeTx as unknown as ExtendedPrismaClient;
  }
  assertLocalizedPrismaOutsideRlsContext();

  if (hasCloudflareRuntimeEnv()) {
    const cache = getCloudflarePrismaCache();
    if (cache) {
      const cached = cache.extended.get(locale) as
        | ExtendedPrismaClient
        | undefined;
      if (cached) return cached;
      const extended = _makeExtendedClient(locale);
      cache.extended.set(locale, extended);
      return extended;
    }

    return _makeExtendedClient(locale);
  }

  const cached = extendedClientCache.get(locale);
  if (cached) return cached;
  const extended = _makeExtendedClient(locale);
  extendedClientCache.set(locale, extended);
  return extended;
};

export function withLocalizedUserDbContext<T>(
  locale: string,
  userId: string,
  action: (
    tx: import("@/generated/prisma/client").Prisma.TransactionClient,
  ) => Promise<T>,
) {
  const localizedPrisma = getPrisma(locale) as unknown as Parameters<
    typeof runWithUserRlsContext<T>
  >[0];
  return runWithUserRlsContext(localizedPrisma, userId, action, locale);
}
