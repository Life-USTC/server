import { cachedPublicDetailRuntimeData } from "@/features/catalog/server/catalog-detail-runtime-cache";
import { toOfficialAcademicProfile } from "@/features/catalog/server/official-academic-profile";
import {
  buildSectionPageLoadData,
  SECTION_RELATED_PREVIEW_LIMIT,
  sectionPageRelatedSectionSelect,
  sectionPageSelect,
  sectionPageTeachersWithDepartmentSelect,
} from "@/features/section-detail/server/section-page-shape";
import type { AppLocale } from "@/i18n/config";
import { getPrisma } from "@/lib/db/prisma";
import { runCloudflareTraceSpan } from "@/lib/ports/runtime";

import { loadSectionPageExams } from "./section-page-exams";
import { loadSectionPageLabels } from "./section-page-labels";
import { loadSectionPageMutableData } from "./section-page-mutable-data";
import { loadSectionPageScheduleRooms } from "./section-page-schedule-rooms";

async function readSectionPageCore(jwId: number, locale: AppLocale) {
  const relatedWhere = {
    jwId: { not: jwId },
    retiredAt: null,
  } as const;
  return cachedPublicDetailRuntimeData({
    id: jwId,
    kind: "section",
    locale,
    shape: "page-core-v4",
    load: () =>
      runCloudflareTraceSpan(
        "catalog.detail.section.query",
        { "catalog.detail.kind": "section" },
        async () => {
          const db = getPrisma(locale);
          const [core, sections, labels, exams, scheduleRooms] =
            await Promise.all([
              db.section.findUnique({
                where: { jwId },
                select: {
                  ...sectionPageSelect,
                  officialProfile: true,
                  course: {
                    select: {
                      ...sectionPageSelect.course.select,
                      _count: { select: { sections: { where: relatedWhere } } },
                    },
                  },
                  campus: false,
                  roomType: false,
                  teachLanguage: false,
                  examMode: false,
                  openDepartment: false,
                  description: false,
                  teachers: sectionPageTeachersWithDepartmentSelect,
                  exams: false,
                  schedules: {
                    ...sectionPageSelect.schedules,
                    select: {
                      ...sectionPageSelect.schedules.select,
                      room: false,
                      roomId: true,
                    },
                  },
                },
              }),
              db.section.findMany({
                where: {
                  ...relatedWhere,
                  course: { sections: { some: { jwId } } },
                },
                orderBy: [
                  { semester: { jwId: "desc" } },
                  { code: "asc" },
                  { jwId: "asc" },
                ],
                take: SECTION_RELATED_PREVIEW_LIMIT,
                select: sectionPageRelatedSectionSelect,
              }),
              loadSectionPageLabels(db, jwId, locale),
              loadSectionPageExams(db, jwId, locale),
              loadSectionPageScheduleRooms(db, jwId, locale),
            ]);
          if (!core || !labels) return null;
          const { officialProfile, schedules, ...section } = core;
          return {
            ...section,
            ...labels,
            exams,
            schedules: schedules.map(({ roomId, ...schedule }) => ({
              ...schedule,
              room:
                roomId === null ? null : (scheduleRooms.get(roomId) ?? null),
            })),
            officialProfile: toOfficialAcademicProfile(officialProfile),
            course: { ...section.course, sections },
          };
        },
      ),
  });
}

type SectionCore = NonNullable<Awaited<ReturnType<typeof readSectionPageCore>>>;

function prepareSectionPage(section: SectionCore) {
  return runCloudflareTraceSpan(
    "catalog.detail.section.transform",
    { "catalog.detail.kind": "section" },
    () => {
      const {
        course: courseRecord,
        exams,
        officialProfile,
        schedules,
        ...data
      } = section;
      const {
        _count: relatedCount,
        sections: relatedSections,
        ...course
      } = courseRecord;
      const normalizedSection = {
        ...data,
        course,
        examCount: exams.length,
        exams,
        scheduleCount: schedules.length,
        schedules: schedules.map(({ teacherParticipations, ...schedule }) => ({
          ...schedule,
          teachers: teacherParticipations.map(({ teacher }) => teacher),
        })),
      };

      return {
        officialProfile,
        section: buildSectionPageLoadData(normalizedSection, {
          otherCourseSectionCount: relatedCount.sections,
          otherCourseSections: relatedSections,
        }),
      };
    },
  );
}

// The existing revision-scoped cache owns the raw records. Keep prepared pages
// only as long as their source record is reachable in this isolate.
const preparedPages = new WeakMap<
  SectionCore,
  ReturnType<typeof prepareSectionPage>
>();

async function getSectionPageCore(jwId: number, locale: AppLocale) {
  const section = await readSectionPageCore(jwId, locale);
  if (!section) return null;
  const cached = preparedPages.get(section);
  if (cached) return cached;
  const prepared = prepareSectionPage(section);
  preparedPages.set(section, prepared);
  return prepared;
}

export async function getSectionPage(
  jwId: number,
  locale: AppLocale = "zh-cn",
) {
  const [core, mutable] = await Promise.all([
    getSectionPageCore(jwId, locale),
    runCloudflareTraceSpan(
      "catalog.detail.section.mutable.query",
      { "catalog.detail.kind": "section" },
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
