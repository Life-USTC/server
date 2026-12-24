import { examTimeLabel, examTiming } from "@/features/calendar/lib/exam-time";
import { toCampusDateKey } from "@/lib/time/campus-date";
import { formatTime } from "@/shared/lib/clock-time-format";
import { formatExamTypeLabel } from "@/shared/lib/exam-utils";
import { primaryName } from "./display";
import type {
  SectionDetailCopy,
  SectionDetailSection,
} from "./section-detail-controller-types";

type SectionCalendarInput = {
  notAvailable: string;
  section: SectionDetailSection;
  sectionCopy: SectionDetailCopy["sectionDetail"];
};

export function buildSectionDetailCalendarEvents({
  notAvailable,
  section,
  sectionCopy,
}: SectionCalendarInput) {
  const classes = section.schedules.map((schedule, index) => ({
    id: `schedule-${index}-${schedule.weekIndex ?? "x"}-${schedule.startTime ?? "x"}-${toCampusDateKey(schedule.date) ?? "unscheduled"}`,
    kind: "class" as const,
    dateKey: toCampusDateKey(schedule.date),
    week: schedule.weekIndex?.toString() ?? "",
    sortValue: schedule.startTime ?? Number.MAX_SAFE_INTEGER,
    title: sectionCopy.classEventTitle,
    time: `${formatTime(schedule.startTime, notAvailable)}–${formatTime(schedule.endTime, notAvailable)}`,
    place: schedule.place,
    location:
      schedule.customPlace ||
      primaryName(schedule.room) ||
      schedule.room?.code ||
      sectionCopy.roomTbd,
    roomCodes:
      schedule.room?.code && !schedule.customPlace ? [schedule.room.code] : [],
    teachers: schedule.teachers.map((teacher) => ({
      id: teacher.id,
      name: primaryName(teacher),
    })),
  }));
  const exams = section.exams.map((exam) => {
    const roomCodes = [
      ...new Set(
        exam.examRooms.map(({ room }) => room?.trim() ?? "").filter(Boolean),
      ),
    ];
    return {
      id: `exam-${exam.id}`,
      kind: "exam" as const,
      dateKey: toCampusDateKey(exam.examDate),
      sortValue: exam.startTime ?? Number.MAX_SAFE_INTEGER,
      completedAt: examTiming(exam.examDate, exam)?.completedAt,
      title:
        exam.examMode || primaryName(section.examMode) || sectionCopy.examEvent,
      examTypeLabel: formatExamTypeLabel(
        exam.examType,
        (key) => sectionCopy[key],
      ),
      batch: primaryName(exam.examBatch),
      time: examTimeLabel(exam, notAvailable),
      location: roomCodes.join(", ") || sectionCopy.roomTbd,
      roomCodes,
    };
  });

  return [...classes, ...exams].sort(
    (a, b) =>
      (a.dateKey ?? "9999").localeCompare(b.dateKey ?? "9999") ||
      a.sortValue - b.sortValue ||
      a.location.localeCompare(b.location),
  );
}

export type SectionCalendarEvent = ReturnType<
  typeof buildSectionDetailCalendarEvents
>[number];
