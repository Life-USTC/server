import { setNoticeKeyword } from "@/features/workspace/server/notice-keywords";
import {
  deleteWorkspaceReminder,
  ReminderError,
  saveWorkspaceReminder,
  setNotificationPreference,
} from "@/features/workspace/server/reminder-settings";
import { setWeatherReminders } from "@/features/workspace/server/weather-reminders";
import {
  createReminderInput,
  deleteReminderInput,
  notificationPreferenceInput,
  ruleId,
  updateReminderInput,
  weatherReminderSchema,
} from "@/lib/api/schemas/workspace-reminders";
import type { GraphqlContext } from "../context";
import { badMutationInput, mutationNotFound } from "../mutation-errors";
import { requireGraphqlMutation } from "../mutation-guard";

async function write<T>(operation: () => Promise<T>) {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof ReminderError) {
      if (error.status === 404) mutationNotFound(error.message);
      badMutationInput(error.message);
    }
    throw error;
  }
}

export const reminderMutationResolvers = {
  async workspaceNoticeKeywordSet(
    _parent: unknown,
    args: { keyword: string; subscribed: boolean },
    context: GraphqlContext,
  ) {
    const { userId } = await requireGraphqlMutation(
      context,
      "workspace.notice-keyword",
    );
    return write(() => setNoticeKeyword(userId, args));
  },
  async workspaceWeatherRemindersSet(
    _parent: unknown,
    args: { input: unknown },
    context: GraphqlContext,
  ) {
    const { userId } = await requireGraphqlMutation(
      context,
      "workspace.notification-preference",
    );
    const parsed = weatherReminderSchema.safeParse(args.input);
    if (!parsed.success) badMutationInput("Invalid weather reminders");
    return write(() => setWeatherReminders(userId, parsed.data));
  },
  async workspaceNotificationPreferenceSet(
    _parent: unknown,
    args: { input: unknown },
    context: GraphqlContext,
  ) {
    const { userId } = await requireGraphqlMutation(
      context,
      "workspace.notification-preference",
    );
    const parsed = notificationPreferenceInput.safeParse(args.input);
    if (!parsed.success) badMutationInput("Invalid channel preferences");
    return write(() => setNotificationPreference(userId, parsed.data));
  },
  async workspaceReminderCreate(
    _parent: unknown,
    args: { input: Record<string, unknown> },
    context: GraphqlContext,
  ) {
    const { userId } = await requireGraphqlMutation(
      context,
      "workspace.reminder",
    );
    const parsed = createReminderInput.safeParse({
      weekday: null,
      endDate: null,
      ...args.input,
    });
    if (!parsed.success) badMutationInput("Invalid reminder");
    return write(() => saveWorkspaceReminder(userId, parsed.data));
  },
  async workspaceReminderUpdate(
    _parent: unknown,
    args: { id: number; input: Record<string, unknown> },
    context: GraphqlContext,
  ) {
    const { userId } = await requireGraphqlMutation(
      context,
      "workspace.reminder",
    );
    const parsed = updateReminderInput
      .extend({ id: ruleId })
      .safeParse({ id: args.id, weekday: null, endDate: null, ...args.input });
    if (!parsed.success) badMutationInput("Invalid reminder");
    return write(() => saveWorkspaceReminder(userId, parsed.data));
  },
  async workspaceReminderDelete(
    _parent: unknown,
    args: { id: number; version: number },
    context: GraphqlContext,
  ) {
    const { userId } = await requireGraphqlMutation(
      context,
      "workspace.reminder",
    );
    const parsed = deleteReminderInput.safeParse(args);
    if (!parsed.success) badMutationInput("Invalid reminder or version");
    return write(() => deleteWorkspaceReminder(userId, args.id, args.version));
  },
};
