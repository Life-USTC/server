import {
  deviceAuthorizationOptionsRoute,
  deviceAuthorizationPostRoute,
} from "@/lib/api/routes/auth-device-authorization";
import { svelteRequestHandler } from "@/lib/api/svelte-route";

/**
 * Return OAuth device authorization CORS preflight headers.
 */
export const OPTIONS = svelteRequestHandler(deviceAuthorizationOptionsRoute);

/**
 * Start OAuth 2.0 device authorization.
 */
export const POST = svelteRequestHandler(deviceAuthorizationPostRoute);
