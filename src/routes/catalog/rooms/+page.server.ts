import { getRoomMapDirectory } from "@/features/rooms/server/room-map-directory";
import { getMessages } from "@/i18n/messages.server";
import { updateSocialMetadata } from "@/lib/social-metadata";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, parent, url }) => {
  const initialRoom = url.searchParams.get("room")?.trim() ?? "";
  const [layoutData, directory] = await Promise.all([
    parent(),
    getRoomMapDirectory(locals.locale, initialRoom),
  ]);
  const copy = getMessages(locals.locale).roomMap;
  return {
    ...directory,
    copy,
    initialRoom,
    socialMetadata: updateSocialMetadata(layoutData.socialMetadata, {
      description: copy.subtitle,
      title: `${copy.title} - Life@USTC`,
    }),
  };
};
