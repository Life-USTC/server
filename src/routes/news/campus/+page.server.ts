import { parseTimeline, timeline } from "@/features/agent/server/timeline";
import { getMessages } from "@/i18n/messages.server";
import { prisma } from "@/lib/db/prisma";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, url }) => {
  const filters = parseTimeline(url.searchParams);
  return {
    copy: getMessages(locals.locale).campusUpdates,
    filters,
    ...(await timeline(prisma, filters)),
  };
};
