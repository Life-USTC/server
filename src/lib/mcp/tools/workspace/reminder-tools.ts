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
import {
  getUserId,
  jsonToolResult,
  mcpModeInputSchema,
  resolveMcpMode,
} from "@/lib/mcp/tools/_shared/helpers";

async function result(
  action: () => Promise<unknown>,
  mode: Parameters<typeof resolveMcpMode>[0],
) {
  try {
    return jsonToolResult(await action(), { mode: resolveMcpMode(mode) });
  } catch (error) {
    if (error instanceof ReminderError)
      return jsonToolResult({ success: false, error: error.message });
    throw error;
  }
}

export function registerReminderTools(server: McpToolRegistrar) {
  server.registerTool(
    "workspace_notice_keyword_list",
    {
      description:
        "List your private campus notice keywords. Matching notices appear only in your inbox.",
      inputSchema: { mode: mcpModeInputSchema },
    },
    ({ mode }, extra) =>
      result(() => listNoticeKeywords(getUserId(extra.http?.authInfo)), mode),
  );
  server.registerTool(
    "workspace_notice_keyword_set",
    {
      description:
        "Follow or remove a campus topic or literal phrase of 2–40 characters. Up to 20 terms. Matches new notices only.",
      inputSchema: {
        keyword: z.string().trim().min(2).max(40),
        subscribed: z.boolean(),
        mode: mcpModeInputSchema,
      },
    },
    ({ mode, ...body }, extra) =>
      result(
        () => setNoticeKeyword(getUserId(extra.http?.authInfo), body),
        mode,
      ),
  );
  server.registerTool(
    "workspace_weather_reminders_get",
    {
      description:
        "Read your daily forecast and rain settings including optional QQ delivery.",
      inputSchema: { mode: mcpModeInputSchema },
    },
    ({ mode }, extra) =>
      result(() => getWeatherReminders(getUserId(extra.http?.authInfo)), mode),
  );
  server.registerTool(
    "workspace_weather_reminders_set",
    {
      description:
        "Set daily weather (Shanghai time) and rain reminders using the current version. QQ delivery requires an enabled inbox rule.",
      inputSchema: {
        ...weatherReminderSchema.shape,
        mode: mcpModeInputSchema,
      },
    },
    ({ mode, ...body }, extra) =>
      result(
        () => setWeatherReminders(getUserId(extra.http?.authInfo), body),
        mode,
      ),
  );
  server.registerTool(
    "workspace_notification_preferences_get",
    {
      description:
        "Read your inbox, QQ and future iOS categories with their current versions.",
      inputSchema: { mode: mcpModeInputSchema },
    },
    ({ mode }, extra) =>
      result(
        () => listNotificationPreferences(getUserId(extra.http?.authInfo)),
        mode,
      ),
  );
  server.registerTool(
    "workspace_notification_preference_set",
    {
      description:
        "Replace categories for one channel using the current version. An empty list mutes that channel. iOS stores preferences only.",
      inputSchema: {
        ...notificationPreferenceInput.shape,
        mode: mcpModeInputSchema,
      },
    },
    ({ mode, ...body }, extra) =>
      result(
        () => setNotificationPreference(getUserId(extra.http?.authInfo), body),
        mode,
      ),
  );
  server.registerTool(
    "workspace_reminder_list",
    {
      description:
        "List your private recurring reminders, including paused rules and next occurrences.",
      inputSchema: {
        page: z.number().int().min(1).max(100000).optional(),
        pageSize: z.number().int().min(1).max(100).optional(),
        mode: mcpModeInputSchema,
      },
    },
    ({ mode, ...query }, extra) =>
      result(
        () => listWorkspaceReminders(getUserId(extra.http?.authInfo), query),
        mode,
      ),
  );
  server.registerTool(
    "workspace_reminder_create",
    {
      description:
        "Create a private daily, weekly or cron reminder. Use an IANA zone and an inclusive end date or null. For cron, set cronExpression (minute hour day month weekday, e.g. 30 8 * * 1-5), omit timeOfDay and use null weekday. Otherwise provide HH:MM and a weekday only for weekly (0=Sunday). Reuse the request UUID on retries.",
      inputSchema: { ...createReminderInput.shape, mode: mcpModeInputSchema },
    },
    ({ mode, ...body }, extra) =>
      result(
        () => saveWorkspaceReminder(getUserId(extra.http?.authInfo), body),
        mode,
      ),
  );
  server.registerTool(
    "workspace_reminder_update",
    {
      description:
        "Replace the current version, including pause state and time zone. For cron, preserve cronExpression and omit timeOfDay. For daily or weekly, use timeOfDay and omit cronExpression.",
      inputSchema: {
        id: ruleId,
        ...updateReminderInput.shape,
        mode: mcpModeInputSchema,
      },
    },
    ({ mode, ...body }, extra) =>
      result(
        () => saveWorkspaceReminder(getUserId(extra.http?.authInfo), body),
        mode,
      ),
  );
  server.registerTool(
    "workspace_reminder_delete",
    {
      description:
        "Delete a recurring reminder and its inbox history at the current version.",
      inputSchema: { ...deleteReminderInput.shape, mode: mcpModeInputSchema },
    },
    ({ mode, id, version }, extra) =>
      result(
        () =>
          deleteWorkspaceReminder(getUserId(extra.http?.authInfo), id, version),
        mode,
      ),
  );
}
