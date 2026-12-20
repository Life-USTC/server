import { z } from "zod";
import {
  savedItemPageSchema,
  savedItemStateSchema,
} from "@/features/saved-items/server/schema";
import {
  accountClientActivityResponseSchema,
  meResponseSchema,
} from "@/lib/api/schemas/misc-response-schema-core";
import {
  noticeKeywordList,
  noticeKeywordState,
} from "@/lib/api/schemas/notice-keywords";
import {
  workspaceNotificationListSchema,
  workspaceNotificationReadSchema,
} from "@/lib/api/schemas/workspace-notifications";
import {
  notificationPreferenceSchema,
  notificationPreferencesSchema,
  reminderDeletedSchema,
  reminderPageSchema,
  reminderSchema,
  weatherReminderSchema,
} from "@/lib/api/schemas/workspace-reminders";
import {
  youngEventSubscriptionListSchema,
  youngEventSubscriptionStateSchema,
  youngNotificationListSchema,
  youngNotificationReadSchema,
  youngOrganizerSubscriptionListSchema,
  youngOrganizerSubscriptionStateSchema,
} from "@/lib/api/schemas/young-workspace-schemas";
import { busModeOutputSchemas, busToolOutputSchemas } from "./bus";
import {
  catalogAcademicModeOutputSchemas,
  catalogNonAcademicModeOutputSchemas,
  catalogToolOutputSchemas,
} from "./catalog";
import {
  communityModeOutputSchemas,
  communityToolOutputSchemas,
  MARKDOWN_MODE_OUTPUT_SCHEMAS,
} from "./community";
import {
  type McpToolOutputSchema,
  objectOutputSchema,
  objectOutputSchemaFromApi,
} from "./shared";
import {
  workspaceAcademicModeOutputSchemas,
  workspaceNonAcademicModeOutputSchemas,
  workspaceToolOutputSchemas,
} from "./workspace";

export type { McpToolOutputSchema } from "./shared";

const academicModeOutputSchemas = {
  ...catalogAcademicModeOutputSchemas,
  ...workspaceAcademicModeOutputSchemas,
} satisfies Record<string, Record<"default" | "full", McpToolOutputSchema>>;

type AcademicModeToolName = keyof typeof academicModeOutputSchemas;

const nonAcademicModeOutputSchemas = {
  ...communityModeOutputSchemas,
  ...workspaceNonAcademicModeOutputSchemas,
  ...catalogNonAcademicModeOutputSchemas,
  ...busModeOutputSchemas,
} satisfies Record<string, Record<"default" | "full", McpToolOutputSchema>>;

type NonAcademicModeToolName = keyof typeof nonAcademicModeOutputSchemas;

