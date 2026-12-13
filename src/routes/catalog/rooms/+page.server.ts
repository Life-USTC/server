import { listRoomMapDirectory } from "@/features/rooms/server/room-map-directory";
import { getMessages } from "@/i18n/messages.server";
import { updateSocialMetadata } from "@/lib/social-metadata";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, parent, url }) => {
  const [layoutData, buildings] = await Promise.all([
    parent(),
    listRoomMapDirectory(locals.locale),
  ]);
  const copy = getMessages(locals.locale).roomMap;
  const initialRoom = url.searchParams.get("room")?.trim() ?? "";

  return {
    buildings,

    copy,
    initialRoom,
    socialMetadata: updateSocialMetadata(layoutData.socialMetadata, {
      description: copy.subtitle,
      title: `${copy.title} - Life@USTC`,
    }),
  };
};
