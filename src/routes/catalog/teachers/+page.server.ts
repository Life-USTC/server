import { getTeacherListPage } from "@/features/catalog/server/public-page-list-data";
import { directoryViewer } from "@/lib/navigation/directory-viewer.server";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, url }) => {
  const directoryOwner = directoryViewer({ locals, url });
  const data = await getTeacherListPage(url, locals.locale, directoryOwner);

  return {
    ...data,
    directoryOwner,
  };
};
