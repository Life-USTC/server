import { DEFAULT_LOCALE } from "@/i18n/config";
import { getPrisma } from "@/lib/db/prisma";
import {
  examRoomSelect,
  sectionExam,
  sectionExamSelect,
  sectionIdentity,
  sectionIdentitySelect,
  sectionOrder,
} from "./subscription-section-projections";

export async function listSubscribedWorkspaceSections(
  sectionIds: readonly number[],
  {
    locale = DEFAULT_LOCALE,
    dateFrom,
    dateTo,
    detailSemesterIds,
  }: {
    locale?: string;
    dateFrom?: Date;
    dateTo?: Date;
    detailSemesterIds?: readonly number[];
  } = {},
) {
  if (!sectionIds.length) return [];

  const localized = getPrisma(locale);
  const selectedIds = { in: [...sectionIds] };
  const date = dateFrom || dateTo ? { gte: dateFrom, lte: dateTo } : undefined;
  // Only hydrated details use the chosen term. Section identities still drive
  // the semester picker and course labels for all active subscriptions.
  const detailWhere = {
    sectionId: selectedIds,
    section: {
      retiredAt: null,
      semesterId: detailSemesterIds
        ? { in: [...new Set(detailSemesterIds)] }
        : undefined,
    },
  };
  const loadDetails = detailSemesterIds?.length !== 0;

  const [sections, schedules, exams] = await Promise.all([
    localized.section.findMany({
      where: { id: selectedIds, retiredAt: null },
      orderBy: sectionOrder,
      select: {
        ...sectionIdentitySelect,
        course: { select: { namePrimary: true } },
        semester: { select: { id: true } },
      },
    }),
    loadDetails
      ? localized.schedule.findMany({
          where: { ...detailWhere, date },
          select: {
            id: true,
            sectionId: true,
            date: true,
            weekIndex: true,
            startTime: true,
            endTime: true,
            customPlace: true,
            room: {
              select: {
                namePrimary: true,
                building: {
                  select: {
                    namePrimary: true,
                    campus: { select: { namePrimary: true } },
                  },
                },
              },
            },
            teacherParticipations: {
              select: { teacher: { select: { namePrimary: true } } },
            },
          },
          orderBy: [{ date: "asc" }, { startTime: "asc" }],
        })
      : [],
    loadDetails
      ? localized.exam.findMany({
          where: detailWhere,
          select: {
            ...sectionExamSelect,
            sectionId: true,
            examRooms: { select: examRoomSelect, orderBy: { room: "asc" } },
          },
          orderBy: [{ examDate: "asc" }, { startTime: "asc" }, { jwId: "asc" }],
        })
      : [],
  ]);

  const schedulesBySection = Map.groupBy(schedules, (row) => row.sectionId);
  const examsBySection = Map.groupBy(exams, (row) => row.sectionId);

  return sections.map((section) => ({
    ...sectionIdentity(section),
    course: { namePrimary: section.course.namePrimary },
    semester: section.semester && { id: section.semester.id },
    schedules: (schedulesBySection.get(section.id) ?? []).map((schedule) => {
      const { room } = schedule;
      const building = room?.building;
      const campus = building?.campus;
      return {
        id: schedule.id,
        date: schedule.date,
        weekIndex: schedule.weekIndex,
        startTime: schedule.startTime,
        endTime: schedule.endTime,
        customPlace: schedule.customPlace,
        room: room && {
          namePrimary: room.namePrimary,
          building: building
            ? {
                namePrimary: building.namePrimary,
                campus: campus ? { namePrimary: campus.namePrimary } : null,
              }
            : null,
        },
        teachers: schedule.teacherParticipations.map(({ teacher }) => ({
          namePrimary: teacher.namePrimary,
        })),
      };
    }),
    exams: (examsBySection.get(section.id) ?? []).map(sectionExam),
  }));
}

export type SectionWithRelations = Awaited<
  ReturnType<typeof listSubscribedWorkspaceSections>
>[number] & { badge?: string };
