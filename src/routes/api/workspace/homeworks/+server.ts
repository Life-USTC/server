import { getSubscribedHomeworksRoute } from "@/lib/api/routes/homework-subscribed-read-route";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * List subscribed homeworks.
 */
export const GET: RequestHandler = (event) =>
  svelteRequestHandler(observedApiRoute(getSubscribedHomeworksRoute))(event);
