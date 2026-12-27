import { listTodos } from "@/features/todos/server/todo-service";
import type { TodoPriority } from "@/generated/prisma/client";
import { toShanghaiIsoString } from "@/lib/time/serialize-date-output";

export type {
  HomeworkSummaryItem,
  SectionOption,
  SubscriptionsTabData,
} from "@/features/subscriptions/server/subscription-read-model";
export {
  getCalendarSubscriptionUrl,
  getHomeworksTabData,
  getSubscriptionsTabData,
} from "@/features/subscriptions/server/subscription-read-model";

export type TodoItem = {
  id: string;
  title: string;
  content: string | null;
  completed: boolean;
  priority: TodoPriority;
  dueAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export async function getTodosTabData(
  userId: string,
  scope: "all" | "pending" = "all",
): Promise<TodoItem[]> {
  const todos = await listTodos(
    userId,
    scope === "pending" ? false : undefined,
  );

  return todos.map((todo) => ({
    id: todo.id,
    title: todo.title,
    content: todo.content ?? null,
    completed: todo.completed,
    priority: todo.priority,
    dueAt: todo.dueAt ? toShanghaiIsoString(todo.dueAt) : null,
    createdAt: toShanghaiIsoString(todo.createdAt),
    updatedAt: toShanghaiIsoString(todo.updatedAt),
  }));
}
