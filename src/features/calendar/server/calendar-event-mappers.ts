import { examTiming } from "@/features/calendar/lib/exam-time";
import { toDateTimeFromHHmm } from "@/lib/time/date-time-from-hhmm";
import { toShanghaiIsoString } from "@/lib/time/serialize-date-output";
import {
  addShanghaiTime,
  startOfShanghaiDay,
} from "@/lib/time/shanghai-format";

type CalendarDateValue = Date | null;
type CalendarTimeValue = number | string | null;

type ScheduleCalendarSource = {
  date: CalendarDateValue;
  endTime: CalendarTimeValue;
  startTime: CalendarTimeValue;
};

type HomeworkCalendarSource = {
  submissionDueAt: CalendarDateValue;
};

type ExamCalendarSource = {
  endTime: CalendarTimeValue;
  examDate: CalendarDateValue;
  startTime: CalendarTimeValue;
};

type TodoCalendarSource = {
  dueAt: CalendarDateValue;
};

export function mapScheduleCalendarEvent<
  Schedule extends ScheduleCalendarSource,
>(schedule: Schedule) {
  const at = toDateTimeFromHHmm(schedule.date, timeNumber(schedule.startTime));
  const endsAt = toDateTimeFromHHmm(
    schedule.date,
    timeNumber(schedule.endTime),
  );
  return {
    type: "schedule" as const,
    at: at ? toShanghaiIsoString(at) : null,
    filterStart: at,
    filterEnd: endsAt,
    sortKey: at?.getTime() ?? Number.MAX_SAFE_INTEGER,
    payload: schedule,
  };
}

export function mapHomeworkCalendarEvent<
  Homework extends HomeworkCalendarSource,
>(homework: Homework) {
  return {
    type: "homework_due" as const,
    at: homework.submissionDueAt
      ? toShanghaiIsoString(homework.submissionDueAt)
      : null,
    filterStart: homework.submissionDueAt,
    filterEnd: null,
    sortKey: homework.submissionDueAt?.getTime() ?? Number.MAX_SAFE_INTEGER,
    payload: homework,
  };
}

export function mapExamCalendarEvent<Exam extends ExamCalendarSource>(
  exam: Exam,
) {
  const timing = examTiming(exam.examDate, {
    startTime: timeNumber(exam.startTime),
    endTime: timeNumber(exam.endTime),
  });
  const at = timing?.start ?? null;
  const dayStart =
    !at && exam.examDate ? startOfShanghaiDay(exam.examDate) : null;
  // An end-only midnight is a point at the date anchor. Treating it as
  // an interval would drop it from a range starting on that very day.
  let filterEnd = timing?.intervalEnd ?? null;
  if (dayStart) {
    const end = timing?.end ?? addShanghaiTime(dayStart, 1, "day");
    if (end > dayStart) filterEnd = end;
  }
  const filterStart = at ?? dayStart;
  return {
    type: "exam" as const,
    at: at ? toShanghaiIsoString(at) : null,
    endsAt: timing?.end ? toShanghaiIsoString(timing.end) : null,
    filterStart,
    filterEnd,
    sortKey: filterStart?.getTime() ?? Number.MAX_SAFE_INTEGER,
    payload: exam,
  };
}

function timeNumber(value: CalendarTimeValue) {
  if (typeof value !== "string") return value;
  if (!/^\d{1,2}:?\d{2}$/.test(value)) return null;
  return Number(value.replace(":", ""));
}

export function mapTodoCalendarEvent<Todo extends TodoCalendarSource>(
  todo: Todo,
) {
  return {
    type: "todo_due" as const,
    at: todo.dueAt ? toShanghaiIsoString(todo.dueAt) : null,
    filterStart: todo.dueAt,
    filterEnd: null,
    sortKey: todo.dueAt?.getTime() ?? Number.MAX_SAFE_INTEGER,
    payload: todo,
  };
}
