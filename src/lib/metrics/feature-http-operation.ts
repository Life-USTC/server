import { academicEntityPath } from "@/features/catalog/lib/academic-detail-path";
import { hasRequestAuthSignal } from "@/lib/auth/request-auth-signal";
import {
  type ApiRouteFamily,
  resolveApiRouteFamily,
} from "@/lib/log/api-observability-path";
import { elapsedMs, monotonicNowMs } from "@/lib/log/observability-clock";
import { SHELL_BOOTSTRAP_PATH } from "@/lib/navigation/internal-routes";
import type { RouteId } from "$app/types";
import {
  classifyFeatureStatus,
  type FeatureOperation,
  type FeatureOperationContext,
  observeFeatureOperation,
  recordFeatureOperation,
} from "./feature-operation";

const CATALOG = {
  courses: "catalog.course",
  sections: "catalog.section",
  teachers: "catalog.teacher",
} as const;
const PAGE_DATA_SUFFIX = "/__data.json";

/** Match only the explicitly instrumented operation inventory, never arbitrary path IDs. */
export function resolveHttpFeatureOperation(
  url: URL,
  method: string,
): FeatureOperation | null {
  const { pathname } = url;
  const path =
    !pathname.startsWith("/api/") && pathname.endsWith(PAGE_DATA_SUFFIX)
      ? pathname.slice(0, -PAGE_DATA_SUFFIX.length) || "/"
      : pathname;
  const read = method === "GET";
  if (read && path === "/api/search")
    return { feature: "catalog.search", operation: "search" };
  if (method === "POST" && path === "/api/catalog/sections/match-codes")
    return { feature: "catalog.section", operation: "match" };
  const catalog =
    /^\/api\/catalog\/(courses|sections|teachers)(?:\/(\d+)(?:\/([^/]+))?)?$/.exec(
      path,
    );
  if (read && catalog) {
    const [, collection, id, child] = catalog;
    const feature = CATALOG[collection as keyof typeof CATALOG];
    if (child) {
      const isList =
        collection === "sections"
          ? child === "schedules" || child === "schedule-groups"
          : child === "sections";
      return isList ? { feature, operation: "list" } : null;
    }
    return {
      feature,
      operation: id
        ? "get"
        : url.searchParams.has("search")
          ? "search"
          : "list",
    };
  }
  if (
    read &&
    (path === "/api/workspace/overview" ||
      path === "/api/workspace/overview/actionable")
  )
    return { feature: "workspace.overview", operation: "get" };
  if (path === "/api/workspace/homeworks" && read)
    return { feature: "workspace.homework", operation: "list" };
  if (
    /^\/api\/workspace\/homeworks\/[^/]+\/completion$/.test(path) &&
    method === "PUT"
  )
    return { feature: "workspace.homework", operation: "set_completion" };
  if (path === "/api/workspace/homeworks/completions" && method === "PUT")
    return { feature: "workspace.homework", operation: "batch" };
  const subscription = /^\/api\/workspace\/subscriptions(?:\/([^/]+))?$/.exec(
    path,
  );
  if (subscription) {
    const suffix = subscription[1];
    if (
      (read && suffix === "current") ||
      (method === "POST" && suffix === "query")
    )
      return { feature: "workspace.subscription", operation: "list" };
    if (method === "POST" && suffix === "import-codes")
      return { feature: "workspace.subscription", operation: "import" };
    if (method === "POST" && suffix === "batch")
      return { feature: "workspace.subscription", operation: "batch" };
    if (!suffix && (method === "PATCH" || method === "DELETE"))
      return { feature: "workspace.subscription", operation: "batch" };
    if (suffix && /^\d+$/.test(suffix) && method === "PATCH")
      return { feature: "workspace.subscription", operation: "update" };
  }
  const homework = /^\/api\/community\/section-homeworks(?:\/([^/]+))?$/.exec(
    path,
  );
  if (homework && homework[1] !== "audit") {
    const operation = read
      ? homework[1]
        ? "get"
        : "list"
      : !homework[1] && method === "POST"
        ? "create"
        : homework[1] && method === "PATCH"
          ? "update"
          : homework[1] && method === "DELETE"
            ? "delete"
            : null;
    if (operation) return { feature: "community.section-homework", operation };
  }
  // Page view is deliberately distinct from an API read and includes SSR cache hits.
  if (read && path === "/search")
    return { feature: "catalog.search", operation: "view" };
  const page = /^\/catalog\/(courses|sections|teachers)(\/|$)/.exec(path);
  if (read && page && (!page[2] || academicEntityPath(path)))
    return {
      feature: CATALOG[page[1] as keyof typeof CATALOG],
      operation: "view",
    };
  if (read && path === "/")
    return { feature: "workspace.overview", operation: "view" };
  if (read && /^\/workspace\/subscriptions(?:\/sections)?$/.test(path))
    return { feature: "workspace.subscription", operation: "view" };
  if (read && path === "/workspace/homeworks")
    return { feature: "workspace.homework", operation: "view" };

  return null;
}

