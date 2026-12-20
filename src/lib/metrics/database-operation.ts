import { elapsedMs, monotonicNowMs } from "@/lib/log/observability-clock";
import {
  type DatabaseOperation,
  writeDatabaseOperationAnalytics,
} from "./analytics-engine";

// Worker-observed time includes connection and lock waits. Emit no SQL,
// parameters, result values, request identifiers or exceptions.
export async function observeDatabaseOperation<T>(
  operation: DatabaseOperation,
  work: () => Promise<T>,
): Promise<T> {
  const start = monotonicNowMs();
  let outcome: "error" | "success" = "error";
  try {
    const result = await work();
    outcome = "success";
    return result;
  } finally {
    try {
      writeDatabaseOperationAnalytics({
        operation,
        outcome,
        ioObservedDurationMs: elapsedMs(start),
      });
    } catch {
      // Preserve both the result and the original failure if telemetry fails.
    }
  }
}
