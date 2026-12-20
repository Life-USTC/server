import { normalizeRlsUserId } from "@/lib/db/rls-context";
import { withRuntimeDatabaseSnapshot } from "@/lib/db/runtime-database-snapshot";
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

/** Keep the fixed read independent of ORM startup. Even an empty page returns its counts. */
export function readTodoPage(input: {
  filters?: TodoListFilters;
  /** Null only for a paginated read that needs a filtered total without global counts. */
  now: Date | null;
  take: number;
  skip?: number;
  dueThrough?: Date;
  userId: string;
}) {
  const userId = normalizeRlsUserId(input.userId);
  return withRuntimeDatabaseSnapshot(
    "app",
    { maxWaitMs: 2_000, timeoutMs: 5_000 },
    async (connection) => {
      await connection.query(
        "SELECT set_config('app.user_id', $1, true), set_config('statement_timeout', '5000', true)",
        [userId],
      );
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
    },
  );
}
