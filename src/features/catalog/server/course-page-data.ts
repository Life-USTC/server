import { PUBLIC_DETAIL_SECTION_PREVIEW_LIMIT } from "@/features/catalog/server/academic-query-includes";
import { cachedPublicDetailRuntimeData } from "@/features/catalog/server/catalog-detail-runtime-cache";
import type { AppLocale } from "@/i18n/config";
import { runCloudflareTraceSpan } from "@/lib/ports/runtime";
import { isCoursePageCore } from "./catalog-detail-cache-validation";
import {
  queryCoursePageCore,
  toCoursePageCore,
} from "./course-page-core-query";

const COURSE_PAGE_CORE_CACHE_SHAPE = "page-core-v4";

/**
 * Loads the immutable public course core. Viewer, description, and comments
 * are assembled by catalog-detail-page-server outside this cache boundary.
 */
export async function getCoursePage(
  jwId: number,
  locale: AppLocale = "zh-cn",
  sectionsPage = 1,
) {
  const sectionOffset =
    (sectionsPage - 1) * PUBLIC_DETAIL_SECTION_PREVIEW_LIMIT;
  return cachedPublicDetailRuntimeData({
    cacheInKv: false,
    id: jwId,
    kind: "course",
    locale,
    shape: `${COURSE_PAGE_CORE_CACHE_SHAPE}:sections-page=${sectionsPage}`,
    // Keep arbitrary out-of-range page numbers from creating persistent keys.
    shouldCacheResult: ({ course }) =>
      sectionsPage === 1 || sectionOffset < course._count.sections,
    validateResult: isCoursePageCore,
    load: async () => {
      const course = await runCloudflareTraceSpan(
        "catalog.detail.course.query",
        { "catalog.detail.kind": "course" },
        () =>
          queryCoursePageCore(
            jwId,
            sectionOffset,
            PUBLIC_DETAIL_SECTION_PREVIEW_LIMIT,
          ),
      );

      if (!course) return null;

      return runCloudflareTraceSpan(
        "catalog.detail.course.transform",
        { "catalog.detail.kind": "course" },
        () => toCoursePageCore(course, locale),
      );
    },
  });
}
