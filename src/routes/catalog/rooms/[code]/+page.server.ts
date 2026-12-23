import { error } from "@sveltejs/kit";
import { locate } from "@/features/campus-map/server/locations";
import { roomCodeSchema } from "@/features/rooms/server/room-map-schema";
import { getRoomMapForValidatedCode } from "@/features/rooms/server/room-map-service";
import { getMessages } from "@/i18n/messages.server";
import { updateSocialMetadata } from "@/lib/social-metadata";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, params, parent }) => {
  const parsed = roomCodeSchema.safeParse(params.code);
  if (!parsed.success) error(400);
  const map = await getRoomMapForValidatedCode(parsed.data);
  const copy = getMessages(locals.locale).roomMap;
  return {
    map,
    mapLink: locate(map.code, true)[0],
    rawRoom: params.code.trim(),
    copy,
    socialMetadata: updateSocialMetadata((await parent()).socialMetadata, {
      title: `${map.code} - Life@USTC`,
    }),
  };
};
