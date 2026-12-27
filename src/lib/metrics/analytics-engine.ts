import type { SavedItemType } from "@/features/saved-items/lib/saved-target";
import { APP_LOCALES, type AppLocale } from "@/i18n/config";
import {
  getCloudflareAnalyticsEngineDataset,
  getCloudflareRuntimeContext,
  getCloudflareRuntimeEnvInput,
} from "@/lib/adapters/cloudflare-runtime";
import { resolveApiRouteFamily } from "@/lib/log/api-observability-path";
import { emitLog } from "@/lib/log/app-log-emitter";
import { getSafeErrorName } from "@/lib/log/safe-error-name";
import type {
  McpDeliveryStatus,
  McpReplyOutcome,
  McpRequestSummary,
  McpResponsePhase,
} from "@/lib/mcp/observability-types";
import type {
  PageAuthSignalPresence,
  PageCatalogDetailTab,
  PageSsrClass,
} from "@/lib/metrics/page-request-attribution";
import type { RouteId } from "$app/types";
import type { AccountActivity } from "./account-activity";
import { FEATURE_OPERATION_LABELS } from "./feature-operation-labels";
import { scheduledTaskName } from "./scheduled-tasks";
import {
  accountReachPoint,
  type FavoriteUsageRow,
  favoriteSnapshotPoint,
  mcpToolPoint,
  type ToolExecutionOutcome,
} from "./usage-points";
import type { VisitAudience } from "./web-visit";

type FeatureOperationAnalyticsInput = Record<
  keyof typeof FEATURE_OPERATION_LABELS,
  string
> & { durationMs: number };

const FEATURE_ANALYTICS_ALLOWED = {
  feature: new Set<string>(FEATURE_OPERATION_LABELS.feature),
  operation: new Set<string>(FEATURE_OPERATION_LABELS.operation),
  protocol: new Set<string>(FEATURE_OPERATION_LABELS.protocol),
  surface: new Set<string>(FEATURE_OPERATION_LABELS.surface),
  authMode: new Set<string>(FEATURE_OPERATION_LABELS.authMode),
  outcome: new Set<string>(FEATURE_OPERATION_LABELS.outcome),
  errorClass: new Set<string>(FEATURE_OPERATION_LABELS.errorClass),
};

type ApiRequestAnalyticsInput = {
  authMode: string;
  event: "finish" | "error";
  ioObservedDurationMs: number;
  method: string;
  route: string;
  status: number;
};

type PageRequestAnalyticsInput = {
  appIoObservedDurationMs: number;
  authIoObservedDurationMs: number;
  authMode: "anonymous" | "authenticated";
  authSignalPresence: PageAuthSignalPresence;
  catalogDetailTab: PageCatalogDetailTab;
  event: "finish" | "error";
  ioObservedDurationMs: number;
  locale: string;
  method: string;
  responseBytes?: number;
  routeId: RouteId | null;
  ssrClass: PageSsrClass;
  status: number;
};

type McpTransportAnalyticsInput = {
  client: ReturnType<
    typeof import("@/lib/mcp/client-attribution").clientAttribution
  >;
  protocolFamily: ReturnType<
    typeof import("@/lib/mcp/client-attribution").safeProtocolFamily
  >;
  deliveryStatus?: McpDeliveryStatus;
  errorName?: string;
  hasError: boolean;
  ioObservedDurationMs: number;
  method: string;
  path: string;
  phase: McpResponsePhase;
  replyOutcome?: McpReplyOutcome;
  rpcSummary: McpRequestSummary | null;
  responseIncomplete: boolean;
  requestBytes?: number;
  responseBytes?: number;
  status: number;
  toolCount?: number;
};

export type WorkerRequestAnalyticsInput = {
  sectionDetailPage?: boolean;
  cacheOutcome: string;
  durationMs: number;
  method: string;
  requestClass: string;
  route: string;
  status: number;
};

type OAuthEventAnalyticsInput = {
  errorName?: string;
  event: string;
  grantType?: string | null;
  hasResource?: boolean;
  method?: string;
  path?: string;
  phase?: string;
  resourceCount?: number;
  scopeCount?: number;
  status?: number;
  statusReason?: string;
  ioObservedDurationMs: number;
};

type AuditWriteAnalyticsInput = {
  action: string;
  event: "success" | "error";
  ioObservedDurationMs: number;
  targetType?: string;
};

type StorageOperationAnalyticsInput = {
  event: "success" | "error" | "miss";
  ioObservedDurationMs: number;
  operation:
    | "delete"
    | "get"
    | "head"
    | "put"
    | "publications.markdown"
    | "publications.markdown_revalidated"
    | "publications.html";
  size?: number | null;
};

export type PublicRuntimeCacheAnalyticsNamespace =
  | "api:metadata"
  | "api:semesters"
  | "catalog:current-semester"
  | "catalog:semester-section-index"
  | "catalog:room-map-directory"
  | "catalog:young-source"
  | "catalog:young-events-list"
  | "catalog:young-event-detail"
  | "catalog:young-event-categories"
  | "catalog:young-organizer-counts"
  | "catalog:young-organizers-list"
  | "catalog:young-organizer-detail"
  | "catalog:young-organizer-options"
  | "sitemap"
  | `page:section-detail:overview:${AppLocale}`
  | `search:catalog:v${5 | 6}:${AppLocale}`
  | `bus:timetable:${AppLocale}`
  | `catalog:${
      | "courses"
      | "schedules"
      | "sections"
      | "teachers"}-list:${AppLocale}`
  | `catalog:${"course" | "section" | "teacher"}-detail:${AppLocale}`
  | `catalog:${"courses" | "sections" | "teachers"}-filter-options:${AppLocale}`
  | `${
      | "api:courses"
      | "api:courses-list"
      | "api:sections"
      | "api:sections-list"
      | "api:teachers"
      | "api:teachers-list"
      | "page:course-detail"
      | "page:course-list"
      | "page:courses-list"
      | "page:section-detail"
      | "page:section-list"
      | "page:sections-list"
      | "page:teacher-detail"
      | "page:teacher-list"
      | "page:teachers-list"}:${AppLocale}`;

