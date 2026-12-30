import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import {
  getBusPreferencesRoute,
  postBusPreferencesRoute,
} from "@/lib/api/routes/bus";

export const GET = observedSvelteRoute(getBusPreferencesRoute);
export const POST = observedSvelteRoute(postBusPreferencesRoute);
