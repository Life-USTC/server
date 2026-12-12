import type { CalendarView } from "@/features/workspace/lib/calendar";
import type { CalendarEvents } from "@/features/workspace/lib/calendar-display";
import type { WorkspaceTimelineItem } from "@/features/workspace/lib/workspace-agenda";
import type {
  CalendarData,
  SignedWorkspaceData,
  WorkspaceCopy,
  WorkspaceSectionCopy,
  WorkspaceSubscriptionsCopy,
} from "@/features/workspace/lib/workspace-controller-types";
import type { workspaceTabHref } from "@/features/workspace/lib/workspace-nav";

export type WorkspaceCalendarEvents = CalendarEvents<
  CalendarData["allSessions"][number],
  CalendarData["allExams"][number],
  CalendarData["semesterHomeworks"][number],
  CalendarData["semesterTodos"][number]
>;

export type WorkspaceCalendarTabHref = typeof workspaceTabHref;

export type WorkspaceCalendarTabProps = {
  calendarData: CalendarData | null;
  calendarDay: string;
  calendarMonth: string;
  calendarView: CalendarView;
  calendarWeekStart: string;
  workspaceCopy: WorkspaceCopy;
  sectionCopy: WorkspaceSectionCopy;
  subscriptionsCopy: WorkspaceSubscriptionsCopy;
  setCalendarDay: (day: string) => void;
  calendarEventsForDay: (
    calendar: CalendarData,
    dayKey: string,
  ) => WorkspaceCalendarEvents;
  calendarTimelineItemsForDay: (
    events: WorkspaceCalendarEvents,
  ) => WorkspaceTimelineItem[];
  locale: SignedWorkspaceData["locale"];
  calendarLinkState: SignedWorkspaceData["calendarLinkState"];
  calendarSubscriptionUrl: SignedWorkspaceData["calendarSubscriptionUrl"];
};
