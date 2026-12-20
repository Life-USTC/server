import {
  type RestFeature,
  restReadScope,
  restWriteScope,
} from "@/lib/oauth/constants";

type ToolScopeRequirement = {
  action: "read" | "write";
  feature: RestFeature;
};

const BATCH_WRITE_TOOLS = new Set(["workspace_subscription_import"]);

/**
 * Maps every registered MCP tool name to the feature action scope(s) it needs.
 *
 * Registered tools must be present in this map; server startup asserts that
 * registration, scope, and output-schema metadata stay aligned. Unknown RPC
 * tool names still fall back to the generic MCP request scope before the SDK
 * returns its tool-not-found response.
 */
const TOOL_SCOPE_MAP: Record<string, ToolScopeRequirement[]> = {
  // Exact scopes vary by selected fields and are enforced by GraphQL resolvers.
  graphql_operation_run: [],

  // Profile
  account_profile_get: [{ feature: "account.profile", action: "read" }],
  account_client_activity_list: [
    { feature: "account.client-activity", action: "read" },
  ],
  community_user_get: [{ feature: "community.user", action: "read" }],

  // Todos
  workspace_todo_list: [{ feature: "workspace.todo", action: "read" }],
  workspace_todo_create: [{ feature: "workspace.todo", action: "write" }],
  workspace_todo_update: [{ feature: "workspace.todo", action: "write" }],
  workspace_todo_delete: [{ feature: "workspace.todo", action: "write" }],

  // Homeworks
  workspace_homework_list: [{ feature: "workspace.homework", action: "read" }],
  workspace_homework_completion_set: [
    { feature: "workspace.homework", action: "write" },
  ],
  community_section_homework_list: [
    { feature: "community.section-homework", action: "read" },
  ],
  community_section_homework_create: [
    { feature: "community.section-homework", action: "write" },
  ],
  community_section_homework_update: [
    { feature: "community.section-homework", action: "write" },
  ],
  community_section_homework_delete: [
    { feature: "community.section-homework", action: "write" },
  ],

  workspace_young_event_subscription_list: [
    { feature: "workspace.young-subscription", action: "read" },
  ],
  workspace_young_event_subscription_get: [
    { feature: "workspace.young-subscription", action: "read" },
  ],
  workspace_young_event_subscription_set: [
    { feature: "workspace.young-subscription", action: "write" },
  ],
  workspace_young_organizer_subscription_list: [
    { feature: "workspace.young-subscription", action: "read" },
  ],
  workspace_young_organizer_subscription_set: [
    { feature: "workspace.young-subscription", action: "write" },
  ],
  workspace_weather_reminders_get: [
    { feature: "workspace.notification-preference", action: "read" },
  ],
  workspace_weather_reminders_set: [
    { feature: "workspace.notification-preference", action: "write" },
  ],
  workspace_notification_preferences_get: [
    { feature: "workspace.notification-preference", action: "read" },
  ],
  workspace_notification_preference_set: [
    { feature: "workspace.notification-preference", action: "write" },
  ],
  workspace_reminder_list: [{ feature: "workspace.reminder", action: "read" }],
  workspace_saved_item_list: [
    { feature: "workspace.saved-item", action: "read" },
  ],
  workspace_saved_item_get: [
    { feature: "workspace.saved-item", action: "read" },
  ],
  workspace_saved_item_set: [
    { feature: "workspace.saved-item", action: "write" },
  ],
  workspace_notice_keyword_list: [
    { feature: "workspace.notice-keyword", action: "read" },
  ],
  workspace_notice_keyword_set: [
    { feature: "workspace.notice-keyword", action: "write" },
  ],
  workspace_reminder_create: [
    { feature: "workspace.reminder", action: "write" },
  ],
  workspace_reminder_update: [
    { feature: "workspace.reminder", action: "write" },
  ],
  workspace_reminder_delete: [
    { feature: "workspace.reminder", action: "write" },
  ],
  workspace_notification_list: [
    { feature: "workspace.notification", action: "read" },
  ],
  workspace_notification_read: [
    { feature: "workspace.notification", action: "write" },
  ],
  workspace_young_notification_list: [
    { feature: "workspace.young-notification", action: "read" },
  ],
  workspace_young_notification_read: [
    { feature: "workspace.young-notification", action: "write" },
  ],

  workspace_young_organizer_subscription_get: [
    { feature: "workspace.young-subscription", action: "read" },
  ],
  // Section subscriptions
  workspace_calendar_feed_get: [
    { feature: "workspace.subscription", action: "read" },
  ],
  workspace_subscription_list: [
    { feature: "workspace.subscription", action: "read" },
  ],
  workspace_subscription_add: [
    { feature: "workspace.subscription", action: "write" },
  ],
  workspace_subscription_kind_update: [
    { feature: "workspace.subscription", action: "write" },
  ],
  workspace_subscription_remove: [
    { feature: "workspace.subscription", action: "write" },
  ],
  workspace_subscription_import: [
    { feature: "workspace.subscription", action: "write" },
  ],
  catalog_section_calendar_feed_get: [],

  // Calendar
  workspace_calendar_event_list: [
    { feature: "workspace.calendar", action: "read" },
  ],
  workspace_calendar_timeline_get: [
    { feature: "workspace.calendar", action: "read" },
  ],

  // Comments
  community_comment_list: [{ feature: "community.comment", action: "read" }],
  community_comment_get: [{ feature: "community.comment", action: "read" }],
  community_comment_replies: [{ feature: "community.comment", action: "read" }],
  community_comment_create: [{ feature: "community.comment", action: "write" }],
  community_comment_update: [{ feature: "community.comment", action: "write" }],
  community_comment_delete: [{ feature: "community.comment", action: "write" }],
  community_comment_reaction_add: [
    { feature: "community.comment", action: "write" },
  ],
  community_comment_reaction_remove: [
    { feature: "community.comment", action: "write" },
  ],

  // Descriptions
  community_description_get: [
    { feature: "community.description", action: "read" },
  ],
  community_description_set: [
    { feature: "community.description", action: "write" },
  ],

  // Uploads
  workspace_upload_list: [{ feature: "workspace.upload", action: "read" }],
  workspace_upload_rename: [{ feature: "workspace.upload", action: "write" }],
  workspace_upload_delete: [{ feature: "workspace.upload", action: "write" }],

  // Workspace / overview
  workspace_snapshot_get: [{ feature: "workspace.overview", action: "read" }],
  catalog_link_list: [],
  workspace_link_pin_list: [{ feature: "workspace.link-pin", action: "read" }],
  workspace_link_pin_set: [{ feature: "workspace.link-pin", action: "write" }],
  workspace_deadline_list: [{ feature: "workspace.overview", action: "read" }],
  workspace_overview_get: [{ feature: "workspace.overview", action: "read" }],
  workspace_schedule_next: [
    { feature: "workspace.overview", action: "read" },
    { feature: "workspace.schedule", action: "read" },
  ],

  // Bus
  catalog_bus_timetable_get: [],
  catalog_bus_route_list: [],
  catalog_bus_route_get: [],
  workspace_bus_preferences_get: [
    { feature: "workspace.bus-preferences", action: "read" },
  ],
  workspace_bus_preferences_set: [
    { feature: "workspace.bus-preferences", action: "write" },
  ],
  catalog_bus_route_search: [],
  catalog_bus_departure_next: [],

  // Weather
  catalog_weather_get: [],
  catalog_rooms_map: [],

  // Young events
  catalog_young_event_list: [],
  catalog_young_event_get: [],
  catalog_young_organizer_list: [],
  catalog_young_organizer_get: [],

  // Course catalog
  catalog_course_search: [],
  catalog_course_get: [],
  catalog_semester_list: [],
  catalog_semester_current: [],

  // Sections
  catalog_section_get: [],
  catalog_section_search: [],
  catalog_section_match_preview: [],

  // Teachers
  catalog_teacher_search: [],
  catalog_teacher_get: [],

  // Schedules
  catalog_schedule_list: [],
  catalog_section_schedule_list: [],
  workspace_schedule_list: [{ feature: "workspace.schedule", action: "read" }],

  // Exams
  catalog_section_exam_list: [],
  workspace_exam_list: [{ feature: "workspace.exam", action: "read" }],
};

