import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { postCalendarSubscriptionQueryRoute } from "@/lib/api/routes/calendar-subscriptions";

/**
 * Query sections for calendar subscription changes.
 */
export const POST = observedSvelteRoute(postCalendarSubscriptionQueryRoute);
