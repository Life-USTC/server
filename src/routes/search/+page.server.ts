import { loadPersonalDirectory } from "@/features/saved-items/server/directory-page";
import { directoryViewer } from "@/lib/navigation/directory-viewer.server";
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
      ),
    };
  const layoutData = await event.parent();
  return {
    selection: null,
    copy: layoutData.copy.globalSearch,
  };
};
