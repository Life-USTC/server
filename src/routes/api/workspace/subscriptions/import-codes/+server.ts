import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { postCalendarSubscriptionImportCodesRoute } from "@/lib/api/routes/calendar-subscriptions";

export const POST = observedSvelteRoute(
  postCalendarSubscriptionImportCodesRoute,
);
