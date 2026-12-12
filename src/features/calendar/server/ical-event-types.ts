import type { Prisma, TodoPriority } from "@/generated/prisma/client";

import type {
  homeworkCalendarSelect,
  sectionCalendarSelect,
} from "./calendar-export-data";

export type CalendarSection = Prisma.SectionGetPayload<{
  select: typeof sectionCalendarSelect;
}>;
export type CalendarHomework = Prisma.HomeworkGetPayload<{
  select: typeof homeworkCalendarSelect;
}> & { section: Pick<CalendarSection, "code" | "course"> };

export type CalendarTodo = {
  id: string;
  title: string;
  content: string | null;
  dueAt: Date;
  priority: TodoPriority;
};
