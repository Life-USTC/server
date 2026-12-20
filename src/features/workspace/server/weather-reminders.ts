import { lockYoungSubscriptionUser } from "@/features/young/server/young-subscription-service";
import { Prisma } from "@/generated/prisma/client";
import {
  type WeatherSettings,
  weatherReminderSchema,
} from "@/lib/api/schemas/workspace-reminders";
import { withUserDbContext } from "@/lib/db/prisma";
import {
  nextShanghaiMidnightMs,
  startOfShanghaiDayMs,
} from "@/lib/time/shanghai-format";
import { ReminderError } from "./reminder-settings";

const defaults: WeatherSettings = {
  version: 0,
  dailyEnabled: false,
  dailyTime: "07:00",
  dailyCampus: "both",
  dailyQQ: false,
  rainEnabled: false,
  rainCampus: "ustc-main",
  rainQQ: false,
};

const fields = {
  version: true,
  dailyEnabled: true,
  dailyTime: true,
  dailyCampus: true,
  dailyQQ: true,
  rainEnabled: true,
  rainCampus: true,
  rainQQ: true,
};

export function getWeatherReminders(userId: string) {
  return withUserDbContext(userId, async (tx) => {
    const row = await tx.weatherReminder.findUnique({
      where: { userId },
      select: fields,
    });
    return row ? weatherReminderSchema.parse(row) : defaults;
  });
}

// A new subscription or an edit never replays a clock that already passed.
export function nextForecast(time: string, now: Date) {
  const [hour, minute] = time.split(":").map(Number);
  const offset = (hour * 60 + minute) * 60_000;
  const today = startOfShanghaiDayMs(now) + offset;
  return new Date(
    today > now.getTime() ? today : nextShanghaiMidnightMs(now) + offset,
  );
}

export function setWeatherReminders(userId: string, input: WeatherSettings) {
  if (
    (input.dailyQQ && !input.dailyEnabled) ||
    (input.rainQQ && !input.rainEnabled)
  )
    throw new ReminderError(400, "QQ requires an active weather reminder");
  return withUserDbContext(userId, async (tx) => {
    await lockYoungSubscriptionUser(tx, userId);
    const where = { userId };
    const current = await tx.weatherReminder.findUnique({
      where,
      select: fields,
    });
    if ((current?.version ?? 0) !== input.version)
      throw new ReminderError(409, "Weather reminders have changed");
    const now = new Date();
    const dailyChanged =
      current?.dailyEnabled !== input.dailyEnabled ||
      current.dailyTime !== input.dailyTime ||
      current.dailyCampus !== input.dailyCampus;
    const rainChanged =
      current?.rainEnabled !== input.rainEnabled ||
      current.rainCampus !== input.rainCampus;
    // Changing a channel never creates an occurrence, resets the rain baseline
    // or reactivates an earlier delivery. Unrelated schedules stay intact.
    const values = {
      ...input,
      version: input.version + 1,
      ...(dailyChanged && {
        dailyNextAt: input.dailyEnabled
          ? nextForecast(input.dailyTime, now)
          : null,
      }),
      ...((dailyChanged || current?.dailyQQ !== input.dailyQQ) && {
        dailyNoticeId: null,
        dailyForecast: Prisma.DbNull,
      }),
      ...(rainChanged && {
        rainNextAt: input.rainEnabled ? now : null,
        observedAt: null,
        raining: null,
      }),
      ...((rainChanged || current?.rainQQ !== input.rainQQ) && {
        rainNoticeId: null,
      }),
    };
    const saved = current
      ? await tx.weatherReminder.update({ where, data: values, select: fields })
      : await tx.weatherReminder.create({
          data: { userId, ...values },
          select: fields,
        });
    return weatherReminderSchema.parse(saved);
  });
}
