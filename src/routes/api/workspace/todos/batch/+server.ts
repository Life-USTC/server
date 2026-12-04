import {
  deleteTodoBatchRoute,
  patchTodoBatchRoute,
} from "@/lib/api/routes/todo-batch-route";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";

/**
 * Update completion state for multiple todos.
 */
export const PATCH = svelteRequestHandler(
  observedApiRoute(patchTodoBatchRoute),
);

/**
 * Delete multiple todos by id.
 */
export const DELETE = svelteRequestHandler(
  observedApiRoute(deleteTodoBatchRoute),
);
