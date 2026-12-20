import { examTimeLabel } from "@/features/calendar/lib/exam-time";
import type { PersonalCalendarItem } from "@/features/calendar/lib/personal-calendar-client";
import {
  type SubscriptionBadges,
  subscriptionBadge,
} from "@/features/subscriptions/lib/subscription-kind";
import type { AppPageCopy } from "@/lib/shell/page-copy";
import { addCampusDays } from "@/lib/time/campus-date";
import {
  formatShanghaiTime,
  formatShanghaiTimestamp,
} from "@/lib/time/shanghai-format";
import type { WorkspaceTimelineItem } from "./workspace-agenda";
import { todoDetailHref } from "./workspace-nav";

const eventStyles = {
  schedule: { model: "section", tone: "info" },
  exam: { model: "exam", tone: "error" },
  homework_due: { model: "homework", tone: "warning" },
  todo_due: { model: "todo", tone: "success" },
  young_event: { model: "activity", tone: "success" },
} as const satisfies Record<
  PersonalCalendarItem["type"],
  Pick<WorkspaceTimelineItem, "model" | "tone">
>;

type AcademicContext = {
  termDays: ReadonlySet<string>;
  badges: SubscriptionBadges;
  labels: AppPageCopy["CalendarEventCard"];
  courseNamesBySection?: Record<number, string>;
};

function hhmm(clock: string) {
  return Number(clock.replace(":", ""));
}

function timelineItem(
  item: PersonalCalendarItem,
  from: string | null,
  end: Date | null,
  continuesFromPreviousDay: boolean,
  academic?: AcademicContext,
): WorkspaceTimelineItem {
  const exam = item.type === "exam";
  const to = end ? formatShanghaiTime(end) : null;
  const startTime = from ? hhmm(from) : null;
  return {
    ...eventStyles[item.type],
    key: item.id,
    href:
      item.type === "todo_due" && item.target?.kind === "todo"
        ? todoDetailHref(item.target.id)
        : item.url,
    title: exam && academic ? academic.labels.exam : item.title,
    label: item.title,
    typeLabel:
      item.type === "homework_due" ? academic?.labels.homework : undefined,
    courseName:
      exam && academic
        ? item.title
        : item.type === "homework_due" && item.sectionJwId != null
          ? academic?.courseNamesBySection?.[item.sectionJwId]
          : undefined,
    badge:
      item.type === "schedule" && academic
        ? subscriptionBadge(item.subscriptionKind, academic.badges)
        : undefined,
    meta: exam
      ? examTimeLabel({
          startTime,
          endTime: to ? hhmm(to) : null,
          continuesFromPreviousDay,
        })
      : [from, to].filter(Boolean).join("–"),
    detail: item.location ?? "",
    place: item.location ?? "",
    sort: continuesFromPreviousDay ? -1 : (startTime ?? 2400),
  };
}

/** Index the visible campus dates once, even for an activity spanning several months. */
export function personalTimelineByDay(
  items: readonly PersonalCalendarItem[],
  from: string,
  to: string,
  academic?: AcademicContext,
) {
  const days = new Map<string, WorkspaceTimelineItem[]>();
  for (const item of items) {
    if (!item.at) continue;
    const start = new Date(item.at);
    const end = item.endsAt ? new Date(item.endsAt) : null;
    const timestamp = formatShanghaiTimestamp(start);
    const day = timestamp.slice(0, 10);
    // A date anchor places an exam on the calendar without publishing a start.
    const clock =
      item.type === "exam" && item.hasTime === false
        ? null
        : timestamp.slice(11, 16);
    // Only a real interval can spill onto another day. Its end is exclusive.
    const last =
      clock && end && end > start
        ? formatShanghaiTimestamp(new Date(end.getTime() - 1)).slice(0, 10)
        : day;
    const until = last < to ? last : to;
    let row: WorkspaceTimelineItem | undefined;
    for (
      let key = day < from ? from : day;
      key <= until;
      key = addCampusDays(key, 1)
    ) {
      // Within the selected semester the server already supplied academic rows.
      if (item.type === "young_event" || !academic?.termDays.has(key)) {
        const continuing = item.type === "exam" && key !== day;
        if (!row || continuing) {
          row = timelineItem(item, clock, end, continuing, academic);
        }
        const bucket = days.get(key);
        if (bucket) bucket.push(row);
        else days.set(key, [row]);
      }
      if (key === until) break;
    }
  }
  return days;
}
