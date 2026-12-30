import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getMetadataRoute } from "@/lib/api/routes/academic-metadata-routes";

export const GET = observedSvelteRoute(getMetadataRoute);
