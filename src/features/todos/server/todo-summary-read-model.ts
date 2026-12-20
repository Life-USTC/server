import {
  type SnapshotQueryable,
  withRuntimeUserSnapshot,
} from "@/lib/db/runtime-database-snapshot";
import type { TodoListFilters, TodoSnapshot } from "./todo-service";

type TodoPageRow = {
  total: number;
  incomplete: number;
  completed_count: number;
  overdue: number;
  due_soon: number;
  due_sample: boolean | null;
} & (TodoSnapshot | { id: null });

type DueSample = Pick<
  TodoSnapshot,
  "id" | "title" | "priority" | "dueAt" | "createdAt"
>;

type TodoPageInput = {
  filters?: TodoListFilters;
  /** Null only for a paginated read that needs a filtered total without global counts. */
  now: Date | null;
  take: number;
  skip?: number;
  dueThrough?: Date;
};

export function readTodoPage(input: TodoPageInput & { userId: string }) {
  return withRuntimeUserSnapshot(input.userId, (connection) =>
    readTodoPageInSnapshot(connection, input),
  );
}

/** Even an empty page returns its counts. */
export async function readTodoPageInSnapshot(
  connection: SnapshotQueryable,
  input: TodoPageInput,
) {
  const { filters } = input;
  const { rows } = await connection.query<TodoPageRow>(
    "SELECT * FROM public.read_todo_page($1, $2, $3, $4, $5, $6, $7, $8)",
    [
      input.take,
      input.skip ?? 0,
      filters?.completed ?? null,
      filters?.priority ?? null,
      filters?.dueAfter?.toISOString() ?? null,
      filters?.dueBefore?.toISOString() ?? null,
      input.now?.toISOString() ?? null,
      input.dueThrough?.toISOString() ?? null,
    ],
  );
  const [summary] = rows;
  const todos: TodoSnapshot[] = [];
  const dueTodos: DueSample[] = [];
  for (const row of rows) {
    if (row.id === null) continue;
    const {
      id,
      title,
      content,
      priority,
      dueAt,
      completed,
      createdAt,
      updatedAt,
    } = row;
    if (row.due_sample) {
      dueTodos.push({ id, title, priority, dueAt, createdAt });
    } else {
      todos.push({
        id,
        title,
        content,
        priority,
        dueAt,
        completed,
        createdAt,
        updatedAt,
      });
    }
  }
  return {
    total: summary.total,
    counts: {
      incomplete: summary.incomplete,
      completed: summary.completed_count,
      overdue: summary.overdue,
    },
    todos,
    dueTodos,
    dueTodosCount: summary.due_soon,
  };
}
