import { examTiming } from "@/features/calendar/lib/exam-time";
import { resolveCampusDate, toCampusDateKey } from "@/lib/time/campus-date";
import type {
  WorkspaceExam,
  WorkspaceExamSection,
  WorkspaceExamSubscriptions,
} from "./exam-types";
import { namePrimary } from "./localized-names";

export function flattenExamRows<Section extends WorkspaceExamSection>(
  subscriptions: WorkspaceExamSubscriptions<Section>,
  referenceNow: Date | string | null | undefined,
  notAvailable: string,
) {
  const now = resolveCampusDate(referenceNow) ?? new Date();
  const rows = subscriptions.subscriptions.flatMap((subscription) =>
    subscription.sections.flatMap((section) =>
      section.exams.filter(examHasDetails).map((exam) => {
        const timing = examTiming(exam.examDate, exam);
        return {
          id: exam.id,
          section,
          courseName: namePrimary(section.course) || notAvailable,
          dateKey: toCampusDateKey(exam.examDate),
          examDate: exam.examDate,
          startTime: exam.startTime,
          endTime: exam.endTime,
          examType: exam.examType,
          examMode: exam.examMode,
          examTakeCount: exam.examTakeCount,
          examBatch: exam.examBatch,
          rooms: exam.examRooms
            .map((room) => room.room)
            .filter(Boolean)
            .join(", "),
          completed: timing !== null && timing.completedAt <= now,
        };
      }),
    ),
  );

  return rows.sort((left, right) => {
    if (left.dateKey && right.dateKey) {
      const dateDiff = left.dateKey.localeCompare(right.dateKey);
      if (dateDiff !== 0) return dateDiff;
      return (
        (left.startTime ?? Number.MAX_SAFE_INTEGER) -
        (right.startTime ?? Number.MAX_SAFE_INTEGER)
      );
    }
    if (left.dateKey) return -1;
    if (right.dateKey) return 1;
    return left.id - right.id;
  });
}

export function examHasDetails(
  exam: Omit<WorkspaceExam, "examBatch"> & {
    examBatch?: WorkspaceExam["examBatch"];
  },
) {
  return Boolean(
    exam.examDate ||
      exam.startTime !== null ||
      exam.endTime !== null ||
      exam.examType !== null ||
      exam.examMode?.trim() ||
      exam.examTakeCount !== null ||
      namePrimary(exam.examBatch) ||
      exam.examRooms.some((room) => room.room.trim() || room.count > 0),
  );
}
