import { CATALOG_SEARCH_MAX_LENGTH } from "@/features/catalog/lib/catalog-list-query";
import { getRoomMapDirectory } from "@/features/rooms/server/room-map-directory";
import { loadPersonalDirectory } from "@/features/saved-items/server/directory-page";
import { getMessages } from "@/i18n/messages.server";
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
        "room",
      ),
    };
  const { locals, parent, url } = event;
  const initialRoom = url.searchParams.get("room")?.trim() ?? "";
  const search = initialRoom
    ? ""
    : (url.searchParams
        .get("search")
        ?.trim()
        .slice(0, CATALOG_SEARCH_MAX_LENGTH) ?? "");
  const [layoutData, directory] = await Promise.all([
    parent(),
    getRoomMapDirectory(locals.locale, initialRoom, search),
  ]);
  const copy = getMessages(locals.locale).roomMap;
  return {
    selection: null,
    ...directory,
    copy,
    initialRoom,
    search,
    socialMetadata: updateSocialMetadata(layoutData.socialMetadata, {
      description: copy.subtitle,
      title: `${copy.title} - Life@USTC`,
    }),
  };
};
