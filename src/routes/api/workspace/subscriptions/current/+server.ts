import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getCurrentCalendarSubscriptionRoute } from "@/lib/api/routes/calendar-subscriptions";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = observedSvelteRoute(
  getCurrentCalendarSubscriptionRoute,
);
