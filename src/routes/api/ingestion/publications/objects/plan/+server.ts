import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { postPublicationObjectPlanRoute } from "@/lib/api/routes/publication-ingestion-routes";

/**
 * Plan content-addressed publication object uploads.
 */
export const POST = observedSvelteRoute(postPublicationObjectPlanRoute);
