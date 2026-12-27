import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getAccountProfileRoute } from "@/lib/api/routes/account-profile-route";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = observedSvelteRoute(getAccountProfileRoute);
