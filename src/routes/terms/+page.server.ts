import { getLegalPageContent } from "@/features/legal/server/legal-content";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals }) => {
  const content = getLegalPageContent(locals.locale, "terms");
  return {
    content: content,
  };
};
