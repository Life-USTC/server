import { loadPublicBusPage } from "@/features/workspace/server/public-bus-page-load";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
  return loadPublicBusPage({
    locals: event.locals,
    request: event.request,
    url: event.url,
  });
};
