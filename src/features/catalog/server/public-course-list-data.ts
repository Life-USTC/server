import {
  catalogTableFilterValues,
  normalizeCatalogListQuery,
} from "@/features/catalog/lib/catalog-list-query";
import { CATALOG_PAGE_SIZE } from "@/features/catalog/server/catalog-page-constants";
import { getCourseListFilterOptions } from "@/features/catalog/server/public-catalog-filter-options";
import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";
import { getMessages } from "@/i18n/messages.server";
import { parsePositivePage } from "@/lib/load-data-utils";
import { listCourseTableSummaries } from "./catalog-table-read-model";
import { directoryRead } from "./directory-read";

export async function getCourseListPage(
  url: URL,
  locale: AppLocale = DEFAULT_LOCALE,
  owner?: string,
) {
  const searchParams = normalizeCatalogListQuery(
    "/catalog/courses",
    url.searchParams,
  );
  const messages = getMessages(locale);
  const [result, filterOptions] = await Promise.all([
    directoryRead(owner, () => getCourseTablePage(searchParams, locale)),
    getCourseListFilterOptions(locale, url.origin),
  ]);
  return {
    ...result,
    filterOptions,
    labels: {
      common: messages.common,
      courses: messages.courses,
    },
  };
}

async function getCourseTablePage(
  searchParams: URLSearchParams,
  locale: AppLocale = DEFAULT_LOCALE,
) {
  const page = parsePositivePage(searchParams.get("page"));
  const filters = catalogTableFilterValues("/catalog/courses", searchParams);
  const result = await listCourseTableSummaries({
    filters,
    locale,
    pagination: { page, pageSize: CATALOG_PAGE_SIZE },
  });
  return { ...result, filters };
}
