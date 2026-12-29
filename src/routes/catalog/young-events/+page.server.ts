import { loadPersonalDirectory } from "@/features/saved-items/server/directory-page";
import { loadYoungEventsPage } from "@/features/young/server/young-page-load";
import { getMessages } from "@/i18n/messages.server";
import { directoryViewer } from "@/lib/navigation/directory-viewer.server";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
  const directoryOwner = directoryViewer(event);
  const { shell } = getMessages(event.locals.locale);
  const activityPath =
    event.url.pathname === "/activities" ||
    event.url.pathname.startsWith("/activities/");
  const metadata = event.parent().then(({ socialMetadata }) => ({
    ...socialMetadata,
    canonicalUrl: new URL(
      activityPath ? "/activities" : "/catalog/young-events",
      socialMetadata.canonicalUrl,
    ).href,
    ...(activityPath
      ? {
          description: shell.hub.descriptions.youngEvents,
          title: `${directoryOwner ? shell.destinations.activityFavorites : shell.destinations.youngEvents} - Life@USTC`,
        }
      : {}),
  }));
  if (directoryOwner)
    return {
      directoryOwner,
      selection: await loadPersonalDirectory(
        event.url,
        directoryOwner,
        event.locals.locale,
        "event",
      ),
      socialMetadata: await metadata,
    };
  const data = await loadYoungEventsPage({
    locals: event.locals,
    request: event.request,
    url: event.url,
    view: activityPath ? "single" : undefined,
  });

  return {
    selection: null,
    ...data,
    socialMetadata: await metadata,
  };
};
