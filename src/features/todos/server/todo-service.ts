import { scheduleInvalidateUserCalendarExportCache } from "@/features/calendar/server/calendar-export-invalidation";
import { TODO_LIST_DEFAULT_LIMIT } from "@/features/todos/lib/todo-list-limits";
import { DEFAULT_TODO_PRIORITY } from "@/features/todos/lib/todo-priority";
import type { Prisma, TodoPriority } from "@/generated/prisma/client";
import { withUserDbContext } from "@/lib/db/prisma";
import { afterUserDbCommit, normalizeRlsUserId } from "@/lib/db/rls-context";
import { buildPaginatedResponse, normalizePagination } from "@/lib/pagination";

import { readTodoPage } from "./todo-summary-read-model";

export const todoSnapshotSelect = {
  id: true,
  title: true,
  content: true,
  priority: true,
  dueAt: true,
  completed: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.TodoSelect;

const todoDueDateOrderBy = [
  { dueAt: "asc" },
  { createdAt: "desc" },
  { id: "asc" },
] satisfies Prisma.TodoOrderByWithRelationInput[];

export type TodoSnapshot = Prisma.TodoGetPayload<{
  select: typeof todoSnapshotSelect;
}>;

// Omitted fields are unchanged. Null clears the description or deadline.
export type TodoMutationDataInput = {
  completed?: boolean;
  content?: string | null;
  dueAt?: Date | null;
  priority?: TodoPriority;
  title?: string;
};

type TodoCreateInput = {
  content?: string | null;
  dueAt?: Date | null;
  priority?: TodoPriority;
  title: string;
  userId: string;
};

export type TodoListFilters = {
  completed?: boolean;
  dueAfter?: Date;
  dueBefore?: Date;
  priority?: TodoPriority;
};

function buildTodoMutationData(input: TodoMutationDataInput) {
  const updates: Prisma.TodoUpdateManyMutationInput = {};
  if (input.title !== undefined) updates.title = input.title;
  if (input.content !== undefined) {
    updates.content = input.content?.trim() || null;
  }
  if (input.priority !== undefined) updates.priority = input.priority;
  if (input.dueAt !== undefined) updates.dueAt = input.dueAt;
  if (input.completed !== undefined) updates.completed = input.completed;
  return updates;
}

export async function createTodo(input: TodoCreateInput) {
  const userId = normalizeRlsUserId(input.userId);
  return withUserDbContext(userId, async (tx) => {
    const todo = await tx.todo.create({
      select: { id: true },
      data: {
        userId,
        title: input.title,
        content: input.content?.trim() || null,
        priority: input.priority ?? DEFAULT_TODO_PRIORITY,
        ...(input.dueAt !== undefined && { dueAt: input.dueAt }),
      },
    });
    afterUserDbCommit(() => scheduleInvalidateUserCalendarExportCache(userId));
    return todo;
  });
}

export function getOwnedTodo(id: string, userId: string) {
  const owner = normalizeRlsUserId(userId);
  return withUserDbContext(owner, (tx) =>
    tx.todo.findUnique({
      where: { id, userId: owner },
      select: todoSnapshotSelect,
    }),
  );
}

// The Web list and calendar are intentionally unpaged.
export function listTodos(userId: string, completed?: boolean) {
  const owner = normalizeRlsUserId(userId);
  return withUserDbContext(owner, (tx) =>
    tx.todo.findMany({
      where: { userId: owner, completed },
      select: todoSnapshotSelect,
      orderBy: [{ completed: "asc" }, ...todoDueDateOrderBy],
    }),
  );
}

export function listDueTodoSnapshots(input: {
  completed: boolean;
  dueAtFrom?: Date;
  dueAtTo?: Date;
  includeDueAtTo?: boolean;
  userId: string;
}) {
  const userId = normalizeRlsUserId(input.userId);
  return withUserDbContext(userId, (tx) =>
    tx.todo.findMany({
      where: {
        userId,
        completed: input.completed,
        dueAt: {
          not: null,
          gte: input.dueAtFrom,
          ...(input.includeDueAtTo
            ? { lte: input.dueAtTo }
            : { lt: input.dueAtTo }),
        },
      },
      select: todoSnapshotSelect,
      orderBy: todoDueDateOrderBy,
    }),
  );
}

export function countIncompleteTodos(userId: string) {
  const owner = normalizeRlsUserId(userId);
  return withUserDbContext(owner, (tx) =>
    tx.todo.count({ where: { userId: owner, completed: false } }),
  );
}

export async function listTodoSummary(input: {
  filters?: TodoListFilters;
  now?: Date;
  take?: number;
  userId: string;
}) {
  const { counts, todos } = await readTodoPage({
    userId: input.userId,
    now: input.now ?? new Date(),
    filters: input.filters,
    take: input.take ?? TODO_LIST_DEFAULT_LIMIT,
  });
  return { counts, todos };
}

export async function listTodoPage(input: {
  includeCounts?: boolean;
  filters?: TodoListFilters;
  pagination: { page: number; pageSize: number };
  userId: string;
}) {
  const { page, pageSize, skip } = normalizePagination(input.pagination);
  const { todos, total, counts } = await readTodoPage({
    userId: input.userId,
    now: input.includeCounts ? new Date() : null,
    filters: input.filters,
    take: pageSize,
    skip,
  });
  const result = buildPaginatedResponse(todos, page, pageSize, total);
  return input.includeCounts ? { ...result, meta: { counts } } : result;
}

export async function updateOwnedTodo(input: {
  data: TodoMutationDataInput;
  id: string;
  userId: string;
}) {
  const userId = normalizeRlsUserId(input.userId);
  const updates = buildTodoMutationData(input.data);
  if (Object.keys(updates).length === 0) {
    const existing = await getOwnedTodo(input.id, userId);
    return { ok: false, error: existing ? "no_changes" : "not_found" } as const;
  }

  const [todo] = await withUserDbContext(userId, (tx) =>
    tx.todo.updateManyAndReturn({
      where: { id: input.id, userId },
      data: updates,
      select: todoSnapshotSelect,
    }),
  );
  if (!todo) return { ok: false, error: "not_found" } as const;
  scheduleInvalidateUserCalendarExportCache(userId);
  return { ok: true, todo } as const;
}

export async function deleteOwnedTodo(id: string, userId: string) {
  const owner = normalizeRlsUserId(userId);
  const { count } = await withUserDbContext(owner, (tx) =>
    tx.todo.deleteMany({ where: { id, userId: owner } }),
  );
  if (!count) return { ok: false, error: "not_found" } as const;
  scheduleInvalidateUserCalendarExportCache(owner);
  return { ok: true } as const;
}
