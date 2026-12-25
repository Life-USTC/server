import { isRecord } from "@/lib/is-record";
import {
  classifyFeatureError,
  type FeatureOperation,
  type FeatureOperationResult,
  observeFeatureOperation,
} from "@/lib/metrics/feature-operation";

// graphql_operation_run delegates to instrumented GraphQL fields.
export const TOOL_OPERATIONS: Readonly<Record<string, FeatureOperation>> = {
  account_client_activity_list: {
    feature: "account.client-activity",
    operation: "list",
  },
  account_profile_get: { feature: "account.profile", operation: "get" },
  catalog_bus_departure_next: { feature: "catalog.bus", operation: "get" },
  catalog_bus_route_get: { feature: "catalog.bus", operation: "get" },
  catalog_bus_route_list: { feature: "catalog.bus", operation: "list" },
  catalog_bus_route_search: { feature: "catalog.bus", operation: "search" },
  catalog_bus_timetable_get: { feature: "catalog.bus", operation: "get" },
  catalog_link_list: { feature: "catalog.link", operation: "list" },
  catalog_rooms_map: { feature: "campus.room", operation: "get" },
  catalog_schedule_list: { feature: "catalog.schedule", operation: "list" },
  catalog_section_calendar_feed_get: {
    feature: "workspace.calendar",
    operation: "get",
  },
  catalog_section_exam_list: { feature: "catalog.exam", operation: "list" },
  catalog_section_schedule_list: {
    feature: "catalog.schedule",
    operation: "list",
  },
  catalog_semester_current: { feature: "catalog.semester", operation: "get" },
  catalog_semester_list: { feature: "catalog.semester", operation: "list" },
  catalog_weather_get: { feature: "catalog.weather", operation: "get" },
  catalog_young_event_get: { feature: "catalog.event", operation: "get" },
  catalog_young_event_list: { feature: "catalog.event", operation: "list" },
  catalog_young_organizer_get: {
    feature: "catalog.organizer",
    operation: "get",
  },
  catalog_young_organizer_list: {
    feature: "catalog.organizer",
    operation: "list",
  },
  community_comment_create: {
    feature: "community.comment",
    operation: "create",
  },
  community_comment_delete: {
    feature: "community.comment",
    operation: "delete",
  },
  community_comment_get: { feature: "community.comment", operation: "get" },
  community_comment_list: { feature: "community.comment", operation: "list" },
  community_comment_reaction_add: {
    feature: "community.reaction",
    operation: "create",
  },
  community_comment_reaction_remove: {
    feature: "community.reaction",
    operation: "delete",
  },
  community_comment_replies: {
    feature: "community.comment",
    operation: "list",
  },
  community_comment_update: {
    feature: "community.comment",
    operation: "update",
  },
  community_description_get: {
    feature: "community.description",
    operation: "get",
  },
  community_description_set: {
    feature: "community.description",
    operation: "update",
  },
  community_user_get: { feature: "community.user", operation: "get" },
  workspace_bus_preferences_get: {
    feature: "workspace.bus-preferences",
    operation: "get",
  },
  workspace_bus_preferences_set: {
    feature: "workspace.bus-preferences",
    operation: "update",
  },
  workspace_calendar_event_list: {
    feature: "workspace.calendar",
    operation: "list",
  },
  workspace_calendar_feed_get: {
    feature: "workspace.calendar",
    operation: "get",
  },
  workspace_calendar_timeline_get: {
    feature: "workspace.calendar",
    operation: "get",
  },
  workspace_exam_list: { feature: "workspace.exam", operation: "list" },
  workspace_link_pin_list: { feature: "workspace.link-pin", operation: "list" },
  workspace_link_pin_set: {
    feature: "workspace.link-pin",
    operation: "update",
  },
  workspace_notice_keyword_list: {
    feature: "workspace.notice-keyword",
    operation: "list",
  },
  workspace_notice_keyword_set: {
    feature: "workspace.notice-keyword",
    operation: "update",
  },
  workspace_notification_list: {
    feature: "workspace.notification",
    operation: "list",
  },
  workspace_notification_preference_set: {
    feature: "workspace.notification-preference",
    operation: "update",
  },
  workspace_notification_preferences_get: {
    feature: "workspace.notification",
    operation: "get",
  },
  workspace_notification_read: {
    feature: "workspace.notification",
    operation: "update",
  },
  workspace_reminder_create: {
    feature: "workspace.reminder",
    operation: "create",
  },
  workspace_reminder_delete: {
    feature: "workspace.reminder",
    operation: "delete",
  },
  workspace_reminder_list: { feature: "workspace.reminder", operation: "list" },
  workspace_reminder_update: {
    feature: "workspace.reminder",
    operation: "update",
  },
  workspace_saved_item_get: {
    feature: "workspace.saved-item",
    operation: "get",
  },
  workspace_saved_item_list: {
    feature: "workspace.saved-item",
    operation: "list",
  },
  workspace_saved_item_set: {
    feature: "workspace.saved-item",
    operation: "update",
  },
  workspace_schedule_list: { feature: "workspace.schedule", operation: "list" },
  workspace_schedule_next: { feature: "workspace.schedule", operation: "get" },
  workspace_todo_create: { feature: "workspace.todo", operation: "create" },
  workspace_todo_delete: { feature: "workspace.todo", operation: "delete" },
  workspace_todo_list: { feature: "workspace.todo", operation: "list" },
  workspace_todo_update: { feature: "workspace.todo", operation: "update" },
  workspace_upload_delete: { feature: "workspace.upload", operation: "delete" },
  workspace_upload_list: { feature: "workspace.upload", operation: "list" },
  workspace_upload_rename: { feature: "workspace.upload", operation: "update" },
  workspace_weather_reminders_get: {
    feature: "workspace.weather-reminder",
    operation: "get",
  },
  workspace_weather_reminders_set: {
    feature: "workspace.weather-reminder",
    operation: "update",
  },
  workspace_young_event_subscription_get: {
    feature: "workspace.event-subscription",
    operation: "get",
  },
  workspace_young_event_subscription_list: {
    feature: "workspace.event-subscription",
    operation: "list",
  },
  workspace_young_event_subscription_set: {
    feature: "workspace.event-subscription",
    operation: "update",
  },
  workspace_young_notification_list: {
    feature: "workspace.notification",
    operation: "list",
  },
  workspace_young_notification_read: {
    feature: "workspace.notification",
    operation: "update",
  },
  workspace_young_organizer_subscription_get: {
    feature: "workspace.organizer-subscription",
    operation: "get",
  },
  workspace_young_organizer_subscription_list: {
    feature: "workspace.organizer-subscription",
    operation: "list",
  },
  workspace_young_organizer_subscription_set: {
    feature: "workspace.organizer-subscription",
    operation: "update",
  },

  catalog_course_search: { feature: "catalog.course", operation: "search" },
  catalog_course_section_list: {
    feature: "catalog.section",
    operation: "list",
  },
  catalog_course_get: { feature: "catalog.course", operation: "get" },
  catalog_section_search: { feature: "catalog.section", operation: "search" },
  catalog_section_match_preview: {
    feature: "catalog.section",
    operation: "match",
  },
  catalog_section_get: { feature: "catalog.section", operation: "get" },
  catalog_teacher_search: { feature: "catalog.teacher", operation: "search" },
  catalog_teacher_section_list: {
    feature: "catalog.section",
    operation: "list",
  },
  catalog_teacher_get: { feature: "catalog.teacher", operation: "get" },
  workspace_overview_get: { feature: "workspace.overview", operation: "get" },
  workspace_snapshot_get: { feature: "workspace.overview", operation: "get" },
  workspace_deadline_list: { feature: "workspace.overview", operation: "list" },
  workspace_subscription_list: {
    feature: "workspace.subscription",
    operation: "list",
  },
  workspace_subscription_add: {
    feature: "workspace.subscription",
    operation: "create",
  },
  workspace_subscription_remove: {
    feature: "workspace.subscription",
    operation: "delete",
  },
  workspace_subscription_kind_update: {
    feature: "workspace.subscription",
    operation: "update",
  },
  workspace_subscription_import: {
    feature: "workspace.subscription",
    operation: "import",
  },
  workspace_homework_list: { feature: "workspace.homework", operation: "list" },
  workspace_homework_completion_set: {
    feature: "workspace.homework",
    operation: "set_completion",
  },
  community_section_homework_list: {
    feature: "community.section-homework",
    operation: "list",
  },
  community_section_homework_create: {
    feature: "community.section-homework",
    operation: "create",
  },
  community_section_homework_update: {
    feature: "community.section-homework",
    operation: "update",
  },
  community_section_homework_delete: {
    feature: "community.section-homework",
    operation: "delete",
  },
};

