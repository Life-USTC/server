import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { putHomeworkCompletionsRoute } from "@/lib/api/routes/homework-completion";

export const PUT = observedSvelteRoute(putHomeworkCompletionsRoute);
