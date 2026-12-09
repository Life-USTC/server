import { servePrometheusMetrics } from "@/features/admin/server/prometheus-metrics";
import { usesCloudflareObservability } from "@/lib/metrics/account-activity-producer";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ request }) => {
  if (usesCloudflareObservability()) return new Response(null, { status: 404 });
  return servePrometheusMetrics(request);
};
