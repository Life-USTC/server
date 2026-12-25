import { getOptionalTrimmedEnv } from "@/app-env";
import { getSafeErrorCauseDetails } from "@/lib/log/safe-error-cause";
import { getSafeErrorName } from "@/lib/log/safe-error-name";
import { ownData } from "@/lib/own-data";
import { formatShanghaiTimestamp } from "@/lib/time/shanghai-format";

export const LOG_LEVEL_ORDER = ["debug", "info", "warn", "error"] as const;
export type AppLogLevel = (typeof LOG_LEVEL_ORDER)[number];
export type AppLogContext = Record<string, unknown>;

const DEFAULT_LOG_LEVEL: AppLogLevel = "info";
const LOG_LEVEL_INDEX = Object.fromEntries(
  LOG_LEVEL_ORDER.map((level, index) => [level, index]),
) as Record<AppLogLevel, number>;

export function getRuntimeEnvironment() {
  return getOptionalTrimmedEnv("NODE_ENV") ?? "development";
}

export function isProductionEnvironment() {
  return getRuntimeEnvironment() === "production";
}

function parseConfiguredLogLevel(): AppLogLevel {
  const configured = getOptionalTrimmedEnv("LOG_LEVEL")?.toLowerCase();
  return configured && Object.hasOwn(LOG_LEVEL_INDEX, configured)
    ? (configured as AppLogLevel)
    : DEFAULT_LOG_LEVEL;
}

export function shouldLog(level: AppLogLevel): boolean {
  return LOG_LEVEL_INDEX[level] >= LOG_LEVEL_INDEX[parseConfiguredLogLevel()];
}

const PRISMA_ERROR_CODE_PATTERN = /^P\d{4}$/;
const SQLSTATE_CODE_PATTERN = /^[0-9A-Z]{5}$/;
const SAFE_DATABASE_CODE_KEYS = [
  "code",
  "driverCode",
  "originalCode",
  "sqlState",
  "sqlstate",
] as const;

type SafeDatabaseErrorDetails = {
  code?: string;
  prismaCode?: string;
  allocation?:
    | "shared_memory_resize"
    | "temporary_file_write"
    | "file_extension";
  transaction?:
    | {
        reason: "execution_timeout";
        operation: "query" | "commit" | "rollback";
        timeoutMs: number;
        elapsedMs: number;
      }
    | { reason: "startup_timeout" | "not_found" }
    | {
        reason: "already_committed" | "already_rolled_back";
        operation: "query" | "commit" | "rollback";
      };
};

// PostgreSQL reports ENOSPC as 53100 for several operations. Match only
// known English diagnostics. The file name, segment ID and size stay private.
function recordDatabaseCode(
  details: SafeDatabaseErrorDetails,
  code: string,
  source: unknown,
) {
  details.code = code;
  if (code !== "53100" || ownData(source, "code") !== code) return;

  const message = ownData(source, "message");
  if (typeof message !== "string" || message.length > 512) return;
  const kind = ownData(source, "kind");
  if (kind === "postgres") {
    if (
      ownData(source, "originalCode") !== code ||
      ownData(source, "originalMessage") !== message
    )
      return;
  } else if (kind !== undefined || ownData(source, "name") !== "error") return;

  if (
    /^could not resize shared memory segment "\/PostgreSQL\.\d+" to \d+ bytes: No space left on device$/.test(
      message,
    )
  ) {
    details.allocation = "shared_memory_resize";
  } else if (
    /^could not write to file "(?:base|pg_tblspc\/[^"\r\n]+)\/pgsql_tmp\/pgsql_tmp\d+\.\d+(?:\.fileset\/[^"\r\n]+)?": No space left on device$/.test(
      message,
    )
  ) {
    details.allocation = "temporary_file_write";
  } else if (
    /^could not extend file "[^"\r\n]+": No space left on device$/.test(message)
  ) {
    details.allocation = "file_extension";
  }
}

// Prisma 7 wraps PostgreSQL failures on both raw and model queries.
function collectPostgresAdapterCode(
  meta: unknown,
  details: SafeDatabaseErrorDetails,
) {
  const adapter = ownData(meta, "driverAdapterError");
  if (ownData(adapter, "name") !== "DriverAdapterError") return;
  const cause = ownData(adapter, "cause");
  if (ownData(cause, "kind") !== "postgres") return;
  const code = ownData(cause, "originalCode");
  if (
    typeof code === "string" &&
    SQLSTATE_CODE_PATTERN.test(code) &&
    code === ownData(cause, "code")
  )
    recordDatabaseCode(details, code, cause);
}

