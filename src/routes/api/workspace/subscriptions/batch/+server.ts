import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { postCalendarSubscriptionBatchRoute } from "@/lib/api/routes/calendar-subscriptions";

/**
 * Batch update calendar section subscriptions.
 */
export const POST = observedSvelteRoute(postCalendarSubscriptionBatchRoute);
