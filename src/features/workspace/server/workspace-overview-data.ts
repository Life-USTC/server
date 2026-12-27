import { getSignedInCatalogLinksData } from "@/features/catalog-links/server/catalog-link-data";
import { subscriptionBadge } from "@/features/subscriptions/lib/subscription-kind";
import { listWorkspaceAssignments } from "@/features/subscriptions/server/subscription-homework-list";
import {
  resolveSubscriptionScope,
  type UserMemberships,
} from "@/features/subscriptions/server/subscription-memberships";
import { listSubscribedWorkspaceSections } from "@/features/subscriptions/server/subscription-read-model";
import type { HomeworkWithSection } from "@/features/subscriptions/server/subscription-workspace-types";
import { listDueTodoSnapshots } from "@/features/todos/server/todo-service";
import type { AppLocale } from "@/i18n/config";
import { getMessages } from "@/i18n/messages.server";
import { formatSemesterName } from "@/lib/text/format-semester-name";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import {
  formatShanghaiDate,
  formatShanghaiTimestamp,
} from "@/lib/time/shanghai-format";
import type { WorkspaceOverviewData } from "../lib/workspace-controller-types";
import {
  overviewWindow,
  type WorkspaceSemester,
} from "./workspace-overview-semesters";
import { workspaceHomeworkItem } from "./workspace-page-server";
import { buildExams, buildSessions } from "./workspace-section-helpers";
import type { TodoItem } from "./workspace-tab-data";

function previewDeadlines(homeworks: HomeworkWithSection[], now: Date) {
  const today = shanghaiDayjs(now).startOf("day");
  const start = today.valueOf();
  const tomorrow = today.add(1, "day").valueOf();
  const end = today.add(4, "day").valueOf();
  const dueToday = [];
  const dueWithin3Days = [];
  const other = [];
  for (const homework of homeworks) {
    const due = homework.submissionDueAt?.getTime();
    const item = workspaceHomeworkItem(homework);
    if (due === undefined || due < start || due >= end) other.push(item);
    else if (due < tomorrow) dueToday.push(item);
    else dueWithin3Days.push(item);
  }
  return {
    dueToday,
    dueWithin3Days,
    pendingHomeworks: [...dueToday, ...dueWithin3Days, ...other],
  };
}

export async function getWorkspaceOverviewData(
  userId: string,
  input: {
    calendarSemesterId?: number;
    locale: AppLocale;
    overviewWeek?: string | null;
    referenceNow?: Date;
    semesters: WorkspaceSemester[];
    subscriptionKinds: UserMemberships;
    /** The homepage already reads pending todos for its cards and navigation. */
    overviewTodos: Promise<TodoItem[]> | null;
  },
) {
  const { locale, semesters, overviewTodos } = input;
  const preview = overviewTodos !== null;
  const now = input.referenceNow ?? new Date();
  const { current, selected, start, end, semesterRange, dateFrom, dateTo } =
    overviewWindow(
      semesters,
      now,
      preview,
      input.calendarSemesterId,
      input.overviewWeek,
    );
  const { sectionIds, subscriptionKinds } = await resolveSubscriptionScope(
    userId,
    input,
  );
  async function readSchedule() {
    const sections = await listSubscribedWorkspaceSections(userId, {
      locale,
      dateFrom,
      dateTo,
      sectionIds,
      detailSemesterIds: preview ? undefined : selected ? [selected.id] : [],
    });
    // All active subscriptions can contribute to the rolling homepage, including makeup classes.
    const grid = preview
      ? sections
      : sections.filter(
          (section) => selected && section.semester?.id === selected.id,
        );
    const homeworks = await listWorkspaceAssignments(subscriptionKinds, {
      locale,
      pendingAt: now,
      sectionIds: grid.map((section) => section.id),
    });
    return { sections, grid, homeworks };
  }
  const [{ sections, grid, homeworks }, links, todos] = await Promise.all([
    readSchedule(),
    preview ? getSignedInCatalogLinksData(userId, locale) : null,
    overviewTodos ??
      (start && end
        ? listDueTodoSnapshots({
            completed: false,
            dueAtFrom: start,
            dueAtTo: end,
            includeDueAtTo: true,
            userId,
          })
        : []),
  ]);

  const badges = getMessages(locale).subscriptions.kindBadge;
  for (const section of grid) {
    section.badge = subscriptionBadge(
      subscriptionKinds.kinds.get(section.id),
      badges,
    );
  }
  const subscribedTerms = new Set(
    sections.map((section) => section.semester?.id),
  );
  const todayDate = formatShanghaiDate(now);
  const inWindow = (date: Date) => start && end && date >= start && date <= end;
  const allSessions = buildSessions(grid);
  const allExams = buildExams(grid, preview ? now : undefined);
  return {
    currentTermName: current?.nameCn ?? null,
    hasCurrentTermSelection:
      current !== null && subscribedTerms.has(current.id),
    overviewLinks: links?.overviewLinks ?? [],
    ...(preview ? previewDeadlines(homeworks, now) : { pendingHomeworks: [] }),
    calendar: {
      todayDate,
      referenceDate: todayDate,
      allSessions,
      allExams,
      semesterHomeworks: homeworks.flatMap((item) =>
        item.submissionDueAt && inWindow(item.submissionDueAt)
          ? [
              {
                ...workspaceHomeworkItem(item),
                description: item.description?.content ?? null,
                dateKey: formatShanghaiDate(item.submissionDueAt),
              },
            ]
          : [],
      ),
      semesterTodos: todos.flatMap(
        ({ id, title, dueAt, priority, content, completed }) => {
          if (completed || !dueAt) return [];
          const date = typeof dueAt === "string" ? new Date(dueAt) : dueAt;
          if (!inWindow(date)) return [];
          const timestamp =
            typeof dueAt === "string" ? dueAt : formatShanghaiTimestamp(dueAt);
          return [
            {
              id,
              title,
              dueAt: timestamp,
              priority,
              content: content ?? null,
              completed,
              dateKey: timestamp.slice(0, 10),
            },
          ];
        },
      ),
      calendarSemesterPicker: semesters
        .filter((term) => subscribedTerms.has(term.id))
        .map((term) => ({ id: term.id, nameCn: term.nameCn ?? "—" })),
      ...(!preview && {
        semesterRange,
        activeCalendarSemesterId: selected?.id ?? null,
        activeCalendarSemesterName: selected?.nameCn
          ? formatSemesterName(locale, selected.nameCn)
          : null,
        courseNamesBySection: Object.fromEntries(
          sections.flatMap(({ jwId, course }) =>
            jwId != null && course.namePrimary
              ? [[jwId, course.namePrimary]]
              : [],
          ),
        ),
      }),
    },
  } satisfies WorkspaceOverviewData;
}
