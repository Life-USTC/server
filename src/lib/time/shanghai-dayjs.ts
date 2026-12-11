import type { ConfigType } from "dayjs";
import dayjs from "dayjs";
import { APP_TIME_ZONE, parseDateInput } from "@/lib/time/parse-date-input";

export { dayjs };

export function shanghaiDayjs(input?: ConfigType) {
  if (input === undefined) return dayjs().tz(APP_TIME_ZONE);
  if (typeof input === "string") {
    const parsed = parseDateInput(input);
    return (parsed ? dayjs(parsed) : dayjs(input)).tz(APP_TIME_ZONE);
  }
  return dayjs(input).tz(APP_TIME_ZONE);
}
