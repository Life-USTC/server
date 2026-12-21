import { elapsedMs, monotonicNowMs } from "@/lib/log/observability-clock";
import { recordDatabaseFailure } from "@/lib/log/safe-error-cause";
import {
  type DatabaseOperation,
  databaseOperations,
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
  let failure: unknown;
  try {
    const result = await work();
    outcome = "success";
    return result;
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    try {
      const ioObservedDurationMs = elapsedMs(start);
      if (
        typeof failure === "object" &&
        failure !== null &&
        databaseOperations.has(operation)
      ) {
        recordDatabaseFailure(failure, {
          databaseOperation: operation,
          databaseIoObservedDurationMs: ioObservedDurationMs,
        });
      }
      writeDatabaseOperationAnalytics({
        operation,
        outcome,
        ioObservedDurationMs,
      });
    } catch {
      // Preserve both the result and the original failure if telemetry fails.
    }
  }
}
