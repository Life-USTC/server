import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { putHomeworkCompletionRoute } from "@/lib/api/routes/homework-completion";
import type { RequestHandler } from "./$types";

export const PUT: RequestHandler = observedSvelteRouteWithParams(
  putHomeworkCompletionRoute,
);
