import { parseReminderCron } from "@/features/workspace/lib/reminder-cron";
import { lockYoungSubscriptionUser } from "@/features/young/server/young-subscription-service";
import {
  type NotificationPreference,
  Prisma,
  type WorkspaceReminder,
} from "@/generated/prisma/client";
import {
  type ChannelPreference,
  type NotificationChannel,
  notificationCategories,
  notificationChannels,
  type Reminder,
  type ReminderDraft,
  type ReminderEdit,
} from "@/lib/api/schemas/workspace-reminders";
import { withUserDbContext } from "@/lib/db/prisma";
import {
  buildSqlPageResponse,
  type PageRow,
  selectPageSql,
} from "@/lib/db/sql-page";
import { normalizePagination, type PaginationInput } from "@/lib/pagination";

export class ReminderError extends Error {
  constructor(
    readonly status: 400 | 404 | 409,
    message: string,
  ) {
    super(message);
  }
}

export function channelPreference(
  channel: NotificationChannel,
  row?: NotificationPreference | null,
): ChannelPreference {
  const defaults: readonly string[] =
    channel === "inbox"
      ? notificationCategories
      : channel === "qq"
        ? notificationCategories.filter(
            (kind) => kind !== "changes" && kind !== "recurring",
          )
        : [];
  return {
    channel,
    categories: notificationCategories.filter((kind) =>
      row ? row.categories.includes(kind) : defaults.includes(kind),
    ),
    version: row?.version ?? 0,
    changesSince: row?.changesSince?.toISOString() ?? null,
  };
}

export function listNotificationPreferences(userId: string) {
  return withUserDbContext(userId, async (tx) => {
    const rows = await tx.notificationPreference.findMany({
      where: { userId },
    });
    return {
      channels: notificationChannels.map((channel) =>
        channelPreference(
          channel,
          rows.find((row) => row.channel === channel),
        ),
      ),
    };
  });
}

export function setNotificationPreference(
  userId: string,
  input: Omit<ChannelPreference, "changesSince">,
  legacyChangesSince?: string,
) {
  const { channel, version, categories } = input;
  if (
    legacyChangesSince !== undefined &&
    (channel !== "qq" || version !== 0 || !categories.includes("changes"))
  )
    throw new ReminderError(400, "Only initial QQ consent can be imported");
  if (new Set(categories).size !== categories.length)
    throw new ReminderError(400, "Duplicate notification category");
  return withUserDbContext(userId, async (tx) => {
    await lockYoungSubscriptionUser(tx, userId);
    const where = { userId_channel: { userId, channel } };
    const current = await tx.notificationPreference.findUnique({ where });
    if ((current?.version ?? 0) !== version)
      throw new ReminderError(409, "Notification preferences have changed");
    const changesSince =
      channel === "qq" && categories.includes("changes")
        ? (current?.changesSince ??
          (legacyChangesSince
            ? new Date(Math.min(Date.now(), Date.parse(legacyChangesSince)))
            : new Date()))
        : null;
    const values = { categories, changesSince, version: version + 1 };
    const stored = current
      ? await tx.notificationPreference.update({ where, data: values })
      : await tx.notificationPreference.create({
          data: { userId, channel, ...values },
        });
    return channelPreference(channel, stored);
  });
}

export async function refreshPersonalReminders(
  tx: Prisma.TransactionClient,
  now: Date,
) {
  await tx.$executeRaw`SELECT public.refresh_personal_reminders(${now}::timestamp)`;
}

type ReminderRow = Omit<WorkspaceReminder, "requestId" | "userId">;

function rule(row: ReminderRow): Reminder {
  const frequency = row.frequency;
  if (frequency !== "daily" && frequency !== "weekly" && frequency !== "cron")
    throw new Error("Unknown reminder frequency");
  const expression = (row.cron as Prisma.JsonObject | null)?.expression;
  if (frequency === "cron" && typeof expression !== "string")
    throw new Error("Missing reminder expression");
  return {
    id: row.id,
    version: row.version,
    text: row.text,
    frequency,
    ...(typeof expression === "string" && { cronExpression: expression }),
    weekday: row.weekday,
    timeOfDay: row.timeOfDay,
    timezone: row.timezone,
    endDate: row.endDate?.toISOString().slice(0, 10) ?? null,
    paused: row.paused,
    nextAt: row.nextAt?.toISOString() ?? null,
  };
}

