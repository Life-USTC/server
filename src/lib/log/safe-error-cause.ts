import type { DatabaseOperation } from "@/lib/metrics/analytics-engine";
import { ownData } from "@/lib/own-data";

type DatabaseFailure = {
  databaseOperation: DatabaseOperation;
  databaseIoObservedDurationMs: number;
};

// Attribute the actual exception, even when two reads run concurrently.
// Do not mutate errors, trust fields on them or retain them after logging.
const databaseFailures = new WeakMap<object, DatabaseFailure>();

export function recordDatabaseFailure(error: object, details: DatabaseFailure) {
  if (!databaseFailures.has(error)) databaseFailures.set(error, details);
}

/** Fixed transport codes only: never log arbitrary error messages or properties. */
const TRANSPORT_ERROR_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ENOTFOUND",
  "EPIPE",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
  "UND_ERR_SOCKET",
]);
const CAUSE_ERROR_NAMES = new Set([
  "AbortError",
  "TimeoutError",
  "TypeError",
  "RangeError",
  "ReferenceError",
  "SyntaxError",
  "URIError",
  "DriverAdapterError",
  "PrismaClientInitializationError",
  "PrismaClientKnownRequestError",
  "PrismaClientRustPanicError",
  "PrismaClientUnknownRequestError",
  "PrismaClientValidationError",
]);

function knownName(value: object): string | undefined {
  let name = ownData(value, "name");
  // Built-in Error and DOMException names live on their prototypes/accessors.
  if (name === undefined && value instanceof DOMException) {
    try {
      name = Object.getOwnPropertyDescriptor(
        DOMException.prototype,
        "name",
      )?.get?.call(value);
    } catch {
      return undefined;
    }
  }
  if (name === undefined) {
    if (value instanceof TypeError) name = "TypeError";
    else if (value instanceof RangeError) name = "RangeError";
    else if (value instanceof ReferenceError) name = "ReferenceError";
    else if (value instanceof SyntaxError) name = "SyntaxError";
    else if (value instanceof URIError) name = "URIError";
  }
  if (name === "error") return "PostgresError";
  return typeof name === "string" && CAUSE_ERROR_NAMES.has(name)
    ? name
    : undefined;
}

/** Bounded, content-free hints; a missing hint does not identify the failure layer. */
export function getSafeErrorCauseDetails(error: unknown) {
  const details: Partial<DatabaseFailure> & {
    causeName?: string;
    transportCode?: string;
    transportFailure?: "connection_attempt_failed" | "query_read_timeout";
  } = {};
  const seen = new WeakSet<object>();
  let remaining = 16;
  const visit = (value: unknown, depth: number) => {
    if (
      remaining <= 0 ||
      depth > 5 ||
      !value ||
      typeof value !== "object" ||
      seen.has(value)
    )
      return;
    remaining -= 1;
    seen.add(value);
    const failure = databaseFailures.get(value);
    if (failure && !details.databaseOperation) {
      details.databaseOperation = failure.databaseOperation;
      details.databaseIoObservedDurationMs =
        failure.databaseIoObservedDurationMs;
    }
    const code = ownData(value, "code");
    if (typeof code === "string" && TRANSPORT_ERROR_CODES.has(code))
      details.transportCode ??= code;
    // workerd and pg can omit the code. The exact messages identify a failed
    // operation without revealing the target or guessing why it failed.
    if (value instanceof Error) {
      const message = ownData(value, "message");
      if (message === "connection attempt failed")
        details.transportFailure = "connection_attempt_failed";
      else if (message === "Query read timeout")
        details.transportFailure ??= "query_read_timeout";
    }
    if (depth > 0) details.causeName ??= knownName(value);
    visit(ownData(value, "cause"), depth + 1);
    const errors = ownData(value, "errors");
    if (Array.isArray(errors)) {
      for (
        let index = 0;
        index < Math.min(errors.length, 8) && remaining > 0;
        index++
      ) {
        visit(ownData(errors, String(index)), depth + 1);
      }
    }
  };
  try {
    visit(error, 0);
  } catch {
    // Revoked/hostile proxies cannot replace the original application error.
  }
  return details;
}
