import type { SectionListFilters } from "@/features/catalog/server/course-section-filter-types";
import { listSectionSummaries } from "@/features/catalog/server/course-section-queries";
import type { AppLocale } from "@/i18n/config";
export async function searchSectionsForMcpTool({
  page,
  limit,
  locale,
  ...filters
}: SectionListFilters & { page: number; limit: number; locale: AppLocale }) {
  return listSectionSummaries({
    filters,
    locale,
    pagination: { page, pageSize: limit },
  });
}
