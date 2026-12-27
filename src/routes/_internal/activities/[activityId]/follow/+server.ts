import { activityOccurrence } from "@/features/activities/lib/activity";
import {
  activityWatchChange,
  activityWatchState,
  updateWatch,
} from "@/features/workspace/server/campus-watches";
import { ReminderError } from "@/features/workspace/server/reminder-settings";
import { matchesExpectedViewer } from "@/lib/api/expected-viewer";
import {
  privateSessionJson,
  rejectBearerOnSessionRoute,
} from "@/lib/api/internal-session-response";
import { readJsonBodyWithinLimit } from "@/lib/api/route-body-limit";
import { getViewerAuthDataForUserId } from "@/lib/auth/viewer-context";
import { checkUserMutationRateLimit } from "@/lib/security/user-mutation-rate-limit";
import type { RequestHandler } from "./$types";

const follow: RequestHandler = async ({ locals, params, request, url }) => {
  const rejected = rejectBearerOnSessionRoute(request);
  if (rejected) return rejected;
  const owner = locals.authUser?.id;
  if (!owner) return privateSessionJson(null, { status: 401 });
  if (!matchesExpectedViewer(request, owner))
    return privateSessionJson(null, { status: 409 });
  const occurrence = activityOccurrence(params.activityId);
  if (!occurrence) return privateSessionJson(null, { status: 404 });

  if (request.method === "PUT") {
    const body = await readJsonBodyWithinLimit(request, 1024).catch(() => null);
    const change = activityWatchChange.safeParse(body);
    if (!change.success) return privateSessionJson(null, { status: 400 });
    const viewer = await getViewerAuthDataForUserId(owner);
    if (!viewer || viewer.suspension)
      return privateSessionJson(null, { status: 403 });
    const limit = await checkUserMutationRateLimit({
      userId: owner,
      host: url.host,
      action: "campus.watch:write",
    });
    if (!limit.allowed) return privateSessionJson(null, { status: 429 });
    try {
      await updateWatch(
        owner,
        { ...change.data, occurrence },
        "notice-activity",
      );
    } catch (error) {
      if (error instanceof ReminderError)
        return privateSessionJson(null, { status: error.status });
      throw error;
    }
  }
  const state = await activityWatchState(owner, occurrence);
  return state
    ? privateSessionJson(state)
    : privateSessionJson(null, { status: 404 });
};

export const GET = follow;
export const PUT = follow;
