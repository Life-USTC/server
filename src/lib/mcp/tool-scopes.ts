import type {
  ExperienceFeature,
  ExperienceOperation,
  FeatureOperation,
} from "@/lib/metrics/feature-operation";
import {
  type RestFeature,
  restReadScope,
  restWriteScope,
} from "@/lib/oauth/constants";

type ToolScopeRequirement = {
  action: "read" | "write";
  feature: RestFeature;
};

type ToolPolicy = {
  scopes: ToolScopeRequirement[];
  event: FeatureOperation | null;
};

function catalog(
  feature: ExperienceFeature,
  operation: ExperienceOperation,
): ToolPolicy {
  return { scopes: [], event: { feature, operation } };
}

// The grant controls access. A finer-grained analytics label never grants permission.
function scoped(action: ToolScopeRequirement["action"]) {
  return (
    ...args:
      | [grant: RestFeature & ExperienceFeature, operation: ExperienceOperation]
      | [
          grant: RestFeature,
          operation: ExperienceOperation,
          metric: ExperienceFeature,
        ]
  ): ToolPolicy => ({
    scopes: [{ feature: args[0], action }],
    event: {
      feature: args.length === 3 ? args[2] : args[0],
      operation: args[1],
    },
  });
}

const read = scoped("read");
const write = scoped("write");

const tools: Record<string, ToolPolicy> = {
  // GraphQL resolves both scopes and events per field.
  graphql_operation_run: { scopes: [], event: null },
  account_profile_get: read("account.profile", "get"),
  account_client_activity_list: read("account.client-activity", "list"),
  community_user_get: read("community.user", "get"),
  workspace_todo_list: read("workspace.todo", "list"),
  workspace_todo_create: write("workspace.todo", "create"),
  workspace_todo_update: write("workspace.todo", "update"),
  workspace_todo_delete: write("workspace.todo", "delete"),
  workspace_homework_list: read("workspace.homework", "list"),
  workspace_homework_completion_set: write(
    "workspace.homework",
    "set_completion",
  ),
  community_section_homework_list: read("community.section-homework", "list"),
  community_section_homework_create: write(
    "community.section-homework",
    "create",
  ),
  community_section_homework_update: write(
    "community.section-homework",
    "update",
  ),
  community_section_homework_delete: write(
    "community.section-homework",
    "delete",
  ),
  workspace_young_event_subscription_list: read(
    "workspace.young-subscription",
    "list",
    "workspace.event-subscription",
  ),
  workspace_young_event_subscription_get: read(
    "workspace.young-subscription",
    "get",
    "workspace.event-subscription",
  ),
  workspace_young_event_subscription_set: write(
    "workspace.young-subscription",
    "update",
    "workspace.event-subscription",
  ),
  workspace_young_organizer_subscription_list: read(
    "workspace.young-subscription",
    "list",
    "workspace.organizer-subscription",
  ),
  workspace_young_organizer_subscription_set: write(
    "workspace.young-subscription",
    "update",
    "workspace.organizer-subscription",
  ),
  workspace_weather_reminders_get: read(
    "workspace.notification-preference",
    "get",
    "workspace.weather-reminder",
  ),
  workspace_weather_reminders_set: write(
    "workspace.notification-preference",
    "update",
    "workspace.weather-reminder",
  ),
  workspace_notification_preferences_get: read(
    "workspace.notification-preference",
    "get",
    "workspace.notification",
  ),
  workspace_notification_preference_set: write(
    "workspace.notification-preference",
    "update",
  ),
  workspace_reminder_list: read("workspace.reminder", "list"),
  workspace_saved_item_list: read("workspace.saved-item", "list"),
  workspace_saved_item_get: read("workspace.saved-item", "get"),
  workspace_saved_item_set: write("workspace.saved-item", "update"),
  workspace_notice_keyword_list: read("workspace.notice-keyword", "list"),
  workspace_notice_keyword_set: write("workspace.notice-keyword", "update"),
  workspace_reminder_create: write("workspace.reminder", "create"),
  workspace_reminder_update: write("workspace.reminder", "update"),
  workspace_reminder_delete: write("workspace.reminder", "delete"),
  workspace_notification_list: read("workspace.notification", "list"),
  workspace_notification_read: write("workspace.notification", "update"),
  workspace_young_notification_list: read(
    "workspace.young-notification",
    "list",
    "workspace.notification",
  ),
  workspace_young_notification_read: write(
    "workspace.young-notification",
    "update",
    "workspace.notification",
  ),
  workspace_young_organizer_subscription_get: read(
    "workspace.young-subscription",
    "get",
    "workspace.organizer-subscription",
  ),
  workspace_calendar_feed_get: read(
    "workspace.subscription",
    "get",
    "workspace.calendar",
  ),
  workspace_subscription_list: read("workspace.subscription", "list"),
  workspace_subscription_add: write("workspace.subscription", "create"),
  workspace_subscription_kind_update: write("workspace.subscription", "update"),
  workspace_subscription_remove: write("workspace.subscription", "delete"),
  workspace_subscription_import: write("workspace.subscription", "import"),
  catalog_section_calendar_feed_get: catalog("workspace.calendar", "get"),
  workspace_calendar_event_list: read("workspace.calendar", "list"),
  workspace_calendar_timeline_get: read("workspace.calendar", "get"),
  community_comment_list: read("community.comment", "list"),
  community_comment_get: read("community.comment", "get"),
  community_comment_replies: read("community.comment", "list"),
  community_comment_create: write("community.comment", "create"),
  community_comment_update: write("community.comment", "update"),
  community_comment_delete: write("community.comment", "delete"),
  community_comment_reaction_add: write(
    "community.comment",
    "create",
    "community.reaction",
  ),
  community_comment_reaction_remove: write(
    "community.comment",
    "delete",
    "community.reaction",
  ),
  community_description_get: read("community.description", "get"),
  community_description_set: write("community.description", "update"),
  workspace_upload_list: read("workspace.upload", "list"),
  workspace_upload_rename: write("workspace.upload", "update"),
  workspace_upload_delete: write("workspace.upload", "delete"),
  workspace_snapshot_get: read("workspace.overview", "get"),
  catalog_link_list: catalog("catalog.link", "list"),
  workspace_link_pin_list: read("workspace.link-pin", "list"),
  workspace_link_pin_set: write("workspace.link-pin", "update"),
  workspace_deadline_list: read("workspace.overview", "list"),
  workspace_overview_get: read("workspace.overview", "get"),
  workspace_schedule_next: {
    scopes: [
      { feature: "workspace.overview", action: "read" },
      { feature: "workspace.schedule", action: "read" },
    ],
    event: { feature: "workspace.schedule", operation: "get" },
  },
  catalog_bus_timetable_get: catalog("catalog.bus", "get"),
  catalog_bus_route_list: catalog("catalog.bus", "list"),
  catalog_bus_route_get: catalog("catalog.bus", "get"),
  workspace_bus_preferences_get: read("workspace.bus-preferences", "get"),
  workspace_bus_preferences_set: write("workspace.bus-preferences", "update"),
  catalog_bus_route_search: catalog("catalog.bus", "search"),
  catalog_bus_departure_next: catalog("catalog.bus", "get"),
  catalog_weather_get: catalog("catalog.weather", "get"),
  catalog_rooms_map: catalog("campus.room", "get"),
  catalog_young_event_list: catalog("catalog.event", "list"),
  catalog_young_event_get: catalog("catalog.event", "get"),
  catalog_young_organizer_list: catalog("catalog.organizer", "list"),
  catalog_young_organizer_get: catalog("catalog.organizer", "get"),
  catalog_course_search: catalog("catalog.course", "search"),
  catalog_course_get: catalog("catalog.course", "get"),
  catalog_course_section_list: catalog("catalog.section", "list"),
  catalog_semester_list: catalog("catalog.semester", "list"),
  catalog_semester_current: catalog("catalog.semester", "get"),
  catalog_section_get: catalog("catalog.section", "get"),
  catalog_section_search: catalog("catalog.section", "search"),
  catalog_section_match_preview: catalog("catalog.section", "match"),
  catalog_teacher_search: catalog("catalog.teacher", "search"),
  catalog_teacher_get: catalog("catalog.teacher", "get"),
  catalog_teacher_section_list: catalog("catalog.section", "list"),
  catalog_schedule_list: catalog("catalog.schedule", "list"),
  catalog_section_schedule_list: catalog("catalog.schedule", "list"),
  workspace_schedule_list: read("workspace.schedule", "list"),
  catalog_section_exam_list: catalog("catalog.exam", "list"),
  workspace_exam_list: read("workspace.exam", "list"),
};

