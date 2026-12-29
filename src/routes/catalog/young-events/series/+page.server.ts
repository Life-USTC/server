import { loadYoungEventsPage } from "@/features/young/server/young-page-load";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
  const [data, parent] = await Promise.all([
    loadYoungEventsPage({
      locals: event.locals,
      request: event.request,
      url: event.url,
      view: "series",
    }),
    event.parent(),
  ]);
  return {
    selection: null,
    ...data,
    socialMetadata: {
      ...parent.socialMetadata,
      canonicalUrl: new URL(
        "/activities/series",
        parent.socialMetadata.canonicalUrl,
      ).href,
      title: `系列活动 - Life@USTC`,
    },
  };
};
