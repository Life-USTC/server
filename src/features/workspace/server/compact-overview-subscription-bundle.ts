import { completionRequiredForSubscriptionKind } from "@/features/homeworks/lib/homework-completion-state";
import type { SubscriptionKind } from "@/features/subscriptions/lib/subscription-kind";
import type {
  Course,
  Exam,
  ExamRoom,
  Homework,
  Room,
  Schedule,
  ScheduleTeacher,
  Section,
  Semester,
  Teacher,
} from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { toLocalizedCampusName } from "@/lib/academic-campus";
import type { SnapshotQueryable } from "@/lib/db/runtime-database-snapshot";
import { toLocalizedNameDto } from "@/lib/localized-name";
import { serializeScheduleTimeFields } from "@/shared/lib/schedule-serialization";

type Name = Pick<Course, "nameCn" | "nameEn">;
type Place = Pick<Room, "id" | "jwId" | "nameCn" | "nameEn">;
type SampleSection = Pick<Section, "id" | "jwId" | "code"> & {
  course: Pick<Course, "id" | "jwId" | "code"> & Name;
  semester: Pick<Semester, "id" | "jwId" | "code" | "nameCn"> | null;
};
type ScheduleSample = Pick<
  Schedule,
  "id" | "weekday" | "startTime" | "endTime" | "weekIndex" | "customPlace"
> & {
  date: string;
  section: SampleSection;
  room:
    | (Place & { building: (Place & { campus: Place | null }) | null })
    | null;
  teacherParticipations: (Pick<ScheduleTeacher, "periods" | "exerciseClass"> & {
    teacher: Pick<Teacher, "id" | "code"> & Name;
  })[];
};
type ExamSample = Pick<
  Exam,
  "id" | "startTime" | "endTime" | "examType" | "examMode" | "examTakeCount"
> & {
  // Exam_jwId_safe_integer makes this JSON number exact.
  jwId: number;
  examDate: string;
  section: SampleSection;
  examBatch: (Name & { id: number }) | null;
  examRooms: Pick<ExamRoom, "id" | "room" | "count">[];
};
type HomeworkSample = Pick<Homework, "id" | "sectionId" | "title"> & {
  kind: SubscriptionKind;
  publishedAt: string | null;
  submissionStartAt: string | null;
  submissionDueAt: string;
  description: { content: string } | null;
  section: { jwId: number; course: Name };
  commentCount: number;
};

type Agenda = {
  name: string | null;
  image: string | null;
  is_admin: boolean;
  pending_count: number;
  due_count: number;
  schedule_count: number;
  exam_count: number;
  schedule_samples: ScheduleSample[];
  exam_samples: ExamSample[];
  due_homeworks: HomeworkSample[];
};

export async function readWorkspaceAgenda(
  connection: SnapshotQueryable,
  atTime: Date,
  through: Date,
  take: number,
) {
  const {
    rows: [agenda],
  } = await connection.query<Agenda>(
    "SELECT * FROM public.read_workspace_agenda($1, $2, $3)",
    [atTime.toISOString(), through.toISOString(), take],
  );
  return agenda;
}

/** The database selected the samples and their relations together. Localize without further reads. */
export function localizeOverviewSamples(agenda: Agenda, locale: AppLocale) {
  const localize = <T extends Name>(item: T) => ({
    ...item,
    ...toLocalizedNameDto(item, locale),
  });
  const section = (item: SampleSection) => ({
    ...item,
    course: localize(item.course),
  });
  const schedules = agenda.schedule_samples.map((item) => {
    const { room } = item;
    const building = room?.building;
    const campus = building?.campus;
    const teacherParticipations = item.teacherParticipations.map((p) => ({
      ...p,
      teacher: localize(p.teacher),
    }));
    return serializeScheduleTimeFields({
      ...item,
      date: new Date(item.date),
      section: section(item.section),
      teacherParticipations,
      teachers: teacherParticipations.map((p) => p.teacher),
      room: room
        ? {
            ...localize(room),
            building: building
              ? {
                  ...localize(building),
                  campus: campus
                    ? {
                        id: campus.id,
                        ...toLocalizedCampusName(campus, locale),
                      }
                    : null,
                }
              : null,
          }
        : null,
    });
  });
  const upcomingExams = agenda.exam_samples.map((exam) => ({
    ...exam,
    examDate: new Date(exam.examDate),
    section: section(exam.section),
    examBatch: exam.examBatch ? localize(exam.examBatch) : null,
  }));
  const dueSoonHomeworks = agenda.due_homeworks.map(
    ({ kind, section, ...h }) => ({
      ...h,
      publishedAt: h.publishedAt ? new Date(h.publishedAt) : null,
      submissionStartAt: h.submissionStartAt
        ? new Date(h.submissionStartAt)
        : null,
      submissionDueAt: new Date(h.submissionDueAt),
      section: { ...section, course: localize(section.course) },
      completionRequired: completionRequiredForSubscriptionKind(kind),
      completion: null,
    }),
  );
  return { schedules, upcomingExams, dueSoonHomeworks };
}
