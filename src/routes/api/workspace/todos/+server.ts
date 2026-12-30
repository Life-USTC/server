import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getTodosRoute, postTodoRoute } from "@/lib/api/routes/todos";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = observedSvelteRoute(getTodosRoute);
export const POST = observedSvelteRoute(postTodoRoute);
