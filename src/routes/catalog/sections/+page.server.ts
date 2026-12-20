import { redirect } from "@sveltejs/kit";
import { getSectionListPage } from "@/features/catalog/server/public-page-list-data";
import { loadSignedWorkspacePage } from "@/features/workspace/server/workspace-page-load";
import { directoryHref } from "@/lib/navigation/directory";
import { directoryViewer } from "@/lib/navigation/directory-viewer.server";
import { updateSocialMetadata } from "@/lib/social-metadata";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({
  locals,
  parent,
  url,
  request,
}) => {
  const directoryOwner = directoryViewer({ locals, url });
  const [data, layoutData, joined] = await Promise.all([
    getSectionListPage(url, locals.locale, directoryOwner),
    parent(),
    directoryOwner && url.searchParams.get("list") === "joined"
      ? loadSignedWorkspacePage({
          locals,
          request,
          tab: "subscriptions",
          url,
          userId: directoryOwner,
        })
      : null,
  ]);

  if (
    (data.grouped || directoryOwner) &&
    data.pagination.page > data.pagination.totalPages
  )
    redirect(303, directoryHref(url, { page: data.pagination.totalPages }));
  return {
    ...data,
    joined,
    directoryOwner,
    socialMetadata: updateSocialMetadata(layoutData.socialMetadata, {
      description: data.labels.sections.subtitle,
      title: `${data.labels.common.sections} - Life@USTC`,
    }),
  };
};
