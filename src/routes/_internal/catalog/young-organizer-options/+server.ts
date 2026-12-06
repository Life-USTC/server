import { getDemoYoungOrganizerOptions } from "@/features/demo/server/demo-young";
import { listYoungOrganizerOptions } from "@/features/young/server/young-organizer-service";
import { privateSessionJson } from "@/lib/api/internal-session-response";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ locals }) =>
  privateSessionJson(
    locals.demo
      ? getDemoYoungOrganizerOptions(locals.locale)
      : await listYoungOrganizerOptions(),
  );
