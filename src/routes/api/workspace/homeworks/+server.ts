import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getSubscribedHomeworksRoute } from "@/lib/api/routes/homework-subscribed-read-route";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = observedSvelteRoute(
  getSubscribedHomeworksRoute,
);
