import type { Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { getPrisma } from "@/lib/db/prisma";
import { hasAdvancedCatalogFilters } from "../lib/catalog-advanced-filters";
import {
  paginatedSectionCatalogQuery,
  paginatedSectionSummaryQuery,
} from "./academic-paginated-queries";
import {
  sectionCatalogInclude,
  sectionSummarySelect,
} from "./academic-query-includes";
import { toSectionSummaryDto } from "./academic-summary-dto-mappers";
import { readAdvancedCatalogPage } from "./catalog-advanced-read";
import { cachedCatalogListRead } from "./catalog-list-cache";
import {
  buildSectionListQuery,
  type SectionListFilters,
} from "./course-section-query-filters";

export const SECTION_SUMMARY_DEFAULT_ORDER_BY = [
  { semester: { jwId: "desc" } },
  { jwId: "asc" },
] satisfies Prisma.SectionOrderByWithRelationInput[];

export async function listSectionSummaries({
  filters,
  locale = DEFAULT_LOCALE,
  pagination,
}: {
  filters: SectionListFilters;
  locale?: AppLocale;
  pagination: {
    page: number;
    pageSize: number;
  };
}) {
  return cachedCatalogListRead({
    filters,
    kind: "sections",
    locale,
    pagination,
    shape: "summary",
    load: async () => {
      if (hasAdvancedCatalogFilters("sections", filters))
        return readAdvancedCatalogPage(
          "sections",
          { filters, locale, pagination },
          async (ids) =>
            (
              await getPrisma(locale).section.findMany({
                where: { id: { in: ids } },
                select: sectionSummarySelect,
              })
            ).map((row) => toSectionSummaryDto(row, locale)),
        );
      const { where, orderBy } = buildSectionListQuery(filters);
      return paginatedSectionSummaryQuery(
        pagination.page,
        pagination.pageSize,
        where,
        orderBy ? [orderBy, { jwId: "asc" }] : SECTION_SUMMARY_DEFAULT_ORDER_BY,
        locale,
      );
    },
  });
}

export async function listSections({
  filters,
  locale = DEFAULT_LOCALE,
  pagination,
}: {
  filters: SectionListFilters;
  locale?: AppLocale;
  pagination: {
    page: number;
    pageSize: number;
  };
}) {
  return cachedCatalogListRead({
    filters,
    kind: "sections",
    locale,
    pagination,
    shape: "catalog",
    load: async () => {
      if (hasAdvancedCatalogFilters("sections", filters))
        return readAdvancedCatalogPage(
          "sections",
          { filters, locale, pagination },
          (ids) =>
            getPrisma(locale).section.findMany({
              where: { id: { in: ids } },
              include: sectionCatalogInclude,
            }),
        );
      const { where, orderBy } = buildSectionListQuery(filters);
      return paginatedSectionCatalogQuery(
        pagination.page,
        pagination.pageSize,
        where,
        orderBy ? [orderBy, { jwId: "asc" }] : SECTION_SUMMARY_DEFAULT_ORDER_BY,
        locale,
      );
    },
  });
}
