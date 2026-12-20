import { redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ url }) => {
  redirect(
    308,
    url.pathname.replace(
      "/catalog/young-events/organizers",
      "/catalog/young-organizers",
    ) + url.search,
  );
};
