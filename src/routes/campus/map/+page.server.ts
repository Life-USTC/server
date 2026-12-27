import { getMessages } from "@/i18n/messages.server";
import type { PageServerLoad } from "./$types";
export const load: PageServerLoad = ({ locals }) => ({
  shellTemplate: "campus-map" as const,
  mapCopy: getMessages(locals.locale).campusMap,
});
