import { cachedPublicDetailRuntimeData } from "@/features/catalog/server/catalog-detail-runtime-cache";
import { toOfficialAcademicProfile } from "@/features/catalog/server/official-academic-profile";
import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";
import { runCloudflareTraceSpan } from "@/lib/ports/runtime";
import { loadSectionPageCoreRecord } from "./section-page-core-query";
import { loadSectionPageMutableData } from "./section-page-mutable-data";

const attributes = { "catalog.detail.kind": "section" };

function readSectionPageCore(jwId: number, locale: AppLocale) {
  return cachedPublicDetailRuntimeData({
    id: jwId,
    kind: "section",
    locale,
    shape: "page-core-v6",
    load: async () => {
      const core = await runCloudflareTraceSpan(
        "catalog.detail.section.query",
        attributes,
        () => loadSectionPageCoreRecord(jwId, locale),
      );
      if (!core) return null;
      return runCloudflareTraceSpan(
        "catalog.detail.section.transform",
        attributes,
        () => {
          const {
            course: courseRecord,
            exams,
            officialProfile,
            schedules,
            ...section
          } = core;
          const {
            _count: relatedCount,
            sections: relatedSections,
            ...course
          } = courseRecord;
          return {
            officialProfile: toOfficialAcademicProfile(officialProfile),
            section: {
              ...section,
              course,
              examCount: exams.length,
              exams,
              scheduleCount: schedules.length,
              schedules,
              otherCourseSectionCount: relatedCount.sections,
              otherCourseSections: relatedSections,
            },
          };
        },
      );
    },
  });
}

export async function getSectionPage(
  jwId: number,
  locale: AppLocale = DEFAULT_LOCALE,
) {
  const [core, mutable] = await Promise.all([
    readSectionPageCore(jwId, locale),
    runCloudflareTraceSpan(
      "catalog.detail.section.mutable.query",
      attributes,
      () => loadSectionPageMutableData(jwId),
    ),
  ]);
  return core
    ? {
        ...core,
        description: mutable.description,
        section: { ...core.section, retiredAt: mutable.retiredAt },
      }
    : null;
}
