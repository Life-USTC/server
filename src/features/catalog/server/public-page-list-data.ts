import {
  type CatalogListPath,
  normalizeCatalogListQuery,
} from "@/features/catalog/lib/catalog-list-query";
import type { SubscriptionsTabData } from "@/features/subscriptions/server/subscription-tab-read-model";
import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";
import { getMessages } from "@/i18n/messages.server";
import { parsePositivePage } from "@/lib/load-data-utils";
import { CATALOG_PAGE_SIZE } from "./catalog-page-constants";
import { listCourseTableSummaries } from "./catalog-table-read-model";
import {
  directoryRead,
  directorySections,
  directoryTeachers,
} from "./directory-read";
import {
  getCourseListFilterOptions,
  getSectionListFilterOptions,
  getTeacherListFilterOptions,
} from "./public-catalog-filter-options";
import {
  sectionReferences,
  sourceSectionLabels,
} from "./section-filter-labels";

function listPageInput(path: CatalogListPath, url: URL, locale: AppLocale) {
  const query = normalizeCatalogListQuery(path, url.searchParams);
  const { page, ...filters } = Object.fromEntries(query);
  return {
    query,
    input: {
      filters,
      locale,
      pagination: {
        page: parsePositivePage(page ?? null),
        pageSize: CATALOG_PAGE_SIZE,
      },
    },
  };
}

export async function getCourseListPage(
  url: URL,
  locale: AppLocale = DEFAULT_LOCALE,
  owner?: string,
) {
  const { input } = listPageInput("/catalog/courses", url, locale);
  const { common, courses } = getMessages(locale);
  const [result, filterOptions] = await Promise.all([
    directoryRead(owner, () => listCourseTableSummaries(input)),
    getCourseListFilterOptions(locale, url.origin),
  ]);
  return {
    ...result,
    filters: input.filters,
    filterOptions,
    labels: { common, courses },
  };
}

export async function getTeacherListPage(
  url: URL,
  locale: AppLocale = DEFAULT_LOCALE,
  owner?: string,
) {
  const { query, input } = listPageInput("/catalog/teachers", url, locale);
  const { common, teachers } = getMessages(locale);
  const [result, filterOptions, sourceLabels] = await Promise.all([
    directoryRead(owner, () => directoryTeachers(input)),
    getTeacherListFilterOptions(locale, url.origin),
    sourceSectionLabels(query, locale, url.origin),
  ]);
  return {
    ...result,
    filters: input.filters,
    filterOptions,
    sourceLabels,
    labels: { common, teachers },
  };
}

export async function getSectionListPage(
  url: URL,
  locale: AppLocale = DEFAULT_LOCALE,
  owner?: string,
  membership?: SubscriptionsTabData | null,
) {
  const { query, input } = listPageInput("/catalog/sections", url, locale);
  const { common, sections, sectionCredits, sectionDetail } =
    getMessages(locale);
  // Reuse the owner's membership snapshot, including historical sections.
  const kinds = input.filters.kind?.split(",");
  const joinedSectionIds =
    input.filters.list === "saved"
      ? (membership?.userId === owner
          ? (membership?.subscriptions ?? [])
          : []
        ).flatMap(({ sections }) =>
          sections
            .filter(({ kind }) => !kinds || kinds.includes(kind))
            .map(({ id }) => id),
        )
      : undefined;
  const [result, filterOptions, references] = await Promise.all([
    directoryRead(owner, () =>
      directorySections({ ...input, joinedSectionIds }),
    ),
    getSectionListFilterOptions(locale, url.origin),
    sectionReferences(query, locale),
  ]);
  return {
    ...result,
    filters: input.filters,
    filterOptions,
    references,
    labels: {
      common,
      sections: { ...sections, ...sectionCredits, close: sectionDetail.close },
    },
  };
}
