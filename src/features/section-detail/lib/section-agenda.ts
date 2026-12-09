import { homeworkDeadlineState } from "@/features/homeworks/lib/homework-presentation";
import type { DayTimelineItem } from "@/lib/components/calendar/DayTimeline.svelte";
import {
  addCampusDays,
  campusWeekStartKey,
  requireCampusDateKeyForValue,
  toCampusDateKey,
} from "@/lib/time/campus-date";
import { formatShanghaiTime } from "@/lib/time/shanghai-format";
import { formatTime } from "@/shared/lib/clock-time-format";
import type { SectionCalendarEvent } from "./calendar";
import { calendarEventTime } from "./section-calendar-display";
import type { SectionHomework } from "./section-detail-controller-types";

type AgendaItem = DayTimelineItem & {
  date: string | null;
  sort: number;
} & (
    | { kind: "homework"; homework: SectionHomework }
    | { kind: SectionCalendarEvent["kind"]; event: SectionCalendarEvent }
  );

export function buildSectionAgenda(input: {
  events: SectionCalendarEvent[];
  homeworks: SectionHomework[];
  semesterEnd: Date | string | null | undefined;
  reference: Date;
}) {
  const today = requireCampusDateKeyForValue(input.reference);
  const semesterEnd = toCampusDateKey(input.semesterEnd);
  const historical = Boolean(semesterEnd && semesterEnd < today);
  const weekStart = campusWeekStartKey(today);
  const nextWeek = addCampusDays(weekStart, 7);
  const nowClock = Number(formatShanghaiTime(input.reference).replace(":", ""));
  const items: AgendaItem[] = [];

  for (const event of input.events) {
    if (event.kind === "class") {
      if (
        historical ||
        !event.dateKey ||
        event.dateKey < weekStart ||
        event.dateKey >= nextWeek
      )
        continue;
    } else if (
      !historical &&
      event.dateKey &&
      (event.dateKey < today ||
        (event.dateKey === today &&
          event.endTime != null &&
          event.endTime <= nowClock))
    ) {
      continue;
    }
    items.push({
      key: event.id,
      date: event.dateKey,
      sort: event.sortValue,
      title: event.title,
      meta:
        event.kind === "class"
          ? calendarEventTime(event)
          : [
              formatTime(
                event.sortValue === Number.MAX_SAFE_INTEGER
                  ? null
                  : event.sortValue,
                "",
              ),
              formatTime(event.endTime, ""),
            ]
              .filter(Boolean)
              .join("–"),
      tone: event.kind === "exam" ? "error" : "primary",
      kind: event.kind,
      event,
    });
  }

  for (const homework of input.homeworks) {
    const done = Boolean(homework.completion);
    const due = homework.submissionDueAt;
    if (
      !historical &&
      done &&
      homeworkDeadlineState(due, input.reference) !== "upcoming"
    )
      continue;
    const date = toCampusDateKey(due);
    const time = date && due ? formatShanghaiTime(due) : "";
    items.push({
      key: `homework-${homework.id}`,
      date,
      sort: time ? Number(time.replace(":", "")) : Number.MAX_SAFE_INTEGER,
      title: homework.title,
      meta: time,
      tone: "warning",
      done,
      kind: "homework",
      homework,
    });
  }

  items.sort((a, b) => {
    if (a.date !== b.date) {
      if (a.date === null) return 1;
      if (b.date === null) return -1;
      return a.date.localeCompare(b.date);
    }
    return a.sort - b.sort;
  });
  return { historical, items, weekStart, nextWeek };
}
