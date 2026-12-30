import type {
  Exam,
  ExamRoom,
  Prisma,
  Section,
} from "@/generated/prisma/client";

export const sectionIdentitySelect = {
  id: true,
  jwId: true,
  code: true,
} as const;
export const sectionOrder = [
  { semester: { jwId: "desc" } },
  { code: "asc" },
] satisfies Prisma.SectionOrderByWithRelationInput[];

export const sectionExamSelect = {
  id: true,
  examDate: true,
  startTime: true,
  endTime: true,
  examType: true,
  examMode: true,
  examTakeCount: true,
} as const;

export const examRoomSelect = { room: true, count: true } as const;

// The localized Prisma extension exposes proxies. Project selected values
// before returning them to SvelteKit's page serializer.
export function sectionIdentity({
  id,
  jwId,
  code,
}: Pick<Section, keyof typeof sectionIdentitySelect>) {
  return { id, jwId, code };
}

export function sectionExam(
  exam: Pick<Exam, keyof typeof sectionExamSelect> & {
    examRooms: Pick<ExamRoom, keyof typeof examRoomSelect>[];
  },
) {
  return {
    id: exam.id,
    examDate: exam.examDate,
    startTime: exam.startTime,
    endTime: exam.endTime,
    examType: exam.examType,
    examMode: exam.examMode,
    examTakeCount: exam.examTakeCount,
    examRooms: exam.examRooms.map(({ room, count }) => ({ room, count })),
  };
}
