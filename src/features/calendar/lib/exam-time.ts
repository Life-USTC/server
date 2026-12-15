import { resolveCampusDate } from "@/lib/time/campus-date";
import { toDateTimeFromHHmm } from "@/lib/time/date-time-from-hhmm";
import { addShanghaiTime, endOfShanghaiDay } from "@/lib/time/shanghai-format";
import { formatTime } from "@/shared/lib/clock-time-format";

type ExamClock = {
  startTime?: number | null;
  endTime?: number | null;
};

function crossesMidnight({ startTime, endTime }: ExamClock) {
  return startTime != null && endTime != null && endTime < startTime;
}

export function examTimeLabel(
  exam: ExamClock & { continuesFromPreviousDay?: boolean },
  fallback = "",
) {
  if (exam.startTime == null && exam.endTime == null) return fallback;
  const start = formatTime(exam.startTime, "…");
  const end = formatTime(exam.endTime, "…");
  if (!crossesMidnight(exam)) return `${start}–${end}`;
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
  const endDay = crossesMidnight(exam) ? addShanghaiTime(day, 1, "day") : day;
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
