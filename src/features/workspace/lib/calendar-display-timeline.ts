import { examTimeLabel } from "@/features/calendar/lib/exam-time";
import {
  sectionDetailHomeworkPath,
  sectionDetailPagePath,
} from "@/features/section-detail/lib/section-detail-tab";
import type { getCalendarTimelineCopy } from "@/lib/shell/page-copy";
import { formatShanghaiTime } from "@/lib/time/shanghai-format";
import { formatExamTypeLabel } from "@/shared/lib/exam-utils";
import {
  calendarEventParts,
  calendarTimeRange,
  compactDetail,
  timeSortValue,
} from "./calendar-display-helpers";
import type { calendarEventsForDay } from "./calendar-event-groups";
import type { WorkspaceOverviewExamItem } from "./workspace-controller-types";
import { todoDetailHref, workspaceTabHref } from "./workspace-nav";

function examRoomsLabel(
  rooms: WorkspaceOverviewExamItem["rooms"],
  includeCounts = true,
) {
  if (!Array.isArray(rooms)) return compactDetail(rooms);
  return compactDetail(
    rooms
      .map(({ room, count }) =>
        includeCounts && count > 0 ? `${room}(${count})` : room,
      )
      .join("、"),
  );
}

export function calendarTimelineItemsForDay(
  events: ReturnType<typeof calendarEventsForDay>,
  copy: ReturnType<typeof getCalendarTimelineCopy>,
) {
  const { CalendarEventCard: labels } = copy;
  return [
    ...events.sessions.map((session) => ({
      key: `session-${session.id}`,
      href: session.sectionJwId
        ? sectionDetailPagePath(session.sectionJwId, "calendar")
        : workspaceTabHref("subscriptions"),
      label: copy.common.courses,
      meta: calendarTimeRange(session.startTime, session.endTime),
      detail: calendarEventParts([
        session.sectionCode,
        session.location,
        session.teacherDisplay,
      ]),
      place: session.location || "",
      sort: session.startTime ?? 2400,
      title: session.courseName,
      badge: session.badge,
      tone: "info" as const,
    })),
    ...events.exams.map((exam) => ({
      key: `exam-${exam.id}`,
      href: workspaceTabHref("exams"),
      label: labels.exam,
      meta: examTimeLabel(exam),
      detail: calendarEventParts([exam.examMode, examRoomsLabel(exam.rooms)]),
      place: examRoomsLabel(exam.rooms, false),
      sort: exam.startTime ?? 2400,
      title:
        exam.examType === 1 || exam.examType === 2
          ? [
              exam.courseName,
              formatExamTypeLabel(exam.examType, (key) =>
                key === "examEvent" ? labels.exam : copy.sectionDetail[key],
              ),
            ]
              .filter(Boolean)
              .join(" · ")
          : exam.courseName,
      typeLabel: labels.exam,
      tone: "error" as const,
    })),
    ...events.homeworks.map((homework) => ({
      done:
        homework.completionRequired !== false &&
        Boolean(homework.completed ?? homework.completion),
      key: `homework-${homework.id}`,
      href: homework.section?.jwId
        ? sectionDetailHomeworkPath(homework.section.jwId, {
            homeworkId: homework.id,
          })
        : workspaceTabHref("homeworks"),
      label: labels.homework,
      meta: homework.submissionDueAt
        ? formatShanghaiTime(homework.submissionDueAt)
        : "",
      detail: calendarEventParts([
        homework.completionRequired === false
          ? copy.homeworks.noCompletionRequired
          : null,
        compactDetail(homework.description),
      ]),
      sort: timeSortValue(homework.submissionDueAt),
      title: homework.title,
      typeLabel: labels.homework,
      tone: "warning" as const,
    })),
    ...events.todos.map((todo) => ({
      done: Boolean(todo.completed),
      key: `todo-${todo.id}`,
      href: todoDetailHref(todo.id),
      label: labels.todo,
      meta: todo.dueAt ? formatShanghaiTime(todo.dueAt) : "",
      detail: calendarEventParts([
        copy.todos.priority[todo.priority],
        compactDetail(todo.content),
      ]),
      sort: timeSortValue(todo.dueAt),
      title: todo.title,
      tone: "success" as const,
    })),
  ].sort(compareCalendarTimelineItems);
}

export function compareCalendarTimelineItems(
  left: { sort: number; title: string },
  right: { sort: number; title: string },
) {
  return left.sort - right.sort || left.title.localeCompare(right.title);
}
