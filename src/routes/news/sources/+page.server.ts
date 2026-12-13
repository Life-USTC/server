import { getPublicationPageCopy } from "@/features/publications/server/publication-page-copy";
import { listPublicationSourceDirectory } from "@/features/publications/server/publication-source-directory-service";
import { getMessages } from "@/i18n/messages.server";
import { updateSocialMetadata } from "@/lib/social-metadata";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
  const [layoutData, directory] = await Promise.all([
    event.parent(),
    listPublicationSourceDirectory(),
  ]);
  const copy = getPublicationPageCopy(event.locals.locale);
  const common = getMessages(event.locals.locale).common;

  return {
    directory,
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
