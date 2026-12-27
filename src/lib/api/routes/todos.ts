import {
  createTodo,
  deleteOwnedTodo,
  getOwnedTodo,
  listTodoPage,
  listTodoSummary,
  updateOwnedTodo,
} from "@/features/todos/server/todo-service";
import {
  badRequest,
  createdJsonResponse,
  handleRouteError,
  jsonResponse,
  notFound,
  parseResourceIdParam,
  parseRouteJsonBody,
  parseRouteSearchParams,
} from "@/lib/api/helpers";
import { todosQuerySchema } from "@/lib/api/schemas/misc-query-schemas";
import {
  todoCreateRequestSchema,
  todoUpdateRequestSchema,
} from "@/lib/api/schemas/request-user-mutation-schemas";
import { requireAuth } from "@/lib/auth/api-auth";
import { parseDateInput } from "@/lib/time/parse-date-input";

type TodoIdParams = { id: string };

function requireTodo(request: Request, action: "read" | "write") {
  return requireAuth(request, {
    bearerScope: { feature: "workspace.todo", action },
  });
}

function parseTodoDueAt(input: unknown) {
  if (input === undefined) return undefined;
  const dueAt = parseDateInput(input);
  return dueAt === undefined ? badRequest("Invalid due date") : dueAt;
}

export async function getTodosRoute(request: Request) {
  const auth = await requireTodo(request, "read");
  if (auth instanceof Response) return auth;
  const query = parseRouteSearchParams(
    new URL(request.url).searchParams,
    todosQuerySchema,
    "Invalid todo query",
    { logErrors: true },
  );
  if (query instanceof Response) return query;
  const { limit, page, pageSize, ...filters } = query;
  const { userId } = auth;

  try {
    const result =
      page !== undefined || pageSize !== undefined
        ? await listTodoPage({
            userId,
            filters,
            pagination: { page: page ?? 1, pageSize: pageSize ?? 20 },
            includeCounts: true,
          })
        : await listTodoSummary({ userId, take: limit, filters });
    return jsonResponse(result);
  } catch (error) {
    return handleRouteError("Failed to fetch todos", error);
  }
}

export async function postTodoRoute(request: Request) {
  const auth = await requireTodo(request, "write");
  if (auth instanceof Response) return auth;
  const body = await parseRouteJsonBody(
    request,
    todoCreateRequestSchema,
    "Invalid todo request",
  );
  if (body instanceof Response) return body;
  const dueAt = parseTodoDueAt(body.dueAt);
  if (dueAt instanceof Response) return dueAt;

  try {
    const todo = await createTodo({ ...body, userId: auth.userId, dueAt });
    return createdJsonResponse(
      { id: todo.id },
      `/api/workspace/todos/${encodeURIComponent(todo.id)}`,
    );
  } catch (error) {
    return handleRouteError("Failed to create todo", error);
  }
}

export async function getTodoRoute(request: Request, params: TodoIdParams) {
  const id = parseResourceIdParam(params, "todo");
  if (id instanceof Response) return id;
  const auth = await requireTodo(request, "read");
  if (auth instanceof Response) return auth;

  try {
    const todo = await getOwnedTodo(id, auth.userId);
    return todo ? jsonResponse(todo) : notFound();
  } catch (error) {
    return handleRouteError("Failed to fetch todo", error);
  }
}

export async function patchTodoRoute(request: Request, params: TodoIdParams) {
  const id = parseResourceIdParam(params, "todo");
  if (id instanceof Response) return id;
  const auth = await requireTodo(request, "write");
  if (auth instanceof Response) return auth;
  const body = await parseRouteJsonBody(
    request,
    todoUpdateRequestSchema,
    "Invalid todo update",
  );
  if (body instanceof Response) return body;
  const dueAt = parseTodoDueAt(body.dueAt);
  if (dueAt instanceof Response) return dueAt;

  try {
    const result = await updateOwnedTodo({
      id,
      userId: auth.userId,
      data: { ...body, dueAt },
    });
    if (result.ok) return jsonResponse({ success: true, todo: result.todo });
    return result.error === "not_found" ? notFound() : badRequest("No changes");
  } catch (error) {
    return handleRouteError("Failed to update todo", error);
  }
}

export async function deleteTodoRoute(request: Request, params: TodoIdParams) {
  const id = parseResourceIdParam(params, "todo");
  if (id instanceof Response) return id;
  const auth = await requireTodo(request, "write");
  if (auth instanceof Response) return auth;

  try {
    const result = await deleteOwnedTodo(id, auth.userId);
    return result.ok ? jsonResponse({ success: true }) : notFound();
  } catch (error) {
    return handleRouteError("Failed to delete todo", error);
  }
}
