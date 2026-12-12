import { deleteTodoRoute, patchTodoRoute } from "@/lib/api/routes/todos";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Update one todo.
 */
export const PATCH: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => patchTodoRoute(request, { id: params.id }))(request);

/**
 * Delete one todo.
 */
export const DELETE: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => deleteTodoRoute(request, { id: params.id }))(request);
