import { scheduleInvalidateUserCalendarExportCache } from "@/features/calendar/server/calendar-export-invalidation";
import { withUserDbContext } from "@/lib/db/prisma";
import type { TodoSnapshot } from "./todo-service";

const notFound = { code: "not_found", message: "not_found" } as const;

export async function setTodoCompletionsBatch(
  userId: string,
  items: readonly { completed: boolean; todoId: string }[],
) {
  const ids = items.map((item) => item.todoId);
  const flags = items.map((item) => item.completed);
  const rows = await withUserDbContext(
    userId,
    (tx) =>
      tx.$queryRaw<TodoSnapshot[]>`
      SELECT id, title, content, priority, "dueAt", completed, "createdAt", "updatedAt"
      FROM public.change_todos('complete', ${ids}::text[], ${flags}::boolean[])
    `,
  );
  if (rows.length) scheduleInvalidateUserCalendarExportCache(userId);
  const saved = new Map(rows.map((todo) => [todo.id, todo]));
  return items.map(({ todoId, completed }) => {
    const todo = saved.get(todoId);
    return todo
      ? { success: true as const, todoId, completed, todo }
      : { success: false as const, todoId, completed, error: notFound };
  });
}

export async function deleteTodosBatch(userId: string, ids: readonly string[]) {
  const rows = await withUserDbContext(
    userId,
    (tx) =>
      tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM public.change_todos('delete', ${ids}::text[])
    `,
  );
  if (rows.length) scheduleInvalidateUserCalendarExportCache(userId);
  const removed = new Set(rows.map((row) => row.id));
  return ids.map((id) =>
    removed.has(id)
      ? { success: true as const, id }
      : { success: false as const, id, error: notFound },
  );
}
