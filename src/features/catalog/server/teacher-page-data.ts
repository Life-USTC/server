import { PUBLIC_DETAIL_SECTION_PREVIEW_LIMIT } from "@/features/catalog/server/academic-query-includes";
import { cachedPublicDetailRuntimeData } from "@/features/catalog/server/catalog-detail-runtime-cache";
import type { AppLocale } from "@/i18n/config";
import { runCloudflareTraceSpan } from "@/lib/ports/runtime";
import { isTeacherPageCore } from "./catalog-detail-cache-validation";
import {
  queryTeacherPageCore,
  toTeacherPageCore,
} from "./teacher-page-core-query";

const TEACHER_PAGE_CORE_CACHE_SHAPE = "page-core-v4";

/**
 * Loads the immutable public teacher core. Viewer, description, and comments
 * are assembled by catalog-detail-page-server outside this cache boundary.
 */
export async function getTeacherPage(
  id: number,
  locale: AppLocale = "zh-cn",
  sectionsPage = 1,
) {
  const sectionOffset =
    (sectionsPage - 1) * PUBLIC_DETAIL_SECTION_PREVIEW_LIMIT;
  return cachedPublicDetailRuntimeData({
    cacheInKv: false,
    id,
    kind: "teacher",
    locale,
    shape: `${TEACHER_PAGE_CORE_CACHE_SHAPE}:sections-page=${sectionsPage}`,
    // Keep arbitrary out-of-range page numbers from creating persistent keys.
    shouldCacheResult: (result) =>
      sectionsPage === 1 || sectionOffset < result._count.sections,
    validateResult: isTeacherPageCore,
    load: async () => {
      const teacher = await runCloudflareTraceSpan(
        "catalog.detail.teacher.query",
        { "catalog.detail.kind": "teacher" },
        () =>
          queryTeacherPageCore(
            id,
            sectionOffset,
            PUBLIC_DETAIL_SECTION_PREVIEW_LIMIT,
          ),
      );

      if (!teacher) return null;

      return runCloudflareTraceSpan(
        "catalog.detail.teacher.transform",
        { "catalog.detail.kind": "teacher" },
        () => toTeacherPageCore(teacher, locale),
      );
    },
  });
}
