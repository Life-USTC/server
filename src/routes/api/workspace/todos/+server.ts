import {
  getDemoTodosRoute,
  getTodosRoute,
  postTodoRoute,
} from "@/lib/api/routes/todos";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * List todos.
 */
export const GET: RequestHandler = (event) =>
  event.locals.demo
    ? getDemoTodosRoute(event.request, event.locals.locale)
    : svelteRequestHandler(observedApiRoute(getTodosRoute))(event);
/**
 * Create a todo.
 */
export const POST = svelteRequestHandler(observedApiRoute(postTodoRoute));
