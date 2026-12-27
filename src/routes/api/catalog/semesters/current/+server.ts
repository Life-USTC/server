import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getCurrentSemesterRoute } from "@/lib/api/routes/academic-metadata-routes";

export const GET = observedSvelteRoute((_request) => getCurrentSemesterRoute());