export type PublicRuntimeCacheAnalyticsReason =
  | "cache_put_rejected"
  | "entry_expired"
  | "envelope_invalid"
  | "key_missing"
  | "none"
  | "response_build_failed"
  | "result_invalid"
  | "scheduler_unavailable"
  | "task_scheduling_failed";

type CacheEventAnalyticsInput = {
  event:
    | "colo_hit"
    | "colo_miss"
    | "colo_read_error"
    | "colo_write_complete"
    | "colo_write_error"
    | "colo_write_skip"
    | "hit"
    | "kv_hit"
    | "kv_miss"
    | "kv_read_error"
    | "kv_write_complete"
    | "kv_write_error"
    | "kv_write_skip"
    | "load_error"
    | "load_success"
    | "miss";
  ioObservedDurationMs: number;
  namespace: PublicRuntimeCacheAnalyticsNamespace;
  reason?: PublicRuntimeCacheAnalyticsReason;
  storeSize: number;
  ttlMs: number;
};

type CalendarFeedCacheAnalyticsInput = {
  feed: "user";
  status:
    | "fresh"
    | "miss"
    | "refresh_error"
    | "refresh_success"
    | "stale"
    | "store_error";
  storeSize: number;
  ttlMs: number;
};

type CalendarExportRebuildAnalyticsInput = {
  status:
    | "enqueue_error"
    | "enqueued"
    | "error"
    | "ok"
    | "refresh_error"
    | "store_error";
};

type GraphqlOperationAnalyticsInput = {
  authMode: string;
  errorCount: number;
  estimatedCost: number;
  internalErrorCount: number;
  ioObservedDurationMs: number;
  operationName: string;
  operationType: string;
  requestId: string;
  topLevelFieldCount: number;
};

export type QueueBatchAnalyticsInput = {
  acked: number;
  batchSize: number;
  durationMs: number;
  invalid: number;
  maxAgeMs: number;
  maxAttempts: number;
  outcome: "error" | "partial" | "retry" | "success";
  processed: number;
  queue: "audit" | "calendar" | "unknown";
  retried: number;
  messageType: string;
};

const DATABASE_OPERATIONS = [
  "catalog.section_core",
  "catalog.section_mutable",
  "publications.analysis_sweep",
  "publications.analysis_seek",
  "publications.analysis_apply",
  "publications.page",
  "publications.detail",
  "publications.web_page",
  "publications.folded_page",
  "publications.headlines",
  "publications.sources",
  "workspace.inbox_refresh",
] as const;
export type DatabaseOperation = (typeof DATABASE_OPERATIONS)[number];
export const databaseOperations: ReadonlySet<DatabaseOperation> = new Set(
  DATABASE_OPERATIONS,
);

type DatabaseEventAnalyticsInput = {
  errorName: string;
  event: "connection_error" | "pool_error";
};

export type ScheduledTaskAnalyticsInput = {
  /** Safe error class name; omit for successful invocations. */
  errorName?: string;
  event: "error" | "finish" | "unknown";
  ioObservedDurationMs: number;
  task: string;
};

export type WorkspaceOverviewStage = "agenda" | "todo_summary";

export type WorkspaceRouteName = "homeworks" | "subscriptions_current";

export type WorkspaceHomeworksRouteStage =
  "audit" | "auth" | "item_state" | "read" | "section_ids" | "viewer";

export type WorkspaceSubscriptionsCurrentRouteStage = "auth" | "read";

export type CommentsStage =
  | "target.resolve"
  | "viewer.context"
  | "comments.root"
  | "comments.descendants"
  | "comments.summaries"
  | "target.payload";

export type WorkspaceStage =
  "recent_session" | "user_context" | "nav_stats" | "tab";

export type DbStageContext = "none" | "rls";
export type WorkspaceDbStageContext = DbStageContext | "mixed";
export type DbStageLabel = "app" | "auth" | "maintenance";
export type WorkspaceStageCountState = "known" | "unknown";

export type CommentsStageAnalyticsInput = {
  dbContext: DbStageContext;
  dbQueryCount: number;
  dbTransactionCount: number;
  durationMs: number;
  loadedCount?: number;
  outcome: "error" | "success";
  rootCount?: number;
  stage: CommentsStage;
  dbLabel: DbStageLabel;
};

export type WorkspaceStageAnalyticsInput = {
  countState: WorkspaceStageCountState;
  dbContext: WorkspaceDbStageContext;
  dbQueryCount: number;
  dbTransactionCount: number;
  durationMs: number;
  loadedCount?: number;
  outcome: "error" | "success";
  rootCount?: number;
  stage: WorkspaceStage;
  subscribedSectionCount?: number;
  dbLabel: DbStageLabel;
};

type WorkspaceOverviewStageAnalyticsInput = {
  ioObservedDurationMs: number;
  stage: WorkspaceOverviewStage;
  status: "error" | "success";
};

type WorkspaceRouteStageAnalyticsInput =
  | {
      ioObservedDurationMs: number;
      route: "homeworks";
      stage: WorkspaceHomeworksRouteStage | "db_context";
      status: "error" | "success";
    }
  | {
      ioObservedDurationMs: number;
      route: "subscriptions_current";
      stage: WorkspaceSubscriptionsCurrentRouteStage | "db_context";
      status: "error" | "success";
    };

function statusClass(status: number) {
  if (!Number.isInteger(status) || status < 100 || status > 599) {
    return "unknown";
  }
  return `${Math.floor(status / 100)}xx`;
}