function readTransactionReason(
  error: object,
  meta: unknown,
): SafeDatabaseErrorDetails["transaction"] {
  const candidates = [ownData(meta, "error"), ownData(error, "message")];
  for (const candidate of candidates) {
    if (typeof candidate !== "string" || candidate.length > 512) continue;
    // Exact Prisma 7.10.1 TransactionManagerError templates only. A formatted
    // invocation, changed template or arbitrary text stays unclassified.
    const message = candidate.startsWith("Transaction API error: ")
      ? candidate.slice("Transaction API error: ".length)
      : candidate;
    if (message === "Unable to start a transaction in the given time.")
      return { reason: "startup_timeout" };
    if (
      message ===
      "Transaction not found. Transaction ID is invalid, refers to an old closed transaction Prisma doesn't have information about anymore, or was obtained before disconnecting."
    )
      return { reason: "not_found" };
    const closed =
      /^Transaction already closed: A (query|commit|rollback) cannot be executed on a (committed transaction|transaction that was rolled back)\.$/.exec(
        message,
      );
    if (closed && closed[0] === message) {
      const operation = closed[1];
      if (
        operation === "query" ||
        operation === "commit" ||
        operation === "rollback"
      )
        return {
          reason:
            closed[2] === "committed transaction"
              ? "already_committed"
              : "already_rolled_back",
          operation,
        };
    }
  }
  return undefined;
}

function readTransactionTimeout(
  meta: unknown,
): SafeDatabaseErrorDetails["transaction"] {
  const operation = ownData(meta, "operation");
  const timeoutMs = ownData(meta, "timeout");
  const elapsedMs = ownData(meta, "timeTaken");
  if (
    (operation !== "query" &&
      operation !== "commit" &&
      operation !== "rollback") ||
    typeof timeoutMs !== "number" ||
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 0 ||
    typeof elapsedMs !== "number" ||
    !Number.isSafeInteger(elapsedMs) ||
    elapsedMs < timeoutMs
  )
    return undefined;
  return { reason: "execution_timeout", operation, timeoutMs, elapsedMs };
}

function collectSafeDatabaseErrorDetails(
  error: unknown,
  details: SafeDatabaseErrorDetails,
  ancestors: WeakSet<object>,
  depth: number,
) {
  if (
    depth > 8 ||
    typeof error !== "object" ||
    error === null ||
    ancestors.has(error)
  ) {
    return;
  }

  ancestors.add(error);
  try {
    const outerCode = ownData(error, "code");
    const meta = ownData(error, "meta");
    // Structured execution metadata wins even when a wrapper had a textual
    // reason. Keep the first valid structured timeout across nested causes.
    if (
      outerCode === "P2028" &&
      details.transaction?.reason !== "execution_timeout"
    ) {
      const timeout = readTransactionTimeout(meta);
      if (timeout) details.transaction = timeout;
      else details.transaction ??= readTransactionReason(error, meta);
    }
    for (const key of SAFE_DATABASE_CODE_KEYS) {
      const code = ownData(error, key);
      if (typeof code !== "string" || !SQLSTATE_CODE_PATTERN.test(code))
        continue;
      if (PRISMA_ERROR_CODE_PATTERN.test(code)) {
        details.prismaCode ??= code;
      } else if (!details.code) {
        recordDatabaseCode(details, code, error);
      }
    }

    collectSafeDatabaseErrorDetails(meta, details, ancestors, depth + 1);
    collectSafeDatabaseErrorDetails(
      ownData(error, "cause"),
      details,
      ancestors,
      depth + 1,
    );
    if (!details.code && (outerCode === "P2010" || outerCode === "P2039")) {
      collectPostgresAdapterCode(meta, details);
    }
  } finally {
    ancestors.delete(error);
  }
}

export function getSafeDatabaseErrorDetails(
  error: unknown,
): SafeDatabaseErrorDetails {
  const details: SafeDatabaseErrorDetails = {};
  collectSafeDatabaseErrorDetails(error, details, new WeakSet(), 0);
  return details;
}

/**
 * Prisma `P####` codes and PostgreSQL SQLSTATE codes are stable, documented
 * identifiers with no request data in them, so they are safe to keep in
 * production where the message is not. Without the code a production
 * permission or constraint failure is undiagnosable.
 *
 * Walk `cause` / Prisma `meta` because driver-adapter failures often nest the
 * real SQLSTATE under the top-level Prisma wrapper.
 */
