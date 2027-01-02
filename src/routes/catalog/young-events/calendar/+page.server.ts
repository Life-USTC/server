import { loadYoungCalendarPage } from "@/features/young/server/young-page-load";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
  const [data, layoutData] = await Promise.all([
    loadYoungCalendarPage({
      locals: event.locals,
      request: event.request,
      url: event.url,
    }),
    event.parent(),
  ]);

  return {
    ...data,
    socialMetadata: {
      ...layoutData.socialMetadata,
      canonicalUrl: new URL(
        "/activities/calendar",
        layoutData.socialMetadata.canonicalUrl,
      ).href,
      description: data.copy.youngEvents.calendarDescription,
      title: `${data.copy.youngEvents.calendarTitle} - Life@USTC`,
    },
  };
};
