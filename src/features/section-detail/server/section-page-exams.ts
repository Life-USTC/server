import type { AppLocale } from "@/i18n/config";
import { toLocalizedNameDto } from "@/lib/localized-name";

export type SectionPageExamRow = {
  id: number;
  examDate: string | null;
  startTime: number | null;
  endTime: number | null;
  examMode: string | null;
  examType: number | null;
  examTakeCount: number | null;
  examBatch: { nameCn: string; nameEn: string | null } | null;
  examRooms: Array<{ room: string; count: number }>;
};

export const SECTION_PAGE_EXAMS_SQL = `
  SELECT COALESCE(json_agg(row_to_json(exam)), '[]'::json)
  FROM (
    SELECT e.id, e."examDate", e."examType", e."startTime", e."endTime", e."examMode", e."examTakeCount",
      CASE WHEN b.id IS NOT NULL THEN json_build_object(
        'nameCn', b."nameCn", 'nameEn', b."nameEn"
      ) END AS "examBatch",
      COALESCE((
        SELECT json_agg(json_build_object('room', r.room, 'count', r.count) ORDER BY r.id)
        FROM "ExamRoom" r WHERE r."examId" = e.id
      ), '[]'::json) AS "examRooms"
    FROM "Exam" e
    LEFT JOIN "ExamBatch" b ON b.id = e."examBatchId"
    WHERE e."sectionId" = s.id
    ORDER BY e."examDate", e."startTime"
  ) exam
`;

export function toSectionPageExams(
  exams: SectionPageExamRow[],
  locale: AppLocale,
) {
  return exams.map((exam) => ({
    ...exam,
    examDate: exam.examDate ? new Date(exam.examDate) : null,
    examBatch: exam.examBatch && toLocalizedNameDto(exam.examBatch, locale),
  }));
}
