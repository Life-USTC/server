import {
  examCrossesMidnight,
  examTimeLabel,
} from "@/features/calendar/lib/exam-time";
import type { AppLocale } from "@/i18n/config";
import { getMessages } from "@/i18n/messages.server";
import { prisma } from "@/lib/db/prisma";
import { localizedNamePrimary } from "@/lib/localized-name";
import { formatSemesterName } from "@/lib/text/format-semester-name";
import { addCampusDays, parseCampusDateKey } from "@/lib/time/campus-date";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import { APP_DATE_ONLY_FORMAT } from "@/lib/time/shanghai-format";
import { formatExamTypeLabel } from "@/shared/lib/exam-utils";

type ExamSitting = {
  key: string;
  day: string;
  startTime: number | null;
  endTime: number | null;
  examType: number | null;
  code: string;
  nameCn: string;
  nameEn: string | null;
  semester: string | null;
  sectionCount: number;
};

export async function loadExamCalendar(date: string | null, locale: AppLocale) {
  const now = shanghaiDayjs();
  const anchor = parseCampusDateKey(date ?? "") ?? now;
  const first = anchor.startOf("month").format(APP_DATE_ONLY_FORMAT);
  const last = anchor.endOf("month").format(APP_DATE_ONLY_FORMAT);
  const { sectionDetail, common } = getMessages(locale);

  // Include the previous evening for exams still in progress on the first morning.
  const rows = await prisma.$queryRaw<ExamSitting[]>`
    SELECT MIN(e."jwId")::text AS key, e."examDate"::text AS day,
           e."startTime", e."endTime", e."examType",
           c.code, c."nameCn", c."nameEn", term."nameCn" AS semester,
           COUNT(DISTINCT s.id)::int AS "sectionCount"
    FROM "Exam" e
    JOIN "Section" s ON s.id = e."sectionId" AND s."retiredAt" IS NULL
    JOIN "Course" c ON c.id = s."courseId"
    LEFT JOIN "Semester" term ON term.id = s."semesterId"
    WHERE e."examDate" BETWEEN ${first}::date - 1 AND ${last}::date
    GROUP BY e."examDate", e."startTime", e."endTime", e."examType", c.id, term.id
    ORDER BY e."examDate", e."startTime", e."endTime", c.code, c.id, term.id, e."examType"
  `;

  function entry(row: ExamSitting, continuesFromPreviousDay: boolean) {
    return {
      key: row.key,
      title: localizedNamePrimary(locale, row.nameCn, row.nameEn),
      meta: examTimeLabel({ ...row, continuesFromPreviousDay }),
      type: formatExamTypeLabel(row.examType, (key) => sectionDetail[key]),
      code: row.code,
      semester: formatSemesterName(locale, row.semester ?? common.unknown),
      sectionCount: row.sectionCount,
    };
  }

  const exams: Record<string, ReturnType<typeof entry>[]> = {};
  for (const row of rows) {
    if (row.day >= first) {
      exams[row.day] ??= [];
      exams[row.day].push(entry(row, false));
    }
    if (row.day < last && examCrossesMidnight(row) && row.endTime !== 0) {
      const next = addCampusDays(row.day, 1);
      exams[next] ??= [];
      exams[next].push(entry(row, true));
    }
  }
  return {
    today: now.format(APP_DATE_ONLY_FORMAT),
    date: anchor.format(APP_DATE_ONLY_FORMAT),
    exams,
  };
}
