import { listUserCalendarEvents } from "@/features/calendar/server/calendar-events";
import { getCurrentSemester } from "@/features/catalog/server/academic-metadata-read-model";
import { getUserMemberships } from "@/features/subscriptions/server/subscription-memberships";
import { listTodoSummary } from "@/features/todos/server/todo-service";
import type { AppLocale } from "@/i18n/config";
import { getPrisma, prisma } from "@/lib/db/prisma";
import {
  listAssistantCurrentSemesterSections,
  resolveAssistantBusSnapshot,
} from "./workspace-snapshot-helpers";

export async function loadAssistantWorkspaceSnapshotData(input: {
  dateTo: Date;
  locale: AppLocale;
  now: Date;
  userId: string;
}) {
  const localizedPrisma = getPrisma(input.locale);
  const memberships = getUserMemberships(input.userId);
  const sectionIdsPromise = memberships.then(({ kinds }) => [...kinds.keys()]);
  // Nothing below the section listing depends on the semester, so awaiting it
  // first only serialized the whole snapshot behind one public read.
  const currentSemesterPromise = getCurrentSemester(input.now);

  const [
    currentSemester,
    user,
    sectionIds,
    currentSemesterSections,
    events,
    todoSummary,
    bus,
  ] = await Promise.all([
    currentSemesterPromise,
    prisma.user.findUnique({
      where: { id: input.userId },
      select: {
        id: true,
        name: true,
        username: true,
        image: true,
      },
    }),
    sectionIdsPromise,
    Promise.all([sectionIdsPromise, currentSemesterPromise]).then(
      ([sectionIds, currentSemester]) =>
        listAssistantCurrentSemesterSections({
          currentSemesterId: currentSemester?.id ?? null,
          localizedPrisma,
          sectionIds,
        }),
    ),
    memberships.then((snapshot) =>
      listUserCalendarEvents(input.userId, {
        locale: input.locale,
        dateFrom: input.now,
        dateTo: input.dateTo,
        eventWindowMode: "start",
        memberships: snapshot,
      }),
    ),
    listTodoSummary({
      userId: input.userId,
      filters: { completed: false },
      now: input.now,
      take: 5,
    }),
    resolveAssistantBusSnapshot({
      locale: input.locale,
      now: input.now,
      userId: input.userId,
    }),
  ]);

  return {
    bus,
    currentSemester,
    currentSemesterSections,
    events,
    incompleteTodoCount: todoSummary.counts.incomplete,
    incompleteTodos: todoSummary.todos,
    sectionIds,
    user,
  };
}
