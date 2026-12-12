import { createCimdClientDiscovery } from "@better-auth/cimd";
import { extendOAuthProvider } from "@better-auth/oauth-provider";
import type { BetterAuthPlugin } from "better-auth";
import { APIError, isAPIError } from "better-auth/api";
import { elapsedMs, monotonicNowMs } from "@/lib/log/observability-clock";
import { writeOAuthEventAnalytics } from "@/lib/metrics/analytics-engine";
import {
  allowCimdMetadataFetch,
  fetchCimdMetadataResource,
} from "./cimd-fetch-policy";

export function buildBetterAuthCimdPlugin() {
  const discovery = createCimdClientDiscovery({
    fetchClientMetadataResource: fetchCimdMetadataResource,
    isMetadataDocumentUrlAllowed: allowCimdMetadataFetch,
    metadataProfile: "mcp-2026-07-28",
  });
  return {
    id: "cimd",
    init(context) {
      extendOAuthProvider(context, {
        clientDiscovery: {
          ...discovery,
          async resolve(...args) {
            const startedAt = monotonicNowMs();
            try {
              return await discovery.resolve(...args);
            } catch (error) {
              // CIMD folds its fetch and body deadlines into invalid_client.
              if (
                isAPIError(error) &&
                error.body?.error === "invalid_client" &&
                typeof error.body.error_description === "string" &&
                /^Metadata document fetch timed out after \d+ms$/.test(
                  error.body.error_description,
                )
              ) {
                writeOAuthEventAnalytics({
                  event: "oauth.client_metadata.timeout",
                  ioObservedDurationMs: elapsedMs(startedAt),
                  path: "/oauth/client-metadata",
                  status: error.statusCode,
                  statusReason: "TimeoutError",
                });
              }
              // Invalid fetched registration metadata means the URL cannot
              // identify an admissible client at the authorization endpoint.
              if (
                error instanceof APIError &&
                error.body?.error === "invalid_client_metadata"
              ) {
                throw new APIError("BAD_REQUEST", {
                  ...error.body,
                  error: "invalid_client",
                });
              }
              throw error;
            }
          },
        },
      });
    },
  } satisfies BetterAuthPlugin;
}
