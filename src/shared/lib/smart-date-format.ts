import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import { createShanghaiDateTimeFormatter } from "@/lib/time/shanghai-format";

import { intlLocale, isZhLocale } from "./time-locale";

type DateInput = Date | string | number;

function smartDateLabel(
  input: DateInput,
  reference: DateInput,
  locale: string,
  withTime: boolean,
) {
  const due = shanghaiDayjs(input);
  const ref = shanghaiDayjs(reference);
  const zh = isZhLocale(locale);
  const format = (options: Intl.DateTimeFormatOptions) =>
    createShanghaiDateTimeFormatter(intlLocale(locale), options).format(
      due.toDate(),
    );
  const time = withTime ? due.format("HH:mm") : "";
  const withClock = (label: string) =>
    time ? label + (zh ? " " : ", ") + time : label;

  if (due.isSame(ref, "day")) return withClock(zh ? "今天" : "Today");
  if (due.isSame(ref.add(1, "day"), "day"))
    return withClock(zh ? "明天" : "Tomorrow");
  if (due.isSame(ref.subtract(1, "day"), "day"))
    return withClock(zh ? "昨天" : "Yesterday");
  if (
    withTime &&
    due.isSame(ref.add(2, "day"), "day") &&
    due.year() === ref.year()
  )
    return withClock(zh ? "后天" : "Day after tomorrow");
  const near =
    withTime &&
    Math.abs(due.startOf("day").diff(ref.startOf("day"), "day")) <= 7;

  const showYear = due.year() !== ref.year();
  if (zh) {
    const year = showYear ? `${due.year()}年` : "";
    return withClock(
      `${year}${due.month() + 1}月${due.date()}日${near ? " " + format({ weekday: "short" }) : ""}`,
    );
  }
  return withClock(
    format({
      weekday: near ? "short" : undefined,
      year: showYear ? "numeric" : undefined,
      month: "short",
      day: "numeric",
    }),
  );
}

export function formatSmartDate(
  input: DateInput,
  reference: DateInput,
  locale: string,
) {
  return smartDateLabel(input, reference, locale, false);
}

export function formatSmartDateTime(
  input: DateInput,
  reference: DateInput,
  locale: string,
) {
  return smartDateLabel(input, reference, locale, true);
}
