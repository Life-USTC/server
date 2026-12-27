import { redirect } from "@sveltejs/kit";
import {
  canonicalPublicationListPath,
  publicationScene,
} from "@/features/publications/lib/publication-page-navigation";
import { getPublicationPageCopy } from "@/features/publications/server/publication-page-copy";
import { listPublicationSourceDirectory } from "@/features/publications/server/publication-source-directory-service";
import { getMessages } from "@/i18n/messages.server";
import { updateSocialMetadata } from "@/lib/social-metadata";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
  const canonical = canonicalPublicationListPath(event.url);
  if (canonical !== event.url.pathname + event.url.search)
    redirect(307, canonical);
  const publicationType = publicationScene(event.url.pathname) ?? "news";
  const [layoutData, directory] = await Promise.all([
    event.parent(),
    listPublicationSourceDirectory(publicationType),
  ]);
  const copy = getPublicationPageCopy(event.locals.locale, publicationType);
  const common = getMessages(event.locals.locale).common;

  return {
    directory,
    publicationType,
    newsExternalUnavailable: null,

    copy,
    tableFilterLabels: common.tableFilters,
    applyFiltersLabel: common.applyFilters,
    socialMetadata: updateSocialMetadata(layoutData.socialMetadata, {
      description: copy.sourcesPageDescription,
      title: `${copy.sourcesPageTitle} - Life@USTC`,
    }),
  };
};
