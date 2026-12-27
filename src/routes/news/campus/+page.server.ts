import { redirect } from "@sveltejs/kit";
import { timelineHref } from "@/features/agent/lib/timeline";
import { parseTimeline, timeline } from "@/features/agent/server/timeline";
import { getMessages } from "@/i18n/messages.server";
import { recordPublicDataDeadline } from "@/lib/cache/public-data-freshness";
import { prisma } from "@/lib/db/prisma";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, url }) => {
  const filters = parseTimeline(url.searchParams);
  if (url.pathname === "/news/campus") redirect(308, timelineHref(filters));
  const result = await timeline(prisma, filters);
  if (result.items.some((item) => item.youngId))
    recordPublicDataDeadline(Date.now());
  return {
    copy: getMessages(locals.locale).campusUpdates,
    filters,
    ...result,
  };
};
