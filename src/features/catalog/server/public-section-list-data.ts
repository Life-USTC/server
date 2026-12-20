import {
  catalogTableFilterValues,
  normalizeCatalogListQuery,
} from "@/features/catalog/lib/catalog-list-query";
import { CATALOG_PAGE_SIZE } from "@/features/catalog/server/catalog-page-constants";
import { getSectionListFilterOptions } from "@/features/catalog/server/public-catalog-filter-options";
import type { SubscriptionsTabData } from "@/features/subscriptions/server/subscription-tab-read-model";
import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";
import { getMessages } from "@/i18n/messages.server";
import { parsePositivePage } from "@/lib/load-data-utils";
import { directoryRead, directorySections } from "./directory-read";
import { sectionReferences } from "./section-filter-labels";

export async function getSectionListPage(
  url: URL,
  locale: AppLocale = DEFAULT_LOCALE,
  owner?: string,
  membership?: SubscriptionsTabData | null,
) {
  const searchParams = normalizeCatalogListQuery(
    "/catalog/sections",
    url.searchParams,
  );
  const messages = getMessages(locale);
  const [result, filterOptions, references] = await Promise.all([
    directoryRead(owner, () =>
      getSectionTablePage(
        searchParams,
        locale,
        membership?.userId === owner ? membership : null,
      ),
    ),
    getSectionListFilterOptions(locale, url.origin),
    sectionReferences(searchParams, locale),
  ]);
  return {
    ...result,
    filterOptions,
    references,
    labels: {
      common: messages.common,
      sections: {
        ...messages.sections,
        ...messages.sectionCredits,
        close: messages.sectionDetail.close,
      },
    },
  };
}

async function getSectionTablePage(
  searchParams: URLSearchParams,
  locale: AppLocale,
  membership?: SubscriptionsTabData | null,
) {
  const page = parsePositivePage(searchParams.get("page"));
  const filters = catalogTableFilterValues("/catalog/sections", searchParams);
  // Reuse the same owner snapshot as the role controls, including historical
  // sections. Never accept the membership scope from the URL.
  const kinds = filters.kind?.split(",");
  const joinedSectionIds =
    filters.list === "joined"
      ? (membership?.subscriptions ?? []).flatMap(({ sections }) =>
          sections
            .filter(({ kind }) => !kinds || kinds.includes(kind))
            .map(({ id }) => id),
        )
      : undefined;
  const result = await directorySections({
    filters,
    joinedSectionIds,
    locale,
    pagination: { page, pageSize: CATALOG_PAGE_SIZE },
  });
  return { ...result, filters };
}