export function hasExplicitMcpToolScopes(name: string): boolean {
  return Object.hasOwn(tools, name);
}

function policy(name: string) {
  return hasExplicitMcpToolScopes(name) ? tools[name] : undefined;
}

export function getMcpFeatureOperation(name: string) {
  return policy(name)?.event;
}

export function getExplicitMcpToolScopeNames(): string[] {
  return Object.keys(tools);
}

export function isPublicMcpTool(name: string): boolean {
  return name.startsWith("catalog_") && policy(name)?.scopes.length === 0;
}

export function mcpToolCallsRequireAuthentication(names: string[]): boolean {
  return names.some(
    (name) => hasExplicitMcpToolScopes(name) && !isPublicMcpTool(name),
  );
}

export function getRequiredMcpScopes(
  toolName: string | string[] | undefined,
): string[] {
  const scopes = new Set<string>();
  const names = typeof toolName === "string" ? [toolName] : (toolName ?? []);
  for (const name of names) {
    for (const { action, feature } of policy(name)?.scopes ?? []) {
      scopes.add(
        action === "write" ? restWriteScope(feature) : restReadScope(feature),
      );
    }
  }
  return Array.from(scopes);
}

export function getMcpToolUsageCategory(name: string) {
  const scopes = policy(name)?.scopes;
  return scopes?.find(({ action }) => action === "write") ?? scopes?.[0];
}

export function isMcpWriteTool(name: string): boolean {
  return getMcpToolUsageCategory(name)?.action === "write";
}

export function getMcpWriteRateLimitTier(name: string): "batch" | "write" {
  return name === "workspace_subscription_import" ? "batch" : "write";
}

export function getMcpWriteRateLimitAction(name: string): string {
  const features = new Set(
    policy(name)
      ?.scopes.filter(({ action }) => action === "write")
      .map(({ feature }) => feature),
  );
  if (!features.size) throw new Error(`MCP tool ${name} has no write scope`);
  const action =
    getMcpWriteRateLimitTier(name) === "batch" ? "batch-write" : "write";
  return `${[...features].sort().join("+")}:${action}`;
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

// Preserve call order and duplicates. Only tools/call messages need a tool scope.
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
