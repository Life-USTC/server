import { tokenGetRoute, tokenPostRoute } from "@/lib/api/routes/auth-token";
import { svelteRequestHandler } from "@/lib/api/svelte-route";

/**
 * Exchange OAuth 2.0 authorization/device/refresh grants for tokens.
 */
export const POST = svelteRequestHandler(tokenPostRoute);

/**
 * Return method guidance for OAuth token clients.
 */
export const GET = svelteRequestHandler(tokenGetRoute);