// Every registered application tool has an explicit output schema.
const TOOL_OUTPUT_SCHEMAS: Record<string, McpToolOutputSchema> = {
  workspace_young_event_subscription_list: objectOutputSchemaFromApi(
    youngEventSubscriptionListSchema,
  ),
  workspace_young_event_subscription_get: objectOutputSchemaFromApi(
    youngEventSubscriptionStateSchema,
  ),
  workspace_young_event_subscription_set: objectOutputSchemaFromApi(
    youngEventSubscriptionStateSchema,
  ),
  workspace_young_organizer_subscription_list: objectOutputSchemaFromApi(
    youngOrganizerSubscriptionListSchema,
  ),
  workspace_young_organizer_subscription_set: objectOutputSchemaFromApi(
    youngOrganizerSubscriptionStateSchema,
  ),
  workspace_weather_reminders_get: objectOutputSchemaFromApi(
    weatherReminderSchema,
  ),
  workspace_weather_reminders_set: objectOutputSchemaFromApi(
    weatherReminderSchema,
  ),
  workspace_notification_preferences_get: objectOutputSchemaFromApi(
    notificationPreferencesSchema,
  ),
  workspace_notification_preference_set: objectOutputSchemaFromApi(
    notificationPreferenceSchema,
  ),
  workspace_reminder_list: objectOutputSchemaFromApi(reminderPageSchema),
  workspace_saved_item_list: objectOutputSchemaFromApi(savedItemPageSchema),
  workspace_saved_item_get: objectOutputSchemaFromApi(savedItemStateSchema),
  workspace_saved_item_set: objectOutputSchemaFromApi(savedItemStateSchema),
  workspace_notice_keyword_list: objectOutputSchemaFromApi(noticeKeywordList),
  workspace_notice_keyword_set: objectOutputSchemaFromApi(noticeKeywordState),
  workspace_reminder_create: objectOutputSchemaFromApi(reminderSchema),
  workspace_reminder_update: objectOutputSchemaFromApi(reminderSchema),
  workspace_reminder_delete: objectOutputSchemaFromApi(reminderDeletedSchema),
  workspace_notification_list: objectOutputSchemaFromApi(
    workspaceNotificationListSchema,
  ),
  workspace_notification_read: objectOutputSchemaFromApi(
    workspaceNotificationReadSchema,
  ),
  workspace_young_notification_list: objectOutputSchemaFromApi(
    youngNotificationListSchema,
  ),
  workspace_young_notification_read: objectOutputSchemaFromApi(
    youngNotificationReadSchema,
  ),
  workspace_young_organizer_subscription_get: objectOutputSchemaFromApi(
    youngOrganizerSubscriptionStateSchema,
  ),
  graphql_operation_run: objectOutputSchema({
    operationId: z.string(),
    operationName: z.string(),
    operationType: z.enum(["mutation", "query"]),
    data: z.record(z.string(), z.json()).nullable(),
    errors: z.array(
      z
        .object({
          message: z.string(),
          locations: z
            .array(
              z.object({
                line: z.number().int().positive(),
                column: z.number().int().positive(),
              }),
            )
            .optional(),
          path: z.array(z.union([z.string(), z.number().int()])).optional(),
          extensions: z.record(z.string(), z.json()).optional(),
        })
        .strict(),
    ),
    requiredScopes: z.array(z.string()),
  }),
  account_profile_get: objectOutputSchemaFromApi(meResponseSchema),
  account_client_activity_list: objectOutputSchemaFromApi(
    accountClientActivityResponseSchema,
  ),
  ...communityToolOutputSchemas,
  ...workspaceToolOutputSchemas,
  ...catalogToolOutputSchemas,
  ...busToolOutputSchemas,
};

export function getMcpToolOutputSchema(name: string): McpToolOutputSchema {
  const schema = TOOL_OUTPUT_SCHEMAS[name];
  if (!schema) throw new Error(`Missing output schema for MCP tool: ${name}`);
  return schema;
}

export function getMcpToolOutputSchemaForMode(
  name: string,
  mode: "default" | "full",
): McpToolOutputSchema {
  if (Object.hasOwn(academicModeOutputSchemas, name)) {
    return academicModeOutputSchemas[name as AcademicModeToolName][mode];
  }
  if (Object.hasOwn(nonAcademicModeOutputSchemas, name)) {
    return nonAcademicModeOutputSchemas[name as NonAcademicModeToolName][mode];
  }
  return getMcpToolOutputSchema(name);
}

export function getMarkdownMcpToolOutputSchemaForMode(
  name: keyof typeof MARKDOWN_MODE_OUTPUT_SCHEMAS,
  mode: "default" | "full",
): McpToolOutputSchema {
  return MARKDOWN_MODE_OUTPUT_SCHEMAS[name][mode];
}

export function hasMcpToolOutputSchema(name: string): boolean {
  return Object.hasOwn(TOOL_OUTPUT_SCHEMAS, name);
}

export function getMcpToolOutputSchemaNames(): string[] {
  return Object.keys(TOOL_OUTPUT_SCHEMAS);
}
