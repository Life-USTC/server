import { error } from "@sveltejs/kit";
import {
  activityHref,
  activityOccurrence,
} from "@/features/activities/lib/activity";
import {
  catalogActivity,
  noticeActivity,
} from "@/features/activities/server/activity";
import { eventDestinations } from "@/features/campus-map/server/locations";
import { loadYoungEventDetailPage } from "@/features/young/server/young-page-load";
import { getMessages } from "@/i18n/messages.server";
import { recordPublicDataDeadline } from "@/lib/cache/public-data-freshness";
import { prisma } from "@/lib/db/prisma";
import { updateSocialMetadata } from "@/lib/social-metadata";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
  const { youngId: id } = event.params;
  const locale = event.locals.locale;
  const { youngEvents, campusUpdates } = getMessages(locale);
  const occurrence = activityOccurrence(id);
  const { socialMetadata } = await event.parent();
  const metadata = {
    ...socialMetadata,
    canonicalUrl: new URL(activityHref(id), socialMetadata.canonicalUrl).href,
  };
  if (occurrence) {
    const activity = await noticeActivity(prisma, occurrence);
    if (!activity) error(404, youngEvents.notFound);
    recordPublicDataDeadline(Date.now());
    return {
      activity,
      locale,
      event: null,
      copy: { youngEvents },
      campusUpdates,
      socialMetadata: updateSocialMetadata(metadata, {
        description: activity.summary || youngEvents.description,
        title: `${activity.title} - Life@USTC`,
      }),
    };
  }
  const data = await loadYoungEventDetailPage({
    locals: event.locals,
    request: event.request,
    url: event.url,
    youngId: id,
  });
  if (!data.event) error(404, youngEvents.notFound);
  return {
    ...data,
    event: data.event,
    activity: catalogActivity(data.event, data.publications),
    campusUpdates,
    locations: eventDestinations(data.event.location, data.event.places)
      .entries,
    socialMetadata: updateSocialMetadata(metadata, {
      description: data.copy.youngEvents.description,
      title: `${data.event.name} - Life@USTC`,
    }),
  };
};
