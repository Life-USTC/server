import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getSemestersRoute } from "@/lib/api/routes/academic-metadata-routes";

export const GET = observedSvelteRoute(getSemestersRoute);
