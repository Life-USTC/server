import { getCloudflareRuntimeContext } from "@/lib/adapters/cloudflare-runtime";
import { activeSuspensionWhere } from "@/lib/auth/active-suspension";
import { prisma } from "@/lib/db/prisma";
import { toShanghaiIsoString } from "@/lib/time/serialize-date-output";
import {
  createAnonymousViewerContext,
  type ViewerContext,
} from "./viewer-context-data";

export type { ViewerContext } from "./viewer-context-data";

export interface ViewerContextInstrumentation {
  onQuery?: () => void;
}

type ViewerAuthData = {
  user: {
    id: string;
    name: string | null;
    image: string | null;
    isAdmin: boolean | null;
  };
  suspension: Awaited<ReturnType<typeof findActiveSuspension>>;
};

const viewerContextCacheKey = Symbol("life-ustc.cloudflare.viewer-context");

function getRequestViewerCache() {
  const context = getCloudflareRuntimeContext();
  if (!context) return undefined;
  let cache = context.cache.get(viewerContextCacheKey) as
    | Map<string, Promise<ViewerContext>>
    | undefined;
  if (!cache) {
    cache = new Map();
    context.cache.set(viewerContextCacheKey, cache);
  }
  return cache;
}

function notifyViewerContextQuery(
  instrumentation?: ViewerContextInstrumentation,
): void {
  try {
    instrumentation?.onQuery?.();
  } catch {
    // Instrumentation must never change authentication behavior.
  }
}

export async function findActiveSuspension(
  userId: string,
  instrumentation?: ViewerContextInstrumentation,
) {
  notifyViewerContextQuery(instrumentation);
  const now = new Date();
  return prisma.userSuspension.findFirst({
    where: {
      userId,
      ...activeSuspensionWhere(now),
    },
    orderBy: { createdAt: "desc" },
  });
}

async function findViewerUser(
  userId: string,
  instrumentation?: ViewerContextInstrumentation,
) {
  notifyViewerContextQuery(instrumentation);
  return prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, image: true, isAdmin: true },
  });
}

export async function getViewerAuthDataForUserId(
  userId: string,
  instrumentation?: ViewerContextInstrumentation,
): Promise<ViewerAuthData | null> {
  const [user, suspension] = await Promise.all([
    findViewerUser(userId, instrumentation),
    findActiveSuspension(userId, instrumentation),
  ]);

  if (!user) {
    return null;
  }

  return { user, suspension };
}

async function loadViewerContext(
  options: {
    includeAdmin?: boolean;
    userId?: string | null;
    instrumentation?: ViewerContextInstrumentation;
  } = {},
): Promise<ViewerContext> {
  const data =
    typeof options.userId === "string"
      ? await getViewerAuthDataForUserId(
          options.userId,
          options.instrumentation,
        )
      : null;

  if (!data) return createAnonymousViewerContext();

  const { user, suspension } = data;
  const shouldExposeAdmin = options.includeAdmin === true;

  return {
    userId: user.id,
    name: user.name ?? null,
    image: user.image ?? null,
    isAdmin: shouldExposeAdmin ? (user.isAdmin ?? false) : false,
    isAuthenticated: true,
    isSuspended: Boolean(suspension),
    suspensionReason: suspension?.reason ?? null,
    suspensionExpiresAt: suspension?.expiresAt
      ? toShanghaiIsoString(suspension.expiresAt)
      : null,
  };
}

export function getViewerContext(
  options: {
    includeAdmin?: boolean;
    userId?: string | null;
    instrumentation?: ViewerContextInstrumentation;
  } = {},
): Promise<ViewerContext> {
  const cache = getRequestViewerCache();
  if (!cache) return loadViewerContext(options);
  const key = `${options.userId ?? "anonymous"}:${options.includeAdmin === true}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const viewer = loadViewerContext(options);
  cache.set(key, viewer);
  return viewer;
}
