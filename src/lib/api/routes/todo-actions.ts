import type { TodoPriorityValue } from "@/features/todos/lib/todo-priority";
import {
  createTodo,
  deleteOwnedTodo,
  getOwnedTodo,
  listPaginatedTodoSummary,
  listTodoSummary,
  type TodoListFilters,
  type TodoMutationDataInput,
  updateOwnedTodo,
} from "@/features/todos/server/todo-service";
import {
  badRequest,
  createdJsonResponse,
  forbidden,
  jsonResponse,
  notFound,
} from "@/lib/api/helpers";

export async function getTodoAction(id: string, userId: string) {
  const todo = await getOwnedTodo(id, userId);
  return todo ? jsonResponse(todo) : notFound();
}

export async function listTodosAction(
  userId: string,
  filters: TodoListFilters,
  take?: number,
) {
  return jsonResponse(await listTodoSummary({ userId, take, filters }));
}

export async function listTodoPageAction(
  userId: string,
  filters: TodoListFilters,
  pagination: { page: number; pageSize: number },
) {
  return jsonResponse(
    await listPaginatedTodoSummary({ userId, filters, pagination }),
  );
}

export async function createTodoAction(
  userId: string,
  parsedBody: {
    content?: string | null;
    priority?: TodoPriorityValue;
    title: string;
  },
  dueAt: Date | null | undefined,
) {
  const todo = await createTodo({
    userId,
    title: parsedBody.title,
    content: parsedBody.content,
    priority: parsedBody.priority,
    dueAt,
  });

  return createdJsonResponse(
    { id: todo.id },
    `/api/workspace/todos/${encodeURIComponent(todo.id)}`,
  );
}

export async function updateTodoAction(
  id: string,
  userId: string,
  data: TodoMutationDataInput,
) {
  const result = await updateOwnedTodo({ id, userId, data });

  if (!result.ok) {
    if (result.error === "not_found") return notFound();
    if (result.error === "forbidden") return forbidden();
    return badRequest("No changes");
  }

  return jsonResponse({ success: true, todo: result.todo });
}

export async function deleteTodoAction(id: string, userId: string) {
  const result = await deleteOwnedTodo(id, userId);
  if (!result.ok) {
    if (result.error === "not_found") return notFound();
    return forbidden();
  }

  return jsonResponse({ success: true });
}
