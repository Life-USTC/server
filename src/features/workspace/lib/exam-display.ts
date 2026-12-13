import { examTimeLabel } from "@/features/calendar/lib/exam-time";
import { sectionSummary } from "@/features/catalog/lib/catalog-list-display";
import { formatSemesterName } from "@/lib/text/format-semester-name";
import { formatExamTypeLabel } from "@/shared/lib/exam-utils";
import { namePrimary } from "./localized-names";
import type {
  ExamRow,
  SignedWorkspaceData,
} from "./workspace-controller-types";
import { workspaceTabHref } from "./workspace-nav";

export type ExamDisplayRow = ReturnType<typeof examDisplayRow>;

export function examDisplayRow(
  exam: ExamRow,
  { copy, locale }: Pick<SignedWorkspaceData<"exams">, "copy" | "locale">,
) {
  const { sectionDetail, subscriptions, workspace } = copy;
  const { section } = exam;
  const metadata = [
    formatExamTypeLabel(exam.examType, (key) =>
      key === "examEvent" ? "" : sectionDetail[key],
    ),
    namePrimary(exam.examBatch),
    exam.examTakeCount != null
      ? `${sectionDetail.examCount}: ${exam.examTakeCount}`
      : "",
  ].filter(Boolean);

  return {
    id: exam.id,
    href: section.jwId
      ? `/catalog/sections/${section.jwId}#exams`
      : workspaceTabHref("subscriptions"),
    course: exam.courseName,
    summary: sectionSummary(section, locale),
    teachers: section.teachers
      .map(namePrimary)
      .filter(Boolean)
      .join(locale === "en-us" ? ", " : "、"),
    section: section.code ?? subscriptions.section,
    semester: formatSemesterName(
      locale,
      namePrimary(section.semester) || copy.common.unknown,
    ),
    date: exam.dateKey,
    time: examTimeLabel(exam),
    status: !exam.dateKey
      ? null
      : exam.completed
        ? workspace.nav.exams.filterCompleted
        : workspace.nav.exams.filterIncomplete,
    mode: exam.examMode,
    metadata,
    rooms: exam.rooms,
  };
}