export function listWorkspaceReminders(
  userId: string,
  input: PaginationInput = {},
  includeCron = true,
) {
  const pagination = normalizePagination(input);
  return withUserDbContext(userId, async (tx) => {
    await lockYoungSubscriptionUser(tx, userId);
    await refreshPersonalReminders(tx, new Date());
    const rows = await tx.$queryRaw<PageRow<ReminderRow>[]>(
      selectPageSql(
        Prisma.sql`SELECT id, version, text, frequency, weekday, "timeOfDay", timezone, "endDate", paused, "nextAt", cron
          FROM "WorkspaceReminder" WHERE "userId"=${userId} ${includeCron ? Prisma.empty : Prisma.sql`AND cron IS NULL`}`,
        Prisma.sql`p.id`,
        pagination,
      ),
    );
    return buildSqlPageResponse(rows, "id", pagination, rule);
  });
}

async function requireCurrentRule(
  tx: Prisma.TransactionClient,
  userId: string,
  id: number,
  version: number,
  includeCron: boolean,
) {
  const row = await tx.workspaceReminder.findUnique({
    where: { userId_id: { userId, id } },
  });
  if (!row || (!includeCron && row.cron !== null))
    throw new ReminderError(404, "Reminder not found");
  if (row.version !== version)
    throw new ReminderError(409, "Reminder has changed");
  return row;
}

type RuleWrite = ReminderDraft | (ReminderEdit & { id: number });

export function saveWorkspaceReminder(
  userId: string,
  input: RuleWrite,
  includeCron = true,
) {
  const { text, frequency, weekday, timezone, endDate, paused } = input;
  if ((frequency === "weekly") !== (weekday !== null))
    throw new ReminderError(400, "Only weekly reminders require a weekday");
  const cron =
    frequency === "cron" && includeCron
      ? parseReminderCron(input.cronExpression ?? "")
      : null;
  if (frequency === "cron" ? !cron : input.cronExpression !== undefined)
    throw new ReminderError(400, "Invalid five-field cron expression");
  // Keep a clock for switching back to daily or weekly. The cron trigger
  // uses every selected time in the compiled plan.
  const timeOfDay = cron
    ? [cron.hours[0], cron.minutes[0]]
        .map((n) => String(n).padStart(2, "0"))
        .join(":")
    : input.timeOfDay;
  if (!timeOfDay || (cron && input.timeOfDay && input.timeOfDay !== timeOfDay))
    throw new ReminderError(400, "Invalid reminder time");
  if (endDate?.startsWith("0000-"))
    throw new ReminderError(400, "Invalid end date");
  return withUserDbContext(userId, async (tx) => {
    await lockYoungSubscriptionUser(tx, userId);
    if ("id" in input) {
      await requireCurrentRule(
        tx,
        userId,
        input.id,
        input.version,
        includeCron,
      );
    } else {
      const existing = await tx.workspaceReminder.findUnique({
        where: { userId_requestId: { userId, requestId: input.requestId } },
      });
      if (existing) {
        const result = rule(existing);
        if (
          result.text !== text ||
          result.frequency !== frequency ||
          result.cronExpression !== cron?.expression ||
          result.weekday !== weekday ||
          result.timeOfDay !== timeOfDay ||
          result.timezone !== timezone ||
          result.endDate !== endDate ||
          result.paused !== paused
        )
          throw new ReminderError(409, "This request ID was already used");
        return result;
      }
    }
    const zones = await tx.$queryRaw<
      { name: string }[]
    >`SELECT name FROM pg_catalog.pg_timezone_names
       WHERE name=public.workspace_reminder_zone(${timezone})`;
    if (!zones.length || timezone === "Local")
      throw new ReminderError(400, "Invalid IANA time zone");
    const values = {
      text,
      frequency,
      weekday,
      timeOfDay,
      cron: cron ?? Prisma.DbNull,
      timezone,
      endDate: endDate ? new Date(endDate) : null,
      paused,
    };
    const stored =
      "id" in input
        ? await tx.workspaceReminder.update({
            where: { userId_id: { userId, id: input.id } },
            data: { ...values, version: { increment: 1 } },
          })
        : await tx.workspaceReminder.create({
            data: { ...values, userId, requestId: input.requestId },
          });
    if (!paused && !stored.nextAt)
      throw new ReminderError(400, "No future occurrence within the end date");
    return rule(stored);
  });
}

export function deleteWorkspaceReminder(
  userId: string,
  id: number,
  version: number,
  includeCron = true,
) {
  return withUserDbContext(userId, async (tx) => {
    await lockYoungSubscriptionUser(tx, userId);
    await requireCurrentRule(tx, userId, id, version, includeCron);
    await tx.workspaceReminder.delete({ where: { userId_id: { userId, id } } });
    return { id, success: true };
  });
}
