import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getSectionsCalendarRoute } from "@/lib/api/routes/calendars";

/**
 * Generate sections calendar.
 */
export const GET = observedSvelteRoute(getSectionsCalendarRoute);
