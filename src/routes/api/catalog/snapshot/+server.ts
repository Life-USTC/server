import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getCatalogSnapshotRoute } from "@/lib/api/routes/academic-metadata-routes";

export const GET = observedSvelteRoute(getCatalogSnapshotRoute);