const HTTP_METHODS = new Set([
  "CONNECT",
  "DELETE",
  "GET",
  "HEAD",
  "OPTIONS",
  "PATCH",
  "POST",
  "PUT",
  "TRACE",
]);
const WORKER_REQUEST_CLASSES = new Set([
  "catalog-redirect",
  "dynamic",
  "legacy-redirect",
  "public-not-found",
  "public-ssr-cache",
]);
const EDGE_CACHE_OUTCOMES = new Set([
  "bypass",
  "dynamic",
  "hit",
  "miss",
  "revalidated",
  "stale",
  "unknown",
  "updating",
]);
const MCP_METHOD_FAMILIES = new Set([
  "server",
  "notifications",
  "prompts",
  "resources",
  "tools",
]);
const MCP_BODY_KINDS = new Set([
  "body-too-large",
  "empty",
  "invalid-json",
  "json-non-rpc",
  "jsonrpc-batch",
  "jsonrpc-single",
  "not-post",
]);
const MCP_TOOL_FAMILIES = new Set([
  "account",
  "catalog",
  "community",
  "graphql",
  "workspace",
]);
const GRAPHQL_OPERATION_TYPES = new Set([
  "mutation",
  "query",
  "subscription",
  "unknown",
]);
const GRAPHQL_AUTH_MODES = new Set([
  "anonymous",
  "oauth",
  "session",
  "unknown",
]);
const MCP_RESPONSE_PHASES = new Set([
  "auth-rejected",
  "body-rejected",
  "error",
  "handled",
  "origin-rejected",
  "rate-limit-rejected",
]);
const MCP_ERROR_NAMES = new Set([
  "AbortError",
  "Error",
  "SyntaxError",
  "TimeoutError",
  "TypeError",
]);
const API_AUTH_MODES = new Set([
  "anonymous",
  "bearer",
  "cookie",
  "oauth",
  "session",
  "unknown",
]);
const API_EVENTS = new Set(["error", "finish"]);
const AUDIT_EVENTS = new Set(["error", "success"]);
const QUEUE_NAMES = new Set(["audit", "calendar", "unknown"]);
const QUEUE_MESSAGE_TYPES = new Set(["audit-log.write.v1", "unknown"]);
const QUEUE_OUTCOMES = new Set(["error", "partial", "retry", "success"]);
const SCHEDULED_EVENTS = new Set(["error", "finish", "unknown"]);
const RUNTIME_ISSUE_FAMILIES = [
  ["admin.", "admin"],
  ["audit-", "audit"],
  ["calendar-", "calendar"],
  ["edge.", "edge"],
  ["graphql.", "graphql"],
  ["oauth.", "oauth"],
  ["page.", "page"],
  ["postgres.", "database"],
  ["prisma.", "database"],
  ["request.", "request"],
  ["scheduled.", "scheduled"],
  ["search.", "search"],
  ["sveltekit.", "sveltekit"],
  ["upload-", "upload"],
  ["user-", "security"],
  ["worker.", "worker"],
  ["workspace.", "workspace"],
] as const;
const PAGE_EVENTS = new Set(["error", "finish"]);
const PAGE_LOCALES = new Set(APP_LOCALES);
const PAGE_AUTH_MODES = new Set(["anonymous", "authenticated"]);
const PAGE_SSR_CLASSES = new Set(["dynamic-ssr", "public-ssr"]);
const PAGE_AUTH_SIGNAL_PRESENCE = new Set(["absent", "present"]);
const PAGE_CATALOG_DETAIL_TABS = new Set([
  "calendar",
  "comments",
  "exams",
  "homework",
  "introduction",
  "not_applicable",
  "overview",
  "schedule",
  "sections",
  "teachers",
]);
const CACHE_EVENTS = new Set([
  "colo_hit",
  "colo_miss",
  "colo_read_error",
  "colo_write_complete",
  "colo_write_error",
  "colo_write_skip",
  "hit",
  "kv_hit",
  "kv_miss",
  "kv_read_error",
  "kv_write_complete",
  "kv_write_error",
  "kv_write_skip",
  "load_error",
  "load_success",
  "miss",
]);
const CACHE_REASONS = new Set([
  "cache_put_rejected",
  "entry_expired",
  "envelope_invalid",
  "key_missing",
  "none",
  "response_build_failed",
  "result_invalid",
  "scheduler_unavailable",
  "task_scheduling_failed",
]);
const CACHE_FIXED_NAMESPACES = new Set([
  "api:metadata",
  "api:semesters",
  "catalog:current-semester",
  "catalog:semester-section-index",
  "catalog:room-map-directory",
  "catalog:young-source",
  "catalog:young-events-list",
  "catalog:young-event-detail",
  "catalog:young-event-categories",
  "catalog:young-organizer-counts",
  "catalog:young-organizers-list",
  "catalog:young-organizer-detail",
  "catalog:young-organizer-options",
  "sitemap",
]);
const CACHE_LOCALE_NAMESPACE_PREFIXES = [
  "api:courses",
  "api:courses-list",
  "api:sections",
  "api:sections-list",
  "api:teachers",
  "api:teachers-list",
  "bus:timetable",
  "catalog:course-detail",
  "catalog:section-detail",
  "catalog:teacher-detail",
  "catalog:courses-list",
  "catalog:schedules-list",
  "catalog:sections-list",
  "catalog:teachers-list",
  "catalog:courses-filter-options",
  "catalog:sections-filter-options",
  "catalog:teachers-filter-options",
  "page:course-detail",
  "page:course-list",
  "page:courses-list",
  "page:section-detail",
  "page:section-list",
  "page:sections-list",
  "page:section-detail:overview",
  "page:teacher-detail",
  "page:teacher-list",
  "page:teachers-list",
  "search:catalog:v5",
  "search:catalog:v6",
];
const CACHE_NAMESPACES = new Set<string>([
  ...CACHE_FIXED_NAMESPACES,
  ...CACHE_LOCALE_NAMESPACE_PREFIXES.flatMap((prefix) =>
    APP_LOCALES.map((locale) => `${prefix}:${locale}`),
  ),
]);
const CALENDAR_FEEDS = new Set(["user"]);
const CALENDAR_CACHE_STATUSES = new Set([
  "fresh",
  "miss",
  "refresh_error",
  "refresh_success",
  "stale",
  "store_error",
]);
const CALENDAR_REBUILD_STATUSES = new Set([
  "enqueue_error",
  "enqueued",
  "error",
  "ok",
  "refresh_error",
  "store_error",
]);
const WORKSPACE_OVERVIEW_STAGES = new Set(["agenda", "todo_summary"]);
const WORKSPACE_ROUTES = new Set(["homeworks", "subscriptions_current"]);
const WORKSPACE_HOMEWORK_STAGES = new Set([
  "audit",
  "auth",
  "db_context",
  "item_state",
  "read",
  "section_ids",
  "viewer",
]);
const WORKSPACE_SUBSCRIPTIONS_STAGES = new Set(["auth", "db_context", "read"]);
const WORKSPACE_STAGE_STATUSES = new Set(["error", "success"]);
const COMMENTS_STAGES = new Set([
  "target.resolve",
  "viewer.context",
  "comments.root",
  "comments.descendants",
  "comments.summaries",
  "target.payload",
]);
const WORKSPACE_STAGES = new Set([
  "recent_session",
  "user_context",
  "nav_stats",
  "tab",
]);
const DB_STAGE_CONTEXTS = new Set(["none", "rls"]);
const WORKSPACE_DB_STAGE_CONTEXTS = new Set(["none", "rls", "mixed"]);
const WORKSPACE_STAGE_COUNT_STATES = new Set(["known", "unknown"]);
const DB_STAGE_LABELS = new Set(["app", "auth", "maintenance"]);
const DB_STAGE_OUTCOMES = new Set(["error", "success"]);
const OAUTH_EVENTS = new Set([
  "better-auth.error",
  "better-auth.response",
  "oauth.browser.error_redirect",
  "oauth.callback.error",
  "oauth.client_metadata.timeout",
  "oauth.consent.failed",
  "oauth.device-authorization.failed",
  "oauth.device-token.grant-resolution-failed",
  "oauth.token.grant-binding-rejected",
  "device-authorization.error",
  "device-authorization.response",
  "grant-validation-failed",
  "oauth.authorization.code-binding-failed",
  "oauth.authorization.code-binding-rejected",
  "oauth.authorization.grant-expectation-failed",
  "oauth.introspection.grant-verification-failed",
  "oauth.token.error_response",
  "oauth.token.invalid_grant",
  "oauth.token.invalid_request",
  "token.error",
  "token.response",
  "token.stage.error",
  "token.stage.success",
]);
const OAUTH_GRANT_TYPES = new Set([
  "authorization_code",
  "client_credentials",
  "device_code",
  "none",
  "refresh_token",
  "urn:ietf:params:oauth:grant-type:device_code",
]);
const OAUTH_PHASES = new Set([
  "bind-access-token-consent",
  "code-binding",
  "cleanup-rejected-refresh-grant",
  "create-grant",
  "grant-expectation",
  "grant-verification",
  "prepare-provider-request",
  "persist-refresh-resources",
  "recheck-active-refresh-grant",
  "resolve-active-refresh-grant",
  "resolve-grant",
  "recheck-active-grant",
  "secure-provider-response",
  "cleanup-rejected-grant",
  "validate-active-grant",
  "validate-refresh-resources",
]);
const OAUTH_STATUS_REASONS = new Set([
  "access_denied",
  "authorization_pending",
  "consent_failed",
  "consent_required",
  "expired_token",
  "invalid_client",
  "invalid_client_metadata",
  "invalid_consent",
  "invalid_grant",
  "invalid_redirect_uri",
  "invalid_request",
  "invalid_scope",
  "invalid_target",
  "invalid_token",
  "login_required",
  "recent_auth_required",
  "redirect_uri_mismatch",
  "server_error",
  "slow_down",
  "state_invalid",
  "state_mismatch",
  "state_not_found",
  "temporarily_unavailable",
  "unauthorized_client",
  "unsupported_grant_type",
  "unsupported_response_type",
  ...MCP_ERROR_NAMES,
]);
const AUDIT_ACTIONS = new Set([
  "account_calendar_token_create",
  "account_calendar_token_rotate",
  "account_credential_update",
  "account_create",
  "account_delete",
  "account_link",
  "account_passkey_create",
  "account_passkey_delete",
  "account_passkey_update",
  "account_profile_update",
  "account_session_revoke",
  "account_sign_in",
  "account_sign_out",
  "account_unlink",
  "admin_campus_review",
  "admin_comment_moderate",
  "admin_description_moderate",
  "admin_oauth_client_create",
  "admin_oauth_client_delete",
  "admin_user_profile_update",
  "admin_user_role_update",
  "admin_user_suspend",
  "admin_user_unsuspend",
  "comment_create",
  "comment_delete",
  "comment_edit",
  "comment_react",
  "description_edit",
  "homework_create",
  "homework_delete",
  "homework_update",
  "oauth_authorization_grant",
  "oauth_authorization_revoke",
  "oauth_authorization_update",
  "section_reactivate",
  "section_retire",
  "upload_delete",
  "webhook_login",
]);
const AUDIT_TARGET_TYPES = new Set([
  "account",
  "calendar_feed",
  "comment",
  "description",
  "homework",
  "oauth_client",
  "oauth_consent",
  "section",
  "section-teacher",
  "session",
  "upload",
  "user",
]);

