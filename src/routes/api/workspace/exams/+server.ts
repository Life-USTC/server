import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getSubscribedExamsRoute } from "@/lib/api/routes/subscribed-exam-routes";

export const GET = observedSvelteRoute(getSubscribedExamsRoute);
