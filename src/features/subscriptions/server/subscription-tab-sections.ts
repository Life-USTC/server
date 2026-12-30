import { localizedNameSelect } from "@/features/section-detail/server/section-page-name-selects";
import { getPrisma } from "@/lib/db/prisma";
import { toShanghaiIsoString } from "@/lib/time/serialize-date-output";
import {
  examRoomSelect,
  sectionExam,
  sectionExamSelect,
  sectionIdentity,
  sectionIdentitySelect,
  sectionOrder,
} from "./subscription-section-projections";

export async function listSubscribedSectionsForSubscriptionsTab(
  sectionIds: readonly number[],
  locale: string,
  includeExams = false,
) {
  if (!sectionIds.length) return [];
  return getPrisma(locale).section.findMany({
    where: {
      id: { in: [...sectionIds] },
      ...(includeExams ? { retiredAt: null } : {}),
    },
    select: {
      ...sectionIdentitySelect,
      credits: true,
      course: { select: { code: true, jwId: true, namePrimary: true } },
      semester: {
        select: { id: true, nameCn: true, startDate: true, endDate: true },
      },
      teachers: { select: { namePrimary: true } },
      exams: {
        take: includeExams ? undefined : 0,
        select: {
          ...sectionExamSelect,
          examBatch: { select: localizedNameSelect },
          examRooms: { select: examRoomSelect },
        },
        orderBy: [{ examDate: "asc" }],
      },
    },
    orderBy: sectionOrder,
  });
}

export function subscriptionSectionFromRow(
  row: Awaited<
    ReturnType<typeof listSubscribedSectionsForSubscriptionsTab>
  >[number],
) {
  const { course, semester, teachers, exams } = row;
  return {
    ...sectionIdentity(row),
    credits: row.credits,
    course: {
      code: course?.code ?? null,
      jwId: course?.jwId ?? null,
      namePrimary: course?.namePrimary ?? null,
    },
    semester: semester && {
      id: semester.id,
      nameCn: semester.nameCn,
      startDate: semester.startDate && toShanghaiIsoString(semester.startDate),
      endDate: semester.endDate && toShanghaiIsoString(semester.endDate),
    },
    teachers: teachers.map(({ namePrimary }) => ({ namePrimary })),
    exams: exams.map((exam) => {
      const batch = exam.examBatch;
      return {
        ...sectionExam(exam),
        examDate: exam.examDate && toShanghaiIsoString(exam.examDate),
        examBatch: batch && {
          nameCn: batch.nameCn,
          nameEn: batch.nameEn,
          namePrimary: batch.namePrimary,
          nameSecondary: batch.nameSecondary,
        },
      };
    }),
  };
}
