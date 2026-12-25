import { error } from "@sveltejs/kit";
import { eventDestinations } from "@/features/campus-map/server/locations";
import { loadYoungEventDetailPage } from "@/features/young/server/young-page-load";
import { updateSocialMetadata } from "@/lib/social-metadata";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
  const [data, layoutData] = await Promise.all([
    loadYoungEventDetailPage({
      locals: event.locals,
      request: event.request,
      url: event.url,
      youngId: event.params.youngId,
    }),
    event.parent(),
  ]);

  if (data.event == null) {
    error(404, data.copy.youngEvents.notFound);
  }

  return {
    ...data,
    locations: eventDestinations(data.event.location, data.event.places)
      .entries,
    socialMetadata: updateSocialMetadata(layoutData.socialMetadata, {
      description: data.copy.youngEvents.description,
      title: `${data.event.name} - Life@USTC`,
    }),
  };
};
