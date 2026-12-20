import { redirect } from "@sveltejs/kit";
import { legacyCollectionHref } from "@/lib/navigation/directory";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ url }) =>
  redirect(308, legacyCollectionHref(url));