function isPrefetchRequest(request: Request) {
  return (
    request.headers.get("purpose") === "prefetch" ||
    request.headers.get("sec-purpose")?.includes("prefetch") === true
  );
}

export function httpFeatureContext(
  request: Request,
  requestId?: string,
): FeatureOperationContext | null {
  const url = new URL(request.url);
  // Prefetch is traffic, not a demonstrated use. Existing request telemetry still records it.
  if (isPrefetchRequest(request)) return null;
  const operation = resolveHttpFeatureOperation(url, request.method);
  if (!operation) return null;
  const web = !url.pathname.startsWith("/api/");
  return {
    ...operation,
    protocol: web ? "web" : "rest",
    surface: web ? "web" : "unknown",
    // A credential signal is not proof of authentication. Never add a session lookup for telemetry.
    authMode: hasRequestAuthSignal(request.headers) ? "unknown" : "anonymous",
    requestId,
  };
}

const ACTIVITY_API_FAMILIES = new Set<ApiRouteFamily>([
  "account",
  "catalog",
  "community",
  "publications",
  "workspace",
]);
const ACTIVITY_WEB_ROUTE =
  /^\/(?:account\/settings|campus|catalog|community|news|workspace)(?:\/|$)/;
const ACTIVITY_API_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);

/** Observe successful user traffic outside the explicit feature inventory. */
export async function observeUnmappedHttpActivity(
  request: Request,
  routeId: RouteId | null,
  isDataRequest: boolean,
  run: () => Response | Promise<Response>,
): Promise<Response> {
  if (
    !routeId ||
    !hasRequestAuthSignal(request.headers) ||
    isPrefetchRequest(request) ||
    resolveHttpFeatureOperation(new URL(request.url), request.method)
  ) {
    return run();
  }

  const rest = ACTIVITY_API_FAMILIES.has(resolveApiRouteFamily(routeId));
  // The shell request resolves the viewer after a shared public HTML response.
  const shell = routeId === SHELL_BOOTSTRAP_PATH;
  const read = request.method === "GET";
  const eligible = rest
    ? ACTIVITY_API_METHODS.has(request.method)
    : read && (shell || ACTIVITY_WEB_ROUTE.test(routeId));
  if (!eligible) return run();

  const startMs = monotonicNowMs();
  const response = await run();
  if (
    !response.ok ||
    response.status === 206 ||
    response.status === 207 ||
    response.headers.has("content-disposition")
  ) {
    return response;
  }

  const contentType = response.headers
    .get("content-type")
    ?.split(";", 1)[0]
    ?.trim()
    .toLowerCase();
  const dataEnvelope = !rest && !shell && isDataRequest;
  const expectedType =
    rest || shell || dataEnvelope ? "application/json" : "text/html";
  const isActivity =
    contentType === expectedType ||
    (rest && response.status === 204) ||
    (dataEnvelope && contentType === "text/sveltekit-data");
  if (isActivity) {
    recordFeatureOperation(
      {
        feature: "account.activity",
        operation: !rest ? "view" : read ? "get" : "update",
        protocol: rest ? "rest" : "web",
        surface: rest ? "unknown" : "web",
        authMode: "unknown",
        requireIdentifiedUser: true,
      },
      { outcome: dataEnvelope ? "unknown" : "success", errorClass: "none" },
      elapsedMs(startMs),
    );
  }
  return response;
}

export function observeHttpFeature(
  request: Request,
  requestId: string | undefined,
  run: () => Response | Promise<Response>,
): Promise<Response> | Response {
  const context = httpFeatureContext(request, requestId);
  if (!context) return run();

  // SvelteKit can encode load errors and redirects in an HTTP 200 response.
  // Batch responses also require inspecting the body to know individual results.
  const hasUninspectedOutcome =
    (context.protocol === "web" &&
      new URL(request.url).pathname.endsWith(PAGE_DATA_SUFFIX)) ||
    context.operation === "batch" ||
    context.operation === "import";
  return observeFeatureOperation(context, run, (response) => {
    if (response.ok && hasUninspectedOutcome) {
      return { outcome: "unknown", errorClass: "none" };
    }
    return classifyFeatureStatus(response.status);
  });
}
