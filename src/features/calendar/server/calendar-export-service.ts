import { createUserCalendar } from "@/features/calendar/server/ical";
import type { CalendarTodo } from "@/features/calendar/server/ical-event-builders";
import { REVALIDATED_PRIVATE_CACHE_CONTROL } from "@/lib/http-cache-control";
import type { getUserCalendarRecord } from "./calendar-export-data";

type UserCalendarRecord = NonNullable<
  Awaited<ReturnType<typeof getUserCalendarRecord>>
>;

function userCalendarTodoItems(
  todos: Array<{
    content?: string | null;
    dueAt?: Date | null;
    id: string;
    priority: CalendarTodo["priority"];
    title: string;
  }>,
): CalendarTodo[] {
  return todos.flatMap((todo) =>
    todo.dueAt
      ? [
          {
            id: todo.id,
            title: todo.title,
            content: todo.content ?? null,
            dueAt: todo.dueAt,
            priority: todo.priority,
          },
        ]
      : [],
  );
}

export async function buildUserCalendarExport(user: UserCalendarRecord) {
  const subscribedSections = user.sectionSubscriptions.map(
    ({ section, kind }) => ({
      ...section,
      course: {
        ...section.course,
        nameCn:
          kind === "teaching_assistant"
            ? `[TA] ${section.course.nameCn}`
            : section.course.nameCn,
      },
    }),
  );
  const sectionsById = new Map(
    subscribedSections.map((section) => [section.id, section]),
  );
  const todos = userCalendarTodoItems(user.todos);

  const calendar = await createUserCalendar({
    sections: subscribedSections,
    homeworks: user.homeworks.map((homework) => {
      // The homework query is restricted to the IDs in this map.
      const section = sectionsById.get(homework.sectionId);
      if (!section)
        throw new Error("Calendar homework outside subscribed sections");
      return { ...homework, section };
    }),
    todos,
    youngEvents: user.youngEventSubscriptions.map(({ event }) => event),
  });

  return {
    cacheControl: REVALIDATED_PRIVATE_CACHE_CONTROL,
    filename: "life-ustc-subscriptions.ics",
    text: calendar.toString(),
  };
}
