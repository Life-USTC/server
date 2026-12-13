import {
  deleteTodoRoute,
  getTodoRoute,
  patchTodoRoute,
} from "@/lib/api/routes/todos";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Read one todo belonging to the signed-in user.
 */
export const GET: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => getTodoRoute(request, { id: params.id }))(request);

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
