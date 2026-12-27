import { isRecord } from "@/lib/is-record";
import {
  classifyFeatureError,
  type FeatureOperationResult,
  observeFeatureOperation,
} from "@/lib/metrics/feature-operation";

import { getMcpFeatureOperation } from "./tool-scopes";

export function classifyMcpFeatureResult(
  value: unknown,
): FeatureOperationResult {
  if (!isRecord(value)) return { outcome: "unknown", errorClass: "unknown" };
  const payload = value.structuredContent;
  if (!isRecord(payload)) return { outcome: "unknown", errorClass: "unknown" };
  if (payload.success === false) {
    if (
      payload.found === false ||
      payload.error === "not_found" ||
      payload.error === "target_not_found" ||
      payload.error === "parent_not_found"
    ) {
      return { outcome: "rejected", errorClass: "not_found" };
    }
    if (payload.error === "forbidden" || payload.error === "suspended") {
      return { outcome: "rejected", errorClass: "forbidden" };
    }
    if (
      typeof payload.error === "string" &&
      payload.error.startsWith("invalid_")
    ) {
      return { outcome: "rejected", errorClass: "invalid_input" };
    }
    return { outcome: "rejected", errorClass: "unknown" };
  }
  if (value.isError === true || payload.success !== true)
    return { outcome: "unknown", errorClass: "unknown" };
  // An import with unmatched codes is not a completely successful batch.
  if (
    Array.isArray(payload.unmatchedCodes) &&
    payload.unmatchedCodes.length > 0
  )
    return { outcome: "unknown", errorClass: "unknown" };
  return { outcome: "success", errorClass: "none" };
}

export function observeMcpFeature<T>(
  name: string,
  args: unknown,
  extra: unknown,
  run: () => T | Promise<T>,
  outputValidationFailed?: () => boolean,
) {
  const mapped = getMcpFeatureOperation(name);
  if (!mapped) return run();
  const operation =
    mapped.operation === "search" &&
    name !== "catalog_bus_route_search" &&
    !(isRecord(args) && typeof args.search === "string" && args.search.trim())
      ? "list"
      : mapped.operation;
  const authInfo =
    isRecord(extra) && isRecord(extra.http) && isRecord(extra.http.authInfo)
      ? extra.http.authInfo
      : undefined;
  return observeFeatureOperation(
    {
      ...mapped,
      operation,
      protocol: "mcp",
      surface: "mcp",
      userId:
        authInfo &&
        isRecord(authInfo.extra) &&
        typeof authInfo.extra.userId === "string"
          ? authInfo.extra.userId
          : null,
      authMode: authInfo ? "oauth" : "anonymous",
    },
    run,
    classifyMcpFeatureResult,
    (error) =>
      outputValidationFailed?.()
        ? { outcome: "error", errorClass: "internal" }
        : classifyFeatureError(error),
  );
}
