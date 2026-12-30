import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getWeatherRoute } from "@/lib/api/routes/weather";
import type { RequestHandler } from "./$types";

const ordinaryGET = observedSvelteRoute(getWeatherRoute);

/**
 * Query weather for a USTC campus.
 */
export const GET: RequestHandler = (event) => ordinaryGET(event);
