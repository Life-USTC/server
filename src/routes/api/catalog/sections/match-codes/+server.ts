import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { postSectionMatchCodesRoute } from "@/lib/api/routes/academic-section-routes";

export const POST = observedSvelteRoute(postSectionMatchCodesRoute);
