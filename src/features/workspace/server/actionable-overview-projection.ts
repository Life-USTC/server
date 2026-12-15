import type { PersonalCalendarItem } from "@/features/calendar/server/personal-calendar-item";
import {
  addShanghaiTime,
  formatShanghaiDate,
  formatShanghaiTime,
  startOfShanghaiDayMs,
} from "@/lib/time/shanghai-format";
import { compareCalendarTimelineItems } from "../lib/calendar-display-timeline";
import { buildOverviewStack } from "../lib/overview-stack";
import {
  buildWorkspaceAgendaDays,
  currentWorkspaceTimedEventKey,
  type WorkspaceDatedItem,
  type WorkspaceTimelineItem,
  workspaceFocusItem,
  workspaceReferenceTime,
} from "../lib/workspace-agenda";

function datedItem(item: PersonalCalendarItem) {
  const at = item.at ? new Date(item.at) : null;
  return {
    item,
    dateKey: at ? formatShanghaiDate(at) : null,
    at,
  };
}

type DatedItem = ReturnType<typeof datedItem>;

function timelineKey(item: PersonalCalendarItem) {
  return item.type === "schedule" ? `session-${item.id}` : item.id;
}

function timelineItem({ item, at }: DatedItem): WorkspaceTimelineItem {
  const time = at && item.hasTime ? formatShanghaiTime(at) : "";
  return {
    key: timelineKey(item),
    href: item.url,
    title: item.title,
    label: item.title,
    meta: time,
    detail: item.location ?? "",
    // The agenda sorts by numeric HHmm, with untimed entries after 23:59.
    sort: time ? Number(time.replace(":", "")) : 2400,
  };
}

function groupDeadlines(pending: DatedItem[], atTime: Date) {
  const dueTime = ({ at }: DatedItem) =>
    at?.getTime() ?? Number.MAX_SAFE_INTEGER;
  const sorted = [...pending].sort(
    (a, b) => dueTime(a) - dueTime(b) || a.item.id.localeCompare(b.item.id),
  );
  const todayStart = startOfShanghaiDayMs(atTime);
  const soonEnd = addShanghaiTime(todayStart, 4, "day").getTime();
  const today: PersonalCalendarItem[] = [];
  const nextThreeDays: PersonalCalendarItem[] = [];
  const overdue: WorkspaceDatedItem[] = [];
  for (const row of sorted) {
    const { at, item, dateKey } = row;
    if (!at || !dateKey) continue;
    const due = startOfShanghaiDayMs(at);
    if (due < todayStart) overdue.push({ ...timelineItem(row), dateKey });
    else if (due === todayStart) today.push(item);
    else if (due < soonEnd) nextThreeDays.push(item);
  }
  return {
    overdue,
    deadlines: {
      today,
      nextThreeDays,
      allPending: sorted.map(({ item }) => item),
    },
  };
}

export function buildActionableOverviewProjection(input: {
  atTime: Date;
  events: PersonalCalendarItem[];
  pendingDeadlines: PersonalCalendarItem[];
}) {
  const todayKey = formatShanghaiDate(input.atTime);
  const currentTime = workspaceReferenceTime(input.atTime);
  const pending = input.pendingDeadlines.map(datedItem);
  const items = [...input.events.map(datedItem), ...pending];
  const byKey: Record<string, PersonalCalendarItem> = Object.fromEntries(
    items.map(({ item }) => [timelineKey(item), item]),
  );
  const eventsForDay = (dayKey: string) =>
    items.filter(({ item, dateKey }) => {
      if (!dateKey) return false;
      if (item.type !== "young_event" || !item.endsAt)
        return dateKey === dayKey;
      return dateKey <= dayKey && item.endsAt > `${dayKey}T00:00:00+08:00`;
    });
  const todayEvents = eventsForDay(todayKey);
  const days = buildWorkspaceAgendaDays(todayKey, (key) => {
    const events = key === todayKey ? todayEvents : eventsForDay(key);
    return [
      ...events
        .filter(({ item }) => item.type !== "young_event")
        .map(timelineItem)
        .sort(compareCalendarTimelineItems),
      ...events
        .filter(({ item }) => item.type === "young_event")
        .map(timelineItem),
    ];
  });
  const timed = (type: "schedule" | "exam") =>
    todayEvents
      .filter(({ item }) => item.type === type)
      .map(({ item }) => ({
        id: item.type === "schedule" ? item.id : item.target.id,
        startTime:
          item.at && item.hasTime ? workspaceReferenceTime(item.at) : null,
        endTime:
          item.endsAt && item.hasTime
            ? workspaceReferenceTime(item.endsAt)
            : null,
      }));
  const currentYoung = todayEvents
    .map(({ item }) => item)
    .filter(
      (item) =>
        item.type === "young_event" &&
        item.at &&
        item.endsAt &&
        new Date(item.at) <= input.atTime &&
        new Date(item.endsAt) > input.atTime,
    )
    .sort(
      (a, b) =>
        (a.at ?? "").localeCompare(b.at ?? "") || a.id.localeCompare(b.id),
    )[0];
  const focus = workspaceFocusItem({
    currentEventKey:
      currentWorkspaceTimedEventKey(
        { sessions: timed("schedule"), exams: timed("exam") },
        currentTime,
      ) ?? currentYoung?.id,
    currentTime,
    days,
    todayKey,
  });
  const { deadlines, overdue } = groupDeadlines(pending, input.atTime);
  const stack = buildOverviewStack({
    days,
    focusKey: focus?.key,
    todayKey,
    currentTime,
    overdue,
  });
  const resolve = (item: { key: string }) => byKey[item.key];
  return {
    focus: focus ? { ...resolve(focus), status: focus.status } : null,
    urgency: stack.urgency.map(resolve),
    upcoming: stack.upcoming.map(resolve),
    deadlines,
  };
}
