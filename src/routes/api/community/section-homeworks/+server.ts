import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getHomeworksRoute } from "@/lib/api/routes/homework-list-read-route";
import { postHomeworkRoute } from "@/lib/api/routes/homework-mutation-routes";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = observedSvelteRoute(getHomeworksRoute);

export const POST = observedSvelteRoute(postHomeworkRoute);
