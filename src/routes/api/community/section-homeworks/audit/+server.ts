import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getHomeworkAuditRoute } from "@/lib/api/routes/homework-audit-read-route";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = observedSvelteRoute(getHomeworkAuditRoute);
