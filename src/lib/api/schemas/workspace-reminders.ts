import { z } from "zod";
import { cronMaxLength } from "@/features/workspace/lib/reminder-cron";
import {
  createPaginatedSchema,
  dateTimeSchema,
} from "./response-schema-primitives";

export const notificationChannels = ["inbox", "qq", "ios"] as const;
export const notificationCategories = [
  "class",
  "exam",
  "homework",
  "todo",
  "young",
  "changes",
  "recurring",
] as const;
export type NotificationCategory = (typeof notificationCategories)[number];
export type NotificationChannel = (typeof notificationChannels)[number];

export const ruleId = z.number().int().positive().max(2147483647);
const version = ruleId;
const preferenceFields = {
  channel: z.enum(notificationChannels),
  categories: z
    .array(z.enum(notificationCategories))
    .max(notificationCategories.length),
  version: z.number().int().min(0).max(2147483647),
};
export const notificationPreferenceInput = z.strictObject(preferenceFields);
export const notificationPreferenceSchema = z.strictObject({
  ...preferenceFields,
  changesSince: dateTimeSchema.nullable(),
});
export const notificationPreferencesSchema = z.strictObject({
  channels: z.array(notificationPreferenceSchema),
});
export type ChannelPreference = z.infer<typeof notificationPreferenceSchema>;

export const weatherReminderSchema = z.strictObject({
  version: preferenceFields.version,
  dailyEnabled: z.boolean(),
  dailyTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  dailyCampus: z.enum(["ustc-main", "ustc-gaoxin", "both"]),
  dailyQQ: z.boolean(),
  rainEnabled: z.boolean(),
  rainCampus: z.enum(["ustc-main", "ustc-gaoxin"]),
  rainQQ: z.boolean(),
});
export type WeatherSettings = z.infer<typeof weatherReminderSchema>;

export const reminderMediaType = "application/vnd.life-ustc.reminders+json";
const localClock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const reminderFields = {
  text: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .regex(/^[^\0]+$/u),
  frequency: z.enum(["daily", "weekly", "cron"]),
  cronExpression: z.string().min(1).max(cronMaxLength).optional(),
  weekday: z.number().int().min(0).max(6).nullable(),
  timeOfDay: localClock.optional(),
  timezone: z
    .string()
    .min(1)
    .max(100)
    .regex(/^[A-Za-z0-9_+./-]+$/),
  endDate: z.iso.date().nullable(),
  paused: z.boolean(),
};
export const createReminderInput = z.strictObject({
  ...reminderFields,
  requestId: z.uuid(),
});
export const updateReminderInput = z.strictObject({
  ...reminderFields,
  version,
});
export const deleteReminderInput = z.strictObject({ id: ruleId, version });
export const reminderSchema = z.strictObject({
  ...reminderFields,
  timeOfDay: localClock,
  id: ruleId,
  version,
  nextAt: dateTimeSchema.nullable(),
});
export const reminderPageSchema = createPaginatedSchema(reminderSchema);
export const reminderDeletedSchema = z.strictObject({
  id: ruleId,
  success: z.boolean(),
});
export type Reminder = z.infer<typeof reminderSchema>;
export type ReminderDraft = z.infer<typeof createReminderInput>;
export type ReminderEdit = z.infer<typeof updateReminderInput>;
