import type { RequestHandler } from "@sveltejs/kit";
import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getYoungWorkspaceRoute } from "@/lib/api/routes/young-workspace-routes";
export const GET: RequestHandler = observedSvelteRoute((request) =>
  getYoungWorkspaceRoute(request, "notifications"),
);
