import { SHELL_BOOTSTRAP_PATH } from "@/lib/navigation/internal-routes";
import { PUBLIC_NAVIGATION_REFRESH_HEADER } from "@/lib/shell/public-navigation-contract";
import { ACTIVITY_HEADER, type ClientActivity } from "./activity-header";

export type AccountActivity = ClientActivity | "qq_poll";

// These requests can run periodically or during startup on older native builds.
// The profile read is a foreground launch or account screen, so keep it eligible.
// Resolve the ambiguous case only after the server verifies the OAuth client.
const nativeSyncReads = new Set([
  "/api/workspace/overview/actionable",
  "/api/workspace/subscriptions/current",
]);

/** Classify usage only. No header or cookie can identify or authorize a user. */
export function requestActivity(
  request: Request,
): AccountActivity | "unmarked_sync" {
  const hint = request.headers.get(ACTIVITY_HEADER);
  if (
    hint === "development" ||
    /(?:^|;\s*)__Host-life-activity=development(?:;|$)/.test(
      request.headers.get("cookie") ?? "",
    )
  )
    return "development";

  const path = new URL(request.url).pathname.replace(/\/$/, "");
  if (path === "/api/workspace/notifications/qq") return "qq_poll";
  if (
    hint === "background" ||
    request.headers.get(PUBLIC_NAVIGATION_REFRESH_HEADER) === "1" ||
    (path === SHELL_BOOTSTRAP_PATH && hint !== "interactive")
  )
    return "background";

  if (
    request.method === "GET" &&
    hint !== "interactive" &&
    nativeSyncReads.has(path)
  )
    return "unmarked_sync";
  return "interactive";
}
