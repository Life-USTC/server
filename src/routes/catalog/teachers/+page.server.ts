import { getTeacherListPage } from "@/features/catalog/server/public-page-list-data";
import { directoryViewer } from "@/lib/navigation/directory-viewer.server";
import { updateSocialMetadata } from "@/lib/social-metadata";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, parent, url }) => {
  const directoryOwner = directoryViewer({ locals, url });
  const [data, layoutData] = await Promise.all([
    getTeacherListPage(url, locals.locale, directoryOwner),
    parent(),
  ]);

  return {
    ...data,
    directoryOwner,
    socialMetadata: updateSocialMetadata(layoutData.socialMetadata, {
      description: data.labels.teachers.subtitle,
      title: `${data.labels.common.teachers} - Life@USTC`,
    }),
  };
};