export function getSafeDatabaseErrorCode(error: unknown): string | undefined {
  const details = getSafeDatabaseErrorDetails(error);
  return details.code ?? details.prismaCode;
}

const SAFE_LOG_MAX_DEPTH = 12;
const SAFE_LOG_MAX_KEYS = 256;

function safeLogValue(
  value: unknown,
  ancestors: WeakSet<object>,
  depth: number,
): unknown {
  if (value === null) return null;
  if (typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "bigint") return "[BigInt]";
  if (typeof value === "undefined") return undefined;
  if (typeof value === "function") return "[Function]";
  if (typeof value === "symbol") return "[Symbol]";
  if (depth >= SAFE_LOG_MAX_DEPTH) return "[MaxDepth]";
  if (typeof value !== "object") return "[Unserializable]";
  if (ancestors.has(value)) return "[Circular]";

  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      const output = [] as unknown[];
      for (let index = 0; index < value.length; index += 1) {
        const descriptor = Object.getOwnPropertyDescriptor(
          value,
          String(index),
        );
        output.push(
          descriptor && "value" in descriptor
            ? safeLogValue(descriptor.value, ancestors, depth + 1)
            : "[Unserializable]",
        );
      }
      return output;
    }

    const output = Object.create(null) as Record<string, unknown>;
    for (const key of Object.keys(value).slice(0, SAFE_LOG_MAX_KEYS)) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !("value" in descriptor)) {
        output[key] = "[Unserializable]";
        continue;
      }
      output[key] = safeLogValue(descriptor.value, ancestors, depth + 1);
    }
    return output;
  } catch {
    return "[Unserializable]";
  } finally {
    ancestors.delete(value);
  }
}

export function safeJsonStringify(value: unknown, fallback: string) {
  try {
    const sanitized = safeLogValue(value, new WeakSet(), 0);
    const serialized = JSON.stringify(sanitized);
    return serialized === undefined ? fallback : serialized;
  } catch {
    return fallback;
  }
}

// Prefer a specific driver failure over the Prisma wrapper. A cancellation
// can be user-initiated and a write conflict alone cannot prove a deadlock.
function databaseFailure({
  code,
  prismaCode,
  transaction,
}: SafeDatabaseErrorDetails) {
  switch (code) {
    case "40P01":
      return "deadlock";
    case "40001":
      return "serialization_failure";
    case "55P03":
      return "lock_unavailable";
    case "57014":
      return "query_canceled";
    case "42501":
      return "permission_denied";
    case "53100":
      return "disk_full";
    case "53200":
      return "out_of_memory";
    case "53300":
      return "too_many_connections";
  }
  if (code?.startsWith("08")) return "connection";
  if (code?.startsWith("23")) return "constraint";
  if (transaction?.reason === "startup_timeout")
    return "transaction_start_timeout";
  if (transaction?.reason === "execution_timeout")
    return "transaction_execution_timeout";
  switch (prismaCode) {
    case "P1001":
    case "P1002":
    case "P1017":
      return "connection";
    case "P2024":
      return "pool_timeout";
    case "P2034":
      return "write_conflict_or_deadlock";
    case "P2002":
    case "P2003":
      return "constraint";
  }
}

export function serializeError(error: unknown) {
  if (error === undefined || error === null) return undefined;

  if (isProductionEnvironment()) {
    const details = getSafeDatabaseErrorDetails(error);
    const failure = databaseFailure(details);
    const name = (() => {
      try {
        return getSafeErrorName(error);
      } catch {
        return "UnknownError";
      }
    })();
    return {
      name,
      ...(failure ? { databaseFailure: failure } : {}),
      ...(details.code ? { code: details.code } : {}),
      ...(details.prismaCode ? { prismaCode: details.prismaCode } : {}),
      ...(details.allocation ? { allocation: details.allocation } : {}),
      ...(details.transaction ? { transaction: details.transaction } : {}),
      ...getSafeErrorCauseDetails(error),
    };
  }

  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      ...(error.stack ? { stack: error.stack } : {}),
    };
  }

  return { error };
}

export function getLogMethod(level: AppLogLevel) {
  if (level === "error") return console.error;
  if (level === "warn") return console.warn;
  if (level === "debug") return console.debug;
  return console.info;
}

export function baseLogPayload() {
  return {
    timestamp: formatShanghaiTimestamp(new Date()),
    environment: getRuntimeEnvironment(),
  };
}
