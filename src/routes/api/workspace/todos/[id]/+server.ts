import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import {
  deleteTodoRoute,
  getTodoRoute,
  patchTodoRoute,
} from "@/lib/api/routes/todos";
import type { RequestHandler } from "./$types";

/**
 * Read one todo belonging to the signed-in user.
 */
export const GET: RequestHandler = observedSvelteRouteWithParams(getTodoRoute);

export const PATCH: RequestHandler =
  observedSvelteRouteWithParams(patchTodoRoute);

export const DELETE: RequestHandler =
  observedSvelteRouteWithParams(deleteTodoRoute);
