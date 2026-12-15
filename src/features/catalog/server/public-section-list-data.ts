import {
  catalogTableFilterValues,
  normalizeCatalogListQuery,
} from "@/features/catalog/lib/catalog-list-query";
import { CATALOG_PAGE_SIZE } from "@/features/catalog/server/catalog-page-constants";
import { getSectionListFilterOptions } from "@/features/catalog/server/public-catalog-filter-options";
import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";
import { getMessages } from "@/i18n/messages.server";
import { parsePositivePage } from "@/lib/load-data-utils";
import { listSectionTableSummaries } from "./catalog-table-read-model";

export async function getSectionListPage(
  url: URL,
  locale: AppLocale = DEFAULT_LOCALE,
) {
  const searchParams = normalizeCatalogListQuery(
    "/catalog/sections",
    url.searchParams,
  );
  const messages = getMessages(locale);
  const [result, filterOptions] = await Promise.all([
    getSectionTablePage(searchParams, locale),
    getSectionListFilterOptions(locale, url.origin),
  ]);
  return {
    ...result,
    filterOptions,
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
  locale: AppLocale = DEFAULT_LOCALE,
) {
  const page = parsePositivePage(searchParams.get("page"));
  const filters = catalogTableFilterValues("/catalog/sections", searchParams);
  const result = await listSectionTableSummaries({
    filters,
    locale,
    pagination: { page, pageSize: CATALOG_PAGE_SIZE },
  });
  return { ...result, filters };
}
