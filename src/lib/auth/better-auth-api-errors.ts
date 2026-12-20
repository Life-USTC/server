import { createLogger, type Logger } from "@better-auth/core/env";
import { isDevelopment } from "@/lib/auth/auth-config";
import { logAppEvent } from "@/lib/log/app-logger";
import { isOAuthDebugLogging, logOAuthDebug } from "@/lib/log/oauth-debug";
import { getSafeErrorName } from "@/lib/log/safe-error-name";
import { ownData } from "@/lib/own-data";

const defaultLogger = createLogger();

// Better Auth logs StateError before redirecting. The redirect collapses
// distinct causes into state_mismatch and the error can contain the raw state.
function stateFailureReason(error: unknown, message?: string) {
  if (message === "State not found") return "state_missing";
  const code = ownData(error, "code") ?? ownData(error, "error");
  if (code === "state_not_found") return "state_missing";
  if (code === "state_security_mismatch") return "state_unbound";
  if (code === "state_invalid") return "state_invalid";
  if (code === "state_mismatch") {
    if (typeof ownData(ownData(error, "details"), "expiresAt") === "number") {
      return "state_expired";
    }
    // Missing verification also covers already-consumed or cleaned-up rows.
    // An unfamiliar provider version must not turn these into replay claims.
    return ownData(error, "message") ===
      "State mismatch: verification not found"
      ? "verification_missing"
      : "state_mismatch";
  }
  return message === "Failed to parse state" ? "state_parse_error" : undefined;
}

export const betterAuthLogger = {
  log(level, message, ...args: unknown[]) {
    const reason = stateFailureReason(args[0], message);
    if (!reason) return defaultLogger[level](message, ...args);
    logAppEvent(level, "OAuth callback state rejected", {
      source: "auth",
      event: "oauth.callback.state_rejected",
      reason,
    });
  },
} satisfies Logger;

function oauthApiErrorEventKey(error: unknown): string {
  if (stateFailureReason(error)) return "oauth.callback.state_mismatch";
  const code = ownData(error, "code") ?? ownData(error, "error");
  if (code === "invalid_grant") return "oauth.token.invalid_grant";
  if (code === "invalid_request") return "oauth.token.invalid_request";
  return "better-auth.api-error";
}

export const betterAuthApiErrorHandler = {
  onError(error: unknown) {
    const event = oauthApiErrorEventKey(error);
    if (isDevelopment()) {
      logAppEvent(
        "error",
        "Better Auth API error",
        { source: "auth", event },
        event === "oauth.callback.state_mismatch" ? undefined : error,
      );
    }
    if (isOAuthDebugLogging()) {
      logOAuthDebug(event, undefined, {
        errorName: getSafeErrorName(error),
      });
    }
  },
};