export function hasExplicitMcpToolScopes(name: string): boolean {
  return Object.hasOwn(TOOL_SCOPE_MAP, name);
}

export function getExplicitMcpToolScopeNames(): string[] {
  return Object.keys(TOOL_SCOPE_MAP);
}

export function isPublicMcpTool(name: string): boolean {
  return (
    name.startsWith("catalog_") &&
    hasExplicitMcpToolScopes(name) &&
    TOOL_SCOPE_MAP[name]?.length === 0
  );
}

export function mcpToolCallsRequireAuthentication(names: string[]): boolean {
  return names.some(
    (name) => hasExplicitMcpToolScopes(name) && !isPublicMcpTool(name),
  );
}

/**
 * Returns the canonical OAuth scope strings required for the given tool name(s).
 *
 * - A single tool name returns the scopes for that tool.
 * - An array of tool names returns the union of their required scopes.
 * - An unknown/missing tool name contributes no additional scope requirement.
 */
export function getRequiredMcpScopes(
  toolName: string | string[] | undefined,
): string[] {
  const names =
    typeof toolName === "string"
      ? [toolName]
      : Array.isArray(toolName)
        ? toolName
        : [];

  const scopes = new Set<string>();
  for (const name of names) {
    const mapped = TOOL_SCOPE_MAP[name];
    if (mapped) {
      for (const requirement of mapped) {
        scopes.add(
          requirement.action === "write"
            ? restWriteScope(requirement.feature)
            : restReadScope(requirement.feature),
        );
      }
    }
  }

  return Array.from(scopes);
}

