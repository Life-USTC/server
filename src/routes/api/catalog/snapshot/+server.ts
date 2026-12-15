import { getCatalogSnapshotRoute } from "@/lib/api/routes/academic-metadata-routes";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";

export const GET = svelteRequestHandler(
  observedApiRoute(getCatalogSnapshotRoute),
);
