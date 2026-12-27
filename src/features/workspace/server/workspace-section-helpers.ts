import { examTiming } from "@/features/calendar/lib/exam-time";
import type { SectionWithRelations } from "@/features/subscriptions/server/subscription-workspace-types";
import { WORKSPACE_OVERVIEW_PREVIEW_LIMIT } from "@/features/workspace/lib/overview-preview";
import { formatShanghaiDate } from "@/lib/time/shanghai-format";
import { formatScheduleLocation } from "@/shared/lib/location/location-utils";
import { toMinutes } from "@/shared/lib/time-utils";

export function buildSessions(sections: SectionWithRelations[]) {
  return sections
    .flatMap((section) =>
      section.schedules.flatMap((schedule) => {
        if (!schedule.date) return [];
        return [
          {
            id: `s-${section.id}-${schedule.id}`,
            sectionJwId: section.jwId,
            sectionCode: section.code,
            badge: section.badge,
            courseName: section.course.namePrimary ?? "",
            date: schedule.date,
            dateKey: formatShanghaiDate(schedule.date),
            weekIndex: schedule.weekIndex ?? null,
            startTime: schedule.startTime,
            endTime: schedule.endTime,
            location: formatScheduleLocation(schedule),
            teacherDisplay: schedule.teachers?.length
              ? schedule.teachers.map((t) => t.namePrimary).join(", ")
              : "—",
          },
        ];
      }),
    )
    .sort(
      (a, b) =>
        a.date.getTime() - b.date.getTime() ||
        toMinutes(a.startTime) - toMinutes(b.startTime),
    );
}

const hasExamDetails = (exam: SectionWithRelations["exams"][number]) =>
  Boolean(
    exam.examDate ||
      exam.startTime !== null ||
      exam.endTime !== null ||
      exam.examType !== null ||
      exam.examMode?.trim() ||
      exam.examTakeCount !== null ||
      exam.examRooms?.some((room) => room.room.trim() || room.count > 0),
  );

export function buildExams(sections: SectionWithRelations[], previewAt?: Date) {
  const exams = sections.flatMap((section) =>
    section.exams.filter(hasExamDetails).map((exam) => ({
      id: `e-${section.id}-${exam.id}`,
      courseName: section.course.namePrimary ?? "",
      date: exam.examDate,
      dateKey: exam.examDate && formatShanghaiDate(exam.examDate),
      startTime: exam.startTime,
      endTime: exam.endTime,
      examType: exam.examType,
      examMode: exam.examMode,
      rooms: exam.examRooms.map(({ room, count }) => ({ room, count })),
    })),
  );
  if (!previewAt) return exams;
  return exams
    .filter((exam) => {
      const timing = examTiming(exam.date, exam);
      return timing && timing.completedAt > previewAt;
    })
    .sort(
      (a, b) =>
        (a.date?.getTime() ?? Number.MAX_SAFE_INTEGER) -
          (b.date?.getTime() ?? Number.MAX_SAFE_INTEGER) ||
        (a.startTime ?? 2400) - (b.startTime ?? 2400),
    )
    .slice(0, WORKSPACE_OVERVIEW_PREVIEW_LIMIT + 1);
}
