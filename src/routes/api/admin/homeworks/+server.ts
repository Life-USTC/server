import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getAdminHomeworksRoute } from "@/lib/api/routes/admin-moderation-list-routes";

export const GET = observedSvelteRoute(getAdminHomeworksRoute);
