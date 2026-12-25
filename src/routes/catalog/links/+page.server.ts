import { loadPublicLinksPage } from "@/features/catalog-links/server/public-links-page-load";
import { directoryViewer } from "@/lib/navigation/directory-viewer.server";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
  const directoryOwner = directoryViewer(event);
  const data = await loadPublicLinksPage({
    locals: event.locals,
    request: event.request,
    url: event.url,
  });

  return {
    ...data,
    directoryOwner,
  };
};
