import { loadPersonalDirectory } from "@/features/saved-items/server/directory-page";
import { loadYoungOrganizersPage } from "@/features/young/server/young-page-load";
import { directoryViewer } from "@/lib/navigation/directory-viewer.server";
import { updateSocialMetadata } from "@/lib/social-metadata";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
  const directoryOwner = directoryViewer(event);
  if (directoryOwner)
    return {
      directoryOwner,
      selection: await loadPersonalDirectory(
        event.url,
        directoryOwner,
        event.locals.locale,
        "organizer",
      ),
    };
  const [data, layoutData] = await Promise.all([
    loadYoungOrganizersPage({
      locals: event.locals,
      request: event.request,
      url: event.url,
    }),
    event.parent(),
  ]);

  return {
    selection: null,
    ...data,
    socialMetadata: updateSocialMetadata(layoutData.socialMetadata, {
      description: data.copy.youngEvents.organizersDescription,
      title: `${data.copy.youngEvents.organizersTitle} - Life@USTC`,
    }),
  };
};