export function getMcpToolUsageCategory(
  name: string,
): { feature: RestFeature; action: "read" | "write" } | undefined {
  const requirements = TOOL_SCOPE_MAP[name];
  if (!requirements || requirements.length === 0) return undefined;
  return (
    requirements.find((requirement) => requirement.action === "write") ??
    requirements[0]
  );
}

export function isMcpWriteTool(name: string): boolean {
  return (
    TOOL_SCOPE_MAP[name]?.some(({ action }) => action === "write") ?? false
  );
}

export function getMcpWriteRateLimitTier(name: string): "batch" | "write" {
  return BATCH_WRITE_TOOLS.has(name) ? "batch" : "write";
}

export function getMcpWriteRateLimitAction(name: string): string {
  const features = Array.from(
    new Set(
      (TOOL_SCOPE_MAP[name] ?? [])
        .filter(({ action }) => action === "write")
        .map(({ feature }) => feature),
    ),
  ).sort();
  if (features.length === 0) {
    throw new Error(`MCP tool ${name} has no write scope`);
  }
  const action = BATCH_WRITE_TOOLS.has(name) ? "batch-write" : "write";
  return `${features.join("+")}:${action}`;
}

type McpJsonRpcMessage = {
  method?: unknown;
  params?: { name?: unknown };
};

function isToolCallMessage(value: unknown): value is McpJsonRpcMessage & {
  method: "tools/call";
  params: { name: string };
} {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as McpJsonRpcMessage).method === "tools/call" &&
    typeof (value as McpJsonRpcMessage).params?.name === "string"
  );
}

/**
 * Parses a JSON-RPC MCP request body and returns tool names in request order,
 * preserving duplicate calls. Only `tools/call` messages are considered;
 * other methods (ping, initialization, `tools/list`, etc.) do not carry a
 * tool-name scope gate.
 *
 * The request is cloned before reading so the original body stream remains
 * available for downstream transport handling.
 */
export function extractMcpToolCallNames(body: unknown): string[] {
  const messages = Array.isArray(body) ? body : [body];
  const names: string[] = [];
  for (const message of messages) {
    if (isToolCallMessage(message)) {
      names.push(message.params.name);
    }
  }

  return names;
}

export async function extractMcpToolCallNamesFromRequest(
  request: Request,
): Promise<string[]> {
  if (request.method !== "POST") return [];
  try {
    return extractMcpToolCallNames(await request.clone().json());
  } catch {
    return [];
  }
}

export async function extractMcpToolNamesFromRequest(
  request: Request,
): Promise<string[]> {
  return Array.from(new Set(await extractMcpToolCallNamesFromRequest(request)));
}
