import { resolveCampusDate } from "@/lib/time/campus-date";
import {
  isCampusClock,
  toDateTimeFromHHmm,
} from "@/lib/time/date-time-from-hhmm";
import { addShanghaiTime, endOfShanghaiDay } from "@/lib/time/shanghai-format";
import { formatTime } from "@/shared/lib/clock-time-format";

type ExamClock = {
  startTime?: number | null;
  endTime?: number | null;
};

export function examCrossesMidnight({ startTime, endTime }: ExamClock) {
  return (
    isCampusClock(startTime) && isCampusClock(endTime) && endTime < startTime
  );
}

export function examTimeLabel(
  exam: ExamClock & { continuesFromPreviousDay?: boolean },
  fallback = "",
) {
  if (!isCampusClock(exam.startTime) && !isCampusClock(exam.endTime))
    return fallback;
  const start = isCampusClock(exam.startTime)
    ? formatTime(exam.startTime)
    : "…";
  const end = isCampusClock(exam.endTime) ? formatTime(exam.endTime) : "…";
  if (!examCrossesMidnight(exam)) return `${start}–${end}`;
  return exam.continuesFromPreviousDay
    ? `${start} (−1)–${end}`
    : `${start}–${end} (+1)`;
}

/** A missing clock time stays unknown. Only the completion filter uses a fallback. */
export function examTiming(
  date: Date | string | null | undefined,
  exam: ExamClock,
) {
  const day = resolveCampusDate(date);
  if (!day) return null;

  const { startTime, endTime } = exam;
  const endDay = examCrossesMidnight(exam)
    ? addShanghaiTime(day, 1, "day")
    : day;
  const start = startTime == null ? null : toDateTimeFromHHmm(day, startTime);
  const end = endTime == null ? null : toDateTimeFromHHmm(endDay, endTime);
  return {
    start,
    end,
    // Preserve both published clocks even when the exam occupies no time.
    intervalEnd: start && end && end > start ? end : null,
    completedAt: end ?? endOfShanghaiDay(day),
  };
}