function finiteEnum(value: unknown, values: ReadonlySet<string>) {
  const candidate = typeof value === "string" ? value : "";
  return values.has(candidate) ? candidate : "unknown";
}

function safeHttpMethod(value: string) {
  const candidate = value.toUpperCase();
  return HTTP_METHODS.has(candidate) ? candidate : "unknown";
}

function boundedCount(value: number | undefined | null, max = 1_000_000) {
  return Math.min(finiteNumber(value), max);
}

function workerRouteFamily(route: string) {
  const pathname = route.split(/[?#]/, 1)[0] ?? route;
  if (pathname === "/account/sign-in") return "account-sign-in";
  if (pathname === "/api" || pathname.startsWith("/api/")) {
    return `api:${resolveApiRouteFamily(pathname)}`;
  }
  if (pathname.startsWith("/catalog/")) return "catalog";
  if (pathname === "public-page" || pathname === "public-not-found") {
    return "public";
  }
  if (pathname.startsWith("/")) return "static";
  return "unknown";
}

function apiRouteFamily(route: string) {
  return resolveApiRouteFamily(route);
}

function cacheNamespace(namespace: string) {
  return finiteEnum(namespace, CACHE_NAMESPACES);
}

function workspaceRouteStage(route: string, stage: string) {
  if (!WORKSPACE_ROUTES.has(route)) return "unknown";
  const stages =
    route === "homeworks"
      ? WORKSPACE_HOMEWORK_STAGES
      : WORKSPACE_SUBSCRIPTIONS_STAGES;
  return finiteEnum(stage, stages);
}

function oauthPathFamily(path: string) {
  const pathname = path.split(/[?#]/, 1)[0] ?? path;
  if (pathname.includes("/.well-known/")) return "well-known";
  const segment = pathname.split("/").filter(Boolean).at(-1);
  if (segment === "token") return "token";
  if (segment === "client-metadata") return "client-metadata";
  if (segment === "device-authorization") return "device-authorization";
  if (segment === "authorize") return "authorize";
  if (
    segment === "callback" ||
    pathname.startsWith("/api/auth/callback/") ||
    pathname.startsWith("/api/auth/oauth2/callback/")
  ) {
    return "callback";
  }
  if (segment === "introspect") return "introspect";
  if (segment === "register") return "register";
  if (segment === "revoke") return "revoke";
  if (pathname.startsWith("/api/auth/")) return "auth";
  return "unknown";
}

function mcpMethodFamily(summary: McpRequestSummary | null) {
  const families = new Set(
    (summary?.methods ?? []).map((method) => {
      const family = method.split("/", 1)[0];
      return MCP_METHOD_FAMILIES.has(family) ? family : "unknown";
    }),
  );
  if (families.size === 0) return "none";
  if (families.size > 1) return "mixed";
  return [...families][0] ?? "unknown";
}

function mcpPathFamily(path: string) {
  if (path === "/api/mcp" || path.startsWith("/api/mcp/")) {
    return "/api/mcp";
  }
  return "other";
}

function mcpToolFamily(summary: McpRequestSummary | null) {
  const families = new Set(
    (summary?.toolNames ?? []).map((name) => {
      const family = name.split("_", 1)[0];
      return MCP_TOOL_FAMILIES.has(family) ? family : "unknown";
    }),
  );
  if (families.size === 0) return "none";
  if (families.size > 1) return "mixed";
  return [...families][0] ?? "unknown";
}

function mcpErrorClass(errorName: string | undefined) {
  if (!errorName) return "none";
  return MCP_ERROR_NAMES.has(errorName) ? errorName : "other";
}

function boundedValue(value: unknown) {
  if (value === undefined || value === null) return "unknown";
  return String(value).replaceAll("\n", " ").slice(0, 120) || "unknown";
}

function finiteNumber(value: number | undefined | null) {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(0, value);
}

let analyticsBindingMissingLogged = false;
const analyticsWriteFailureLogged = new WeakSet<object>();

function logAnalyticsDiagnostic(
  message: string,
  context: Record<string, unknown>,
) {
  try {
    // This emitter intentionally does not call any Analytics Engine writer, so
    // an unavailable binding cannot recurse back into this module.
    emitLog("[analytics]", "error", { ...context, message });
  } catch {
    // Diagnostics must not become a user-facing failure.
  }
}

function logMissingAnalyticsBinding() {
  if (
    getCloudflareRuntimeEnvInput().NODE_ENV !== "production" ||
    analyticsBindingMissingLogged
  ) {
    return;
  }
  analyticsBindingMissingLogged = true;
  logAnalyticsDiagnostic("analytics-engine.binding-missing", {
    event: "analytics-engine.binding-missing",
    source: "analytics-engine",
  });
}

function logAnalyticsWriteFailure(dataset: object, error: unknown) {
  if (analyticsWriteFailureLogged.has(dataset)) return;
  analyticsWriteFailureLogged.add(dataset);
  logAnalyticsDiagnostic("analytics-engine.write-failed", {
    errorName: getSafeErrorName(error),
    event: "analytics-engine.write-failed",
    source: "analytics-engine",
  });
}

// Each event writer constructs fresh arrays for its point. Normalize them
// before handing ownership to Analytics Engine.
function normalizeFields<T>(
  fields: T[],
  limit: number,
  normalize: (field: T) => T,
) {
  if (fields.length > limit) fields.length = limit;
  for (let index = 0; index < fields.length; index++) {
    fields[index] = normalize(fields[index]);
  }
}

function writeAnalyticsDataPoint(
  input: {
    blobs: string[];
    doubles: number[];
    indexes: string[];
  },
  dataset = getCloudflareAnalyticsEngineDataset(),
) {
  if (
    !dataset ||
    typeof dataset !== "object" ||
    typeof dataset.writeDataPoint !== "function"
  ) {
    logMissingAnalyticsBinding();
    return;
  }

  try {
    normalizeFields(input.indexes, 1, boundedValue);
    normalizeFields(input.blobs, 20, boundedValue);
    normalizeFields(input.doubles, 20, finiteNumber);
    dataset.writeDataPoint(input);
  } catch (error) {
    logAnalyticsWriteFailure(dataset, error);
  }
}

// Only this event family has a linking key. Never tag feature calls, visits,
// lifecycle totals or favorite changes with it, even within the same request.
export function getAccountReachWriter() {
  const dataset = getCloudflareAnalyticsEngineDataset();
  const env = getCloudflareRuntimeContext()?.env;
  const secret = env?.ACCOUNT_ACTIVITY_KEY;
  if (!dataset || typeof secret !== "string" || secret.trim().length < 64)
    return;

  const development =
    env?.NODE_ENV === "development" || env?.NODE_ENV === "test";
  const testAccounts = env?.ACCOUNT_ACTIVITY_TEST_USER_IDS;
  // Capture the binding while the request is current. Streaming responses
  // may release their request scope before the cleanup callback runs.
  return (
    kind: "active" | "registered",
    userId: string,
    occurredAt: number,
    activity: AccountActivity,
  ) => {
    if (!userId) return;
    try {
      const excluded =
        development ||
        (typeof testAccounts === "string" &&
          testAccounts.split(",").some((id) => id.trim() === userId))
          ? "development"
          : activity;
      if (excluded !== "interactive") {
        writeAnalyticsDataPoint(
          {
            indexes: [`account-excluded:${excluded}`],
            blobs: ["account_activity_excluded_v1", excluded, kind],
            doubles: [1],
          },
          dataset,
        );
        return;
      }
      writeAnalyticsDataPoint(
        accountReachPoint(secret.trim(), kind, userId, occurredAt),
        dataset,
      );
    } catch {
      // Never fall back to the account ID or fail the business request.
    }
  };
}

export function writeAccountReachCoverage() {
  if (!getAccountReachWriter()) return;
  writeAnalyticsDataPoint({
    indexes: ["account-coverage"],
    blobs: ["account_reach_coverage_v2"],
    doubles: [1],
  });
}

export function writeAccountCreatedAnalytics(
  userId: string,
  activity: AccountActivity,
) {
  writeAnalyticsDataPoint({
    indexes: ["account-lifecycle"],
    blobs: ["account_lifecycle_v1", "created"],
    doubles: [1],
  });
  getAccountReachWriter()?.("registered", userId, Date.now(), activity);
}

export function writeAccountDeletedAnalytics() {
  writeAnalyticsDataPoint({
    indexes: ["account-lifecycle"],
    blobs: ["account_lifecycle_v1", "deleted"],
    doubles: [1],
  });
}

export function writeFavoriteChangeAnalytics(
  kind: SavedItemType,
  action: "add" | "remove",
  quantity: number,
) {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) return;
  writeAnalyticsDataPoint({
    indexes: ["favorite-change"],
    blobs: ["favorite_change_v1", kind, action],
    doubles: [quantity],
  });
}

export function writeFavoriteSnapshotAnalytics(
  rows: readonly FavoriteUsageRow[],
) {
  writeAnalyticsDataPoint(favoriteSnapshotPoint(rows));
}

export function writeMapActionAnalytics(
  action: import("./map-action").MapAction,
) {
  writeAnalyticsDataPoint({
    indexes: ["map-action"],
    blobs: ["map_action_v1", action],
    doubles: [1],
  });
}

export function writeWebVisitAnalytics(
  seconds: number,
  audience: VisitAudience,
) {
  writeAnalyticsDataPoint({
    indexes: ["web-visit"],
    blobs: ["web_visit_v1", audience],
    doubles: [seconds],
  });
}

export function writeFeatureOperationAnalytics(
  input: FeatureOperationAnalyticsInput,
) {
  const allowed = FEATURE_ANALYTICS_ALLOWED;
  const feature = finiteEnum(input.feature, allowed.feature);
  if (feature === "unknown" || feature === "account.activity") return;

  writeAnalyticsDataPoint({
    indexes: [`feature:${feature}`],
    blobs: [
      "feature_operation_v1",
      feature,
      finiteEnum(input.operation, allowed.operation),
      finiteEnum(input.protocol, allowed.protocol),
      finiteEnum(input.surface, allowed.surface),
      finiteEnum(input.authMode, allowed.authMode),
      finiteEnum(input.outcome, allowed.outcome),
      finiteEnum(input.errorClass, allowed.errorClass),
    ],
    doubles: [input.durationMs],
  });
}

export function writeRuntimeIssueAnalytics(input: {
  level: "warn" | "error";
  event: string;
  status?: number | null;
}) {
  const category =
    RUNTIME_ISSUE_FAMILIES.find(([prefix]) =>
      input.event.startsWith(prefix),
    )?.[1] ?? "other";
  writeAnalyticsDataPoint({
    indexes: [`runtime-issue:${category}`],
    blobs: [
      "runtime_issue_v1",
      input.level,
      category,
      input.status == null ? "none" : statusClass(input.status),
    ],
    doubles: [],
  });
}

export function writeWorkerRequestAnalytics(
  input: WorkerRequestAnalyticsInput,
) {
  const routeFamily = workerRouteFamily(input.route);
  const requestClass = finiteEnum(input.requestClass, WORKER_REQUEST_CLASSES);
  const cacheOutcome = finiteEnum(input.cacheOutcome, EDGE_CACHE_OUTCOMES);
  writeAnalyticsDataPoint({
    indexes: [`worker:${routeFamily}`],
    blobs: [
      "worker_request_v2",
      "finish",
      routeFamily,
      requestClass,
      safeHttpMethod(input.method),
      statusClass(input.status),
      cacheOutcome,
      ...(input.sectionDetailPage ? ["section-detail"] : []),
    ],
    doubles: [finiteNumber(input.durationMs), input.status],
  });
}

export function writeApiRequestAnalytics(input: ApiRequestAnalyticsInput) {
  const routeFamily = apiRouteFamily(input.route);
  writeAnalyticsDataPoint({
    indexes: [`api:${routeFamily}`],
    blobs: [
      "api_request_v3",
      finiteEnum(input.event, API_EVENTS),
      safeHttpMethod(input.method),
      routeFamily,
      statusClass(input.status),
      finiteEnum(input.authMode, API_AUTH_MODES),
    ],
    doubles: [input.ioObservedDurationMs, input.status],
  });
}

export function writePageRequestAnalytics(input: PageRequestAnalyticsInput) {
  // The SvelteKit hook supplies the matched manifest ID with placeholder parameters.
  const route = input.routeId ?? "unmatched";
  const hasResponseBytes = input.responseBytes !== undefined;
  writeAnalyticsDataPoint({
    indexes: [`page:${route}`],
    blobs: [
      "page_request_v2",
      finiteEnum(input.event, PAGE_EVENTS),
      route,
      safeHttpMethod(input.method),
      statusClass(input.status),
      finiteEnum(input.locale, PAGE_LOCALES),
      finiteEnum(input.authMode, PAGE_AUTH_MODES),
      hasResponseBytes ? "response_bytes_known" : "response_bytes_unknown",
      finiteEnum(input.ssrClass, PAGE_SSR_CLASSES),
      finiteEnum(input.authSignalPresence, PAGE_AUTH_SIGNAL_PRESENCE),
      finiteEnum(input.catalogDetailTab, PAGE_CATALOG_DETAIL_TABS),
    ],
    doubles: [
      input.ioObservedDurationMs,
      input.status,
      input.responseBytes ?? 0,
      input.authIoObservedDurationMs,
      input.appIoObservedDurationMs,
    ],
  });
}

export function writeMcpToolAnalytics(
  name: string,
  outcome: ToolExecutionOutcome,
  durationMs: number,
) {
  const point = mcpToolPoint(name, outcome, durationMs);
  if (point) writeAnalyticsDataPoint(point);
}

export function writeMcpTransportAnalytics(input: McpTransportAnalyticsInput) {
  const rpcSummary = input.rpcSummary;
  const bodyKind = rpcSummary
    ? finiteEnum(rpcSummary.bodyKind, MCP_BODY_KINDS)
    : "none";
  writeAnalyticsDataPoint({
    indexes: [`mcp:${finiteEnum(input.phase, MCP_RESPONSE_PHASES)}`],
    blobs: [
      "mcp_transport_v3",
      finiteEnum(input.phase, MCP_RESPONSE_PHASES),
      mcpMethodFamily(rpcSummary),
      mcpPathFamily(input.path),
      statusClass(input.status),
      bodyKind,
      mcpToolFamily(rpcSummary),
      mcpErrorClass(input.errorName),
      input.hasError
        ? "error"
        : input.responseIncomplete
          ? "unknown"
          : "success",
      input.replyOutcome ?? "none",
      input.deliveryStatus ?? "none",
      // Append only. Historical v3 points lack these three dimensions.
      ...input.client,
      input.protocolFamily,
    ],
    doubles: [
      input.ioObservedDurationMs,
      rpcSummary?.rpcCount ?? 0,
      input.toolCount ?? 0,
      input.requestBytes ?? 0,
      input.responseBytes ?? 0,
      // The existing slot flags incomplete observations, including older capped reads.
      input.responseIncomplete ? 1 : 0,
    ],
  });
}

export function writeOAuthEventAnalytics(input: OAuthEventAnalyticsInput) {
  const status = input.status ?? 0;
  const pathFamily = oauthPathFamily(input.path ?? "");
  writeAnalyticsDataPoint({
    indexes: [`oauth:${pathFamily}`],
    blobs: [
      "oauth_event_v3",
      finiteEnum(input.event, OAUTH_EVENTS),
      safeHttpMethod(input.method ?? ""),
      pathFamily,
      statusClass(status),
      input.grantType === undefined || input.grantType === null
        ? "none"
        : finiteEnum(input.grantType, OAUTH_GRANT_TYPES),
      input.hasResource === undefined
        ? "resource_unknown"
        : input.hasResource
          ? "has_resource"
          : "no_resource",
      input.statusReason === undefined
        ? "none"
        : finiteEnum(input.statusReason, OAUTH_STATUS_REASONS),
      input.phase === undefined
        ? "none"
        : finiteEnum(input.phase, OAUTH_PHASES),
      input.errorName === undefined ? "none" : mcpErrorClass(input.errorName),
    ],
    doubles: [
      input.ioObservedDurationMs,
      status,
      input.resourceCount ?? 0,
      input.scopeCount ?? 0,
    ],
  });
}

export function writeAuditWriteAnalytics(input: AuditWriteAnalyticsInput) {
  const action = finiteEnum(input.action, AUDIT_ACTIONS);
  const targetType = finiteEnum(input.targetType, AUDIT_TARGET_TYPES);
  writeAnalyticsDataPoint({
    indexes: [`audit:${action}`],
    blobs: [
      "audit_write_v2",
      finiteEnum(input.event, AUDIT_EVENTS),
      action,
      targetType,
    ],
    doubles: [input.ioObservedDurationMs],
  });
}

export function writeQueueBatchAnalytics(input: QueueBatchAnalyticsInput) {
  const queue = finiteEnum(input.queue, QUEUE_NAMES);
  writeAnalyticsDataPoint({
    indexes: [`queue:${queue}`],
    blobs: [
      "queue_batch_v1",
      "finish",
      queue,
      finiteEnum(input.outcome, QUEUE_OUTCOMES),
      finiteEnum(input.messageType, QUEUE_MESSAGE_TYPES),
    ],
    doubles: [
      finiteNumber(input.durationMs),
      boundedCount(input.batchSize),
      boundedCount(input.processed),
      boundedCount(input.acked),
      boundedCount(input.retried),
      boundedCount(input.invalid),
      boundedCount(input.maxAgeMs),
      boundedCount(input.maxAttempts),
    ],
  });
}

/**
 * One data point per scheduled (cron) invocation outcome. The task name is
 * recorded as the index so a failing cron task is identifiable without joining
 * logs on traceId, and the error class is the only failure detail retained.
 */
export function writeScheduledTaskAnalytics(
  input: ScheduledTaskAnalyticsInput,
) {
  const task = scheduledTaskName(input.task);
  writeAnalyticsDataPoint({
    indexes: [`scheduled:${task}`],
    blobs: [
      "scheduled_task_v1",
      finiteEnum(input.event, SCHEDULED_EVENTS),
      task,
      input.errorName === undefined ? "none" : boundedValue(input.errorName),
    ],
    doubles: [finiteNumber(input.ioObservedDurationMs)],
  });
}

export function writeStorageOperationAnalytics(
  input: StorageOperationAnalyticsInput,
) {
  writeAnalyticsDataPoint({
    indexes: [`storage:${boundedValue(input.operation)}`],
    blobs: ["storage_operation_v2", input.event, input.operation],
    doubles: [input.ioObservedDurationMs, input.size ?? 0],
  });
}

export function writeCacheEventAnalytics(input: CacheEventAnalyticsInput) {
  const event = finiteEnum(input.event, CACHE_EVENTS);
  const namespace = cacheNamespace(input.namespace);
  const reason = finiteEnum(input.reason ?? "none", CACHE_REASONS);
  writeAnalyticsDataPoint({
    indexes: [`cache:${namespace}`],
    blobs: ["public_runtime_cache_v3", event, namespace, reason],
    doubles: [input.ioObservedDurationMs, input.ttlMs, input.storeSize],
  });
}

export function writeCalendarFeedCacheAnalytics(
  input: CalendarFeedCacheAnalyticsInput,
) {
  const feed = finiteEnum(input.feed, CALENDAR_FEEDS);
  const status = finiteEnum(input.status, CALENDAR_CACHE_STATUSES);
  writeAnalyticsDataPoint({
    indexes: [`cache:calendar:${feed}`],
    blobs: ["calendar_feed_cache", feed, status],
    doubles: [input.ttlMs, input.storeSize],
  });
}

export function writeCalendarExportRebuildAnalytics(
  input: CalendarExportRebuildAnalyticsInput,
) {
  const status = finiteEnum(input.status, CALENDAR_REBUILD_STATUSES);
  writeAnalyticsDataPoint({
    indexes: [`calendar_export_rebuild_${status}`],
    blobs: ["calendar_export_rebuild", status],
    doubles: [1],
  });
}

export function writeWorkspaceOverviewStageAnalytics(
  input: WorkspaceOverviewStageAnalyticsInput,
) {
  const stage = finiteEnum(input.stage, WORKSPACE_OVERVIEW_STAGES);
  const status = finiteEnum(input.status, WORKSPACE_STAGE_STATUSES);
  writeAnalyticsDataPoint({
    indexes: [`workspace:overview:${stage}`],
    blobs: ["workspace_overview_stage_v1", stage, status],
    doubles: [input.ioObservedDurationMs],
  });
}

export function writeWorkspaceRouteStageAnalytics(
  input: WorkspaceRouteStageAnalyticsInput,
) {
  const route = finiteEnum(input.route, WORKSPACE_ROUTES);
  const stage = workspaceRouteStage(input.route, input.stage);
  const status = finiteEnum(input.status, WORKSPACE_STAGE_STATUSES);
  writeAnalyticsDataPoint({
    indexes: [`workspace:${route}:${stage}`],
    blobs: ["workspace_route_stage_v1", route, stage, status],
    doubles: [input.ioObservedDurationMs],
  });
}

export function writeCommentsStageAnalytics(
  input: CommentsStageAnalyticsInput,
) {
  const stage = finiteEnum(input.stage, COMMENTS_STAGES);
  const dbContext = finiteEnum(input.dbContext, DB_STAGE_CONTEXTS);
  const dbLabel = finiteEnum(input.dbLabel, DB_STAGE_LABELS);
  const outcome = finiteEnum(input.outcome, DB_STAGE_OUTCOMES);
  writeAnalyticsDataPoint({
    indexes: [`comments:${stage}`],
    blobs: ["comments_stage_v1", stage, dbContext, dbLabel, outcome],
    doubles: [
      finiteNumber(input.durationMs),
      boundedCount(input.dbQueryCount),
      boundedCount(input.dbTransactionCount),
      boundedCount(input.loadedCount),
      boundedCount(input.rootCount),
    ],
  });
}

export function writeWorkspaceStageAnalytics(
  input: WorkspaceStageAnalyticsInput,
) {
  const stage = finiteEnum(input.stage, WORKSPACE_STAGES);
  const countState = finiteEnum(input.countState, WORKSPACE_STAGE_COUNT_STATES);
  const dbContext = finiteEnum(input.dbContext, WORKSPACE_DB_STAGE_CONTEXTS);
  const dbLabel = finiteEnum(input.dbLabel, DB_STAGE_LABELS);
  const outcome = finiteEnum(input.outcome, DB_STAGE_OUTCOMES);
  const counts =
    countState === "unknown"
      ? [0, 0, 0, 0, 0]
      : [
          boundedCount(input.dbQueryCount),
          boundedCount(input.dbTransactionCount),
          boundedCount(input.loadedCount),
          boundedCount(input.rootCount),
          boundedCount(input.subscribedSectionCount),
        ];
  writeAnalyticsDataPoint({
    indexes: [`workspace:${stage}`],
    blobs: [
      "workspace_stage_v2",
      stage,
      dbContext,
      dbLabel,
      outcome,
      countState,
    ],
    doubles: [finiteNumber(input.durationMs), ...counts],
  });
}

export function writeGraphqlOperationAnalytics(
  input: GraphqlOperationAnalyticsInput,
) {
  const operationType = finiteEnum(
    input.operationType,
    GRAPHQL_OPERATION_TYPES,
  );
  const authMode = finiteEnum(input.authMode, GRAPHQL_AUTH_MODES);
  const operationFamily =
    input.operationName === "anonymous"
      ? "anonymous"
      : input.operationName === "unknown"
        ? "unknown"
        : "named";
  writeAnalyticsDataPoint({
    indexes: [`graphql:${operationType}`],
    blobs: [
      "graphql_operation_v3",
      operationFamily,
      operationType,
      authMode,
      input.errorCount > 0 || input.internalErrorCount > 0
        ? "error"
        : "success",
    ],
    doubles: [
      finiteNumber(input.ioObservedDurationMs),
      boundedCount(input.topLevelFieldCount),
      boundedCount(input.estimatedCost),
      boundedCount(input.errorCount),
      boundedCount(input.internalErrorCount),
    ],
  });
}

export function writeDatabaseOperationAnalytics(input: {
  operation: DatabaseOperation;
  outcome: "error" | "success";
  ioObservedDurationMs: number;
}) {
  const operation = finiteEnum(input.operation, databaseOperations);
  writeAnalyticsDataPoint({
    indexes: [`database:${operation}`],
    blobs: [
      "database_operation_v1",
      operation,
      finiteEnum(input.outcome, DB_STAGE_OUTCOMES),
    ],
    doubles: [input.ioObservedDurationMs],
  });
}

export function writeDatabaseEventAnalytics(
  input: DatabaseEventAnalyticsInput,
) {
  writeAnalyticsDataPoint({
    indexes: [`database:${input.event}`],
    blobs: ["database_event", input.event, boundedValue(input.errorName)],
    doubles: [1],
  });
}
