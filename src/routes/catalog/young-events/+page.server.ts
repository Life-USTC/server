import { loadPersonalDirectory } from "@/features/saved-items/server/directory-page";
import { loadYoungEventsPage } from "@/features/young/server/young-page-load";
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
        "event",
      ),
    };
  const data = await loadYoungEventsPage({
    locals: event.locals,
    request: event.request,
    url: event.url,
  });

  return {
    selection: null,
    ...data,
  };
};
