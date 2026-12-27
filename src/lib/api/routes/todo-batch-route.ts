import {
  deleteTodosBatch,
  setTodoCompletionsBatch,
} from "@/features/todos/server/todo-batch-service";
import {
  handleRouteError,
  parseRouteJsonBody,
  schemaJsonResponse,
} from "@/lib/api/helpers";
import {
  todoBatchDeleteResponseSchema,
  todoCompletionBatchResponseSchema,
} from "@/lib/api/schemas/misc-response-schema-core";
import {
  todoBatchDeleteRequestSchema,
  todoCompletionBatchRequestSchema,
} from "@/lib/api/schemas/request-user-mutation-schemas";
import { requireAuth } from "@/lib/auth/api-auth";

export async function patchTodoBatchRoute(request: Request) {
  const auth = await requireAuth(request, {
    bearerScope: { feature: "workspace.todo", action: "write" },
    rateLimit: { action: "workspace.todo:batch-write", tier: "batch" },
  });
  if (auth instanceof Response) return auth;

  const body = await parseRouteJsonBody(
    request,
    todoCompletionBatchRequestSchema,
    "Invalid batch payload",
  );
  if (body instanceof Response) return body;

  try {
    const results = await setTodoCompletionsBatch(auth.userId, body.items);

    return schemaJsonResponse(todoCompletionBatchResponseSchema, { results });
  } catch (error) {
    return handleRouteError("Failed to update todo batch", error);
  }
}

export async function deleteTodoBatchRoute(request: Request) {
  const auth = await requireAuth(request, {
    bearerScope: { feature: "workspace.todo", action: "write" },
    rateLimit: { action: "workspace.todo:batch-write", tier: "batch" },
  });
  if (auth instanceof Response) return auth;

  const body = await parseRouteJsonBody(
    request,
    todoBatchDeleteRequestSchema,
    "Invalid batch payload",
  );
  if (body instanceof Response) return body;

  try {
    const results = await deleteTodosBatch(auth.userId, body.ids);

    return schemaJsonResponse(todoBatchDeleteResponseSchema, { results });
  } catch (error) {
    return handleRouteError("Failed to delete todo batch", error);
  }
}
