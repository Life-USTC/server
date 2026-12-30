import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import {
  deleteTodoBatchRoute,
  patchTodoBatchRoute,
} from "@/lib/api/routes/todo-batch-route";

export const PATCH = observedSvelteRoute(patchTodoBatchRoute);

export const DELETE = observedSvelteRoute(deleteTodoBatchRoute);
