import { getWeatherRoute } from "@/lib/api/routes/weather";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

const ordinaryGET = svelteRequestHandler(observedApiRoute(getWeatherRoute));

/**
 * Query weather for a USTC campus.
 */
export const GET: RequestHandler = (event) => ordinaryGET(event);
