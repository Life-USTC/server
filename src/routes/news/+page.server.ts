import { loadPublicationListPage } from "@/features/publications/server/publication-page-load";
import { loadPersonalDirectory } from "@/features/saved-items/server/directory-page";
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
        "publication",
      ),
    };
  const [layoutData, data] = await Promise.all([
    event.parent(),
    loadPublicationListPage(event.url, event.locals.locale),
  ]);
  return {
    selection: null,
    ...data,
    socialMetadata: updateSocialMetadata(layoutData.socialMetadata, {
      description: data.copy.pageDescription,
      title: `${data.copy.pageTitle} - Life@USTC`,
    }),
  };
};
