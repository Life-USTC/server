import { activityDirectoryCopy } from "@/features/activities/lib/directory-copy";
import { loadYoungEventsPage } from "@/features/young/server/young-page-load";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
  const [data, parent] = await Promise.all([
    loadYoungEventsPage({
      locals: event.locals,
      request: event.request,
      url: event.url,
      view: "long-term",
    }),
    event.parent(),
  ]);
  return {
    selection: null,
    ...data,
    socialMetadata: {
      ...parent.socialMetadata,
      canonicalUrl: new URL(
        "/activities/long-term",
        parent.socialMetadata.canonicalUrl,
      ).href,
      title: `${activityDirectoryCopy(data.locale).longTerm} - Life@USTC`,
    },
  };
};
