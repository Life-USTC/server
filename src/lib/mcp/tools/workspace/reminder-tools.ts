import { z } from "zod";
import {
  listNoticeKeywords,
  setNoticeKeyword,
} from "@/features/workspace/server/notice-keywords";
import {
  deleteWorkspaceReminder,
  listNotificationPreferences,
  listWorkspaceReminders,
  ReminderError,
  saveWorkspaceReminder,
  setNotificationPreference,
} from "@/features/workspace/server/reminder-settings";
import {
  getWeatherReminders,
  setWeatherReminders,
} from "@/features/workspace/server/weather-reminders";
import {
  createReminderInput,
  deleteReminderInput,
  notificationPreferenceInput,
  ruleId,
  updateReminderInput,
  weatherReminderSchema,
} from "@/lib/api/schemas/workspace-reminders";
import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import { mcpModeInputSchema } from "../_shared/helpers";
import { ownedJsonTools } from "../_shared/owned-tools";

export function registerReminderTools(server: McpToolRegistrar) {
  const tool = ownedJsonTools(server, (error) =>
    error instanceof ReminderError
      ? { success: false, error: error.message }
      : undefined,
  );
  const view = { mode: mcpModeInputSchema };

  tool(
    "workspace_notice_keyword_list",
    "List your private campus notice keywords. Matching notices appear only in your inbox.",
    view,
    listNoticeKeywords,
  );
  tool(
    "workspace_notice_keyword_set",
    "Follow or remove a campus topic or literal phrase of 2–40 characters. Up to 20 terms. Matches new notices only.",
    {
      keyword: z.string().trim().min(2).max(40),
      subscribed: z.boolean(),
      ...view,
    },
    setNoticeKeyword,
  );
  tool(
    "workspace_weather_reminders_get",
    "Read your daily forecast and rain settings including optional QQ delivery.",
    view,
    getWeatherReminders,
  );
  tool(
    "workspace_weather_reminders_set",
    "Set daily weather (Shanghai time) and rain reminders using the current version. QQ delivery requires an enabled inbox rule.",
    { ...weatherReminderSchema.shape, ...view },
    setWeatherReminders,
  );
  tool(
    "workspace_notification_preferences_get",
    "Read your inbox, QQ and future iOS categories with their current versions.",
    view,
    listNotificationPreferences,
  );
  tool(
    "workspace_notification_preference_set",
    "Replace categories for one channel using the current version. An empty list mutes that channel. iOS stores preferences only.",
    { ...notificationPreferenceInput.shape, ...view },
    (userId, input) => setNotificationPreference(userId, input),
  );
  tool(
    "workspace_reminder_list",
    "List your private recurring reminders, including paused rules and next occurrences.",
    {
      page: z.number().int().min(1).max(100000).optional(),
      pageSize: z.number().int().min(1).max(100).optional(),
      ...view,
    },
    (userId, input) => listWorkspaceReminders(userId, input),
  );
  tool(
    "workspace_reminder_create",
    "Create a private daily, weekly or cron reminder. Use an IANA zone and an inclusive end date or null. For cron, set cronExpression (minute hour day month weekday, e.g. 30 8 * * 1-5), omit timeOfDay and use null weekday. Otherwise provide HH:MM and a weekday only for weekly (0=Sunday). Reuse the request UUID on retries.",
    { ...createReminderInput.shape, ...view },
    (userId, input) => saveWorkspaceReminder(userId, input),
  );
  tool(
    "workspace_reminder_update",
    "Replace the current version, including pause state and time zone. For cron, preserve cronExpression and omit timeOfDay. For daily or weekly, use timeOfDay and omit cronExpression.",
    { id: ruleId, ...updateReminderInput.shape, ...view },
    (userId, input) => saveWorkspaceReminder(userId, input),
  );
  tool(
    "workspace_reminder_delete",
    "Delete a recurring reminder and its inbox history at the current version.",
    { ...deleteReminderInput.shape, ...view },
    (userId, { id, version }) => deleteWorkspaceReminder(userId, id, version),
  );
}
