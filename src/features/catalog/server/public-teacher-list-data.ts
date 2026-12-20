import {
  catalogTableFilterValues,
  normalizeCatalogListQuery,
} from "@/features/catalog/lib/catalog-list-query";
import { CATALOG_PAGE_SIZE } from "@/features/catalog/server/catalog-page-constants";
import { getTeacherListFilterOptions } from "@/features/catalog/server/public-catalog-filter-options";
import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";
import { getMessages } from "@/i18n/messages.server";
import { parsePositivePage } from "@/lib/load-data-utils";
import { directoryRead, directoryTeachers } from "./directory-read";
import { sourceSectionLabels } from "./section-filter-labels";

export async function getTeacherListPage(
  url: URL,
  locale: AppLocale = DEFAULT_LOCALE,
  owner?: string,
) {
  const searchParams = normalizeCatalogListQuery(
    "/catalog/teachers",
    url.searchParams,
  );
  const messages = getMessages(locale);
  const [result, filterOptions, sourceLabels] = await Promise.all([
    directoryRead(owner, () => getTeacherTablePage(searchParams, locale)),
    getTeacherListFilterOptions(locale, url.origin),
    sourceSectionLabels(searchParams, locale, url.origin),
  ]);
  return {
    ...result,
    filterOptions,
    sourceLabels,
    labels: {
      common: messages.common,
      teachers: messages.teachers,
    },
  };
}

async function getTeacherTablePage(
  searchParams: URLSearchParams,
  locale: AppLocale = DEFAULT_LOCALE,
) {
  const page = parsePositivePage(searchParams.get("page"));
  const filters = catalogTableFilterValues("/catalog/teachers", searchParams);
  const result = await directoryTeachers({
    filters,
    locale,
    pagination: { page, pageSize: CATALOG_PAGE_SIZE },
  });
  return { ...result, filters };
}
