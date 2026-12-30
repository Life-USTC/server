import { AsyncLocalStorage } from "node:async_hooks";
import { runCloudflareTraceSpan } from "@/lib/adapters/cloudflare-runtime";
import { getApiRequestObservabilityRequestId } from "@/lib/log/api-observability-context";
import { logAppEvent } from "@/lib/log/app-logger";
import { isProductionEnvironment } from "@/lib/log/app-logger-core";
import { elapsedMs, monotonicNowMs } from "@/lib/log/observability-clock";
import { requestSampleHash } from "@/lib/log/request-log-sampling";
import {
  type WorkspaceRouteName,
  type WorkspaceRouteStage,
  type WorkspaceRouteStageAnalyticsInput,
  writeWorkspaceRouteStageAnalytics,
} from "@/lib/metrics/analytics-engine";

type WorkspaceRouteAttributionContext = {
  requestId: string | undefined;
  route: WorkspaceRouteName;
};

const workspaceRouteAttributionStorage =
  new AsyncLocalStorage<WorkspaceRouteAttributionContext>();

export function runWithWorkspaceRouteAttribution<T>(
  route: WorkspaceRouteName,
  request: Request,
  work: () => Promise<T>,
): Promise<T> {
  return workspaceRouteAttributionStorage.run(
    {
      route,
      requestId: getApiRequestObservabilityRequestId(request),
    },
    work,
  );
}

function recordStage<R extends WorkspaceRouteName>(
  input: WorkspaceRouteStageAnalyticsInput<R>,
  requestId: string | undefined,
) {
  writeWorkspaceRouteStageAnalytics(input);
  if (
    input.status === "success" &&
    input.ioObservedDurationMs < 1_000 &&
    requestId &&
    isProductionEnvironment() &&
    requestSampleHash(requestId) % 4 !== 0
  )
    return;

  logAppEvent(
    input.status === "error" ? "warn" : "info",
    "workspace.route.stage",
    {
      ...input,
      event: "workspace.route.stage",
      requestId,
      source: "api",
    },
  );
}

export function recordWorkspaceRouteDbContext(ioObservedDurationMs: number) {
  const attribution = workspaceRouteAttributionStorage.getStore();
  if (attribution)
    recordStage(
      {
        ioObservedDurationMs,
        route: attribution.route,
        stage: "db_context",
        status: "success",
      },
      attribution.requestId,
    );
}

export async function runWorkspaceRouteStage<R extends WorkspaceRouteName, T>(
  route: R,
  stage: WorkspaceRouteStage<NoInfer<R>>,
  input: { request?: Request },
  work: () => Promise<T>,
): Promise<T> {
  const requestId =
    workspaceRouteAttributionStorage.getStore()?.requestId ??
    (input.request && getApiRequestObservabilityRequestId(input.request));
  const startMs = monotonicNowMs();
  const name = route === "homeworks" ? "homeworks" : "subscriptions.current";
  let status: "error" | "success" = "error";
  try {
    const result = await runCloudflareTraceSpan(
      `workspace.${name}.${stage}`,
      {},
      work,
    );
    status = "success";
    return result;
  } finally {
    recordStage(
      { ioObservedDurationMs: elapsedMs(startMs), route, stage, status },
      requestId,
    );
  }
}
