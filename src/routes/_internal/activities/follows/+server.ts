import { z } from "zod";
import {
  activityOccurrence,
  noticeActivityId,
} from "@/features/activities/lib/activity";
import { activityWatchStates } from "@/features/workspace/server/campus-watches";
import { matchesExpectedViewer } from "@/lib/api/expected-viewer";
import {
  privateSessionJson,
  rejectBearerOnSessionRoute,
} from "@/lib/api/internal-session-response";
import { readJsonBodyWithinLimit } from "@/lib/api/route-body-limit";
import type { RequestHandler } from "./$types";

const ids = z.array(z.string()).min(1).max(100);

export const POST: RequestHandler = async ({ locals, request }) => {
  const rejected = rejectBearerOnSessionRoute(request);
  if (rejected) return rejected;
  const owner = locals.authUser?.id;
  if (!owner) return privateSessionJson(null, { status: 401 });
  if (!matchesExpectedViewer(request, owner))
    return privateSessionJson(null, { status: 409 });

  const raw = await readJsonBodyWithinLimit(request, 12 * 1024).catch(
    () => null,
  );
  const parsed = ids.safeParse(raw);
  if (!parsed.success) return privateSessionJson(null, { status: 400 });
  const occurrences = [...new Set(parsed.data)].map(activityOccurrence);
  if (!occurrences.every((item) => item !== null))
    return privateSessionJson(null, { status: 400 });
  return privateSessionJson(
    (await activityWatchStates(owner, occurrences)).map(
      ({ occurrence, watch }) => ({
        activityId: noticeActivityId(occurrence),
        watch,
      }),
    ),
  );
};
