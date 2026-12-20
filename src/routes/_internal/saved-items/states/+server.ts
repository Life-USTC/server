import { z } from "zod";
import { directoryStates } from "@/features/saved-items/server/saved-items";
import { savedTarget } from "@/features/saved-items/server/schema";
import { matchesExpectedViewer } from "@/lib/api/expected-viewer";
import {
  privateSessionJson,
  rejectBearerOnSessionRoute,
} from "@/lib/api/internal-session-response";
import { readJsonBodyWithinLimit } from "@/lib/api/route-body-limit";
import type { RequestHandler } from "./$types";

const targets = z.array(savedTarget).min(1).max(100);

export const POST: RequestHandler = async ({ locals, request }) => {
  const rejected = rejectBearerOnSessionRoute(request);
  if (rejected) return rejected;
  const owner = locals.authUser?.id;
  if (!owner) return privateSessionJson(null, { status: 401 });
  if (!matchesExpectedViewer(request, owner))
    return privateSessionJson(null, { status: 409 });
  const body = await readJsonBodyWithinLimit(request, 96 * 1024).catch(
    () => null,
  );
  const input = targets.safeParse(body);
  if (!input.success) return privateSessionJson(null, { status: 400 });
  try {
    return privateSessionJson(await directoryStates(owner, input.data));
  } catch {
    return privateSessionJson(null, { status: 500 });
  }
};