export function classifyMcpFeatureResult(
  value: unknown,
): FeatureOperationResult {
  if (!isRecord(value)) return { outcome: "unknown", errorClass: "unknown" };
  const payload = value.structuredContent;
  if (!isRecord(payload)) return { outcome: "unknown", errorClass: "unknown" };
  if (payload.success === false) {
    if (
      payload.found === false ||
      payload.error === "not_found" ||
      payload.error === "target_not_found" ||
      payload.error === "parent_not_found"
    ) {
      return { outcome: "rejected", errorClass: "not_found" };
    }
    if (payload.error === "forbidden" || payload.error === "suspended") {
      return { outcome: "rejected", errorClass: "forbidden" };
    }
    if (
      typeof payload.error === "string" &&
      payload.error.startsWith("invalid_")
    ) {
      return { outcome: "rejected", errorClass: "invalid_input" };
    }
    return { outcome: "rejected", errorClass: "unknown" };
  }
  if (value.isError === true || payload.success !== true)
    return { outcome: "unknown", errorClass: "unknown" };
  // An import with unmatched codes is not a completely successful batch.
  if (
    Array.isArray(payload.unmatchedCodes) &&
    payload.unmatchedCodes.length > 0
  )
    return { outcome: "unknown", errorClass: "unknown" };
  return { outcome: "success", errorClass: "none" };
}

export function observeMcpFeature<T>(
  name: string,
  args: unknown,
  extra: unknown,
  run: () => T | Promise<T>,
  outputValidationFailed?: () => boolean,
) {
  const mapped = TOOL_OPERATIONS[name];
  if (!mapped) return run();
  const operation =
    mapped.operation === "search" &&
    name !== "catalog_bus_route_search" &&
    !(isRecord(args) && typeof args.search === "string" && args.search.trim())
      ? "list"
      : mapped.operation;
  const authInfo =
    isRecord(extra) && isRecord(extra.http) && isRecord(extra.http.authInfo)
      ? extra.http.authInfo
      : undefined;
  return observeFeatureOperation(
    {
      ...mapped,
      operation,
      protocol: "mcp",
      surface: "mcp",
      userId:
        authInfo &&
        isRecord(authInfo.extra) &&
        typeof authInfo.extra.userId === "string"
          ? authInfo.extra.userId
          : null,
      authMode: authInfo ? "oauth" : "anonymous",
    },
    run,
    classifyMcpFeatureResult,
    (error) =>
      outputValidationFailed?.()
        ? { outcome: "error", errorClass: "internal" }
        : classifyFeatureError(error),
  );
}
