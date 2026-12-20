import {
  restoreSectionDates,
  restSectionCourseProjection,
} from "@/features/catalog/server/section-course-sql";
import {
  type Course,
  Prisma,
  type Section,
  type Semester,
} from "@/generated/prisma/client";
import { DEFAULT_LOCALE } from "@/i18n/config";
import type { DbDateFields } from "@/lib/db/sql-json-dates";
import { toLocalizedNameDto } from "@/lib/localized-name";
import {
  homeworkHistorySql,
  type RawHomeworkAuditRow,
  restoreHomeworkHistory,
} from "./homework-audit-read-model";
import {
  homeworkDescriptionJoin,
  homeworkDetailsSql,
  type RawDetails,
  restoreHomeworkDetails,
} from "./homework-details";
import {
  type HomeworkRow,
  homeworkFields,
  homeworkItemResponse,
  homeworkViewerSql,
  readHomeworkRows,
} from "./homework-viewer-query";

type DetailRow = HomeworkRow & {
  section: DbDateFields<Omit<Section, "officialProfile">, "retiredAt"> & {
    course: Omit<Course, "officialProfile" | "officialCatalogOnly">;
    semester: DbDateFields<Semester, "startDate" | "endDate"> | null;
  };
  details: RawDetails;
  history: RawHomeworkAuditRow[] | null;
};

type HomeworkLookup = {
  homeworkId: string;
  locale?: string;
  userId?: string | null;
};

// Mutation responses can read the just-written row even if it has since
// been deleted. Public detail requests require a live homework.
async function readHomework(
  { homeworkId, locale = DEFAULT_LOCALE, userId }: HomeworkLookup,
  {
    includeDeleted,
    includeHistory,
  }: { includeDeleted: boolean; includeHistory: boolean },
) {
  const viewer = homeworkViewerSql(userId);
  const [row] = await readHomeworkRows<DetailRow>(
    userId,
    Prisma.sql`
    SELECT ${homeworkFields}, ${viewer.fields},
      to_jsonb(section_row) AS section, ${homeworkDetailsSql} AS details,
      ${includeHistory ? homeworkHistorySql : Prisma.sql`NULL::jsonb`} AS history
    FROM "Homework" h
    JOIN "Section" s ON s.id=h."sectionId"
    JOIN "Course" c ON c.id=s."courseId"
    ${restSectionCourseProjection}
    LEFT JOIN "Semester" semester ON semester.id=s."semesterId"
    CROSS JOIN LATERAL (
      SELECT projected_section.*, projected_course AS course, semester
    ) section_row
    ${homeworkDescriptionJoin}
    ${viewer.joins}
    WHERE h.id=${homeworkId} ${includeDeleted ? Prisma.empty : Prisma.sql`AND h."deletedAt" IS NULL`}
  `,
  );
  if (!row) return null;
  const { section, details, history, ...homework } = row;
  const { course, ...rest } = restoreSectionDates(section);
  return {
    homework: {
      ...homeworkItemResponse(homework),
      ...restoreHomeworkDetails(details),
      section: {
        ...rest,
        course: { ...course, ...toLocalizedNameDto(course, locale) },
      },
    },
    auditLogs: restoreHomeworkHistory(history, homework.sectionId),
  };
}

export function getSectionHomeworkDetail(
  input: HomeworkLookup & { includeHistory?: boolean },
) {
  return readHomework(input, {
    includeDeleted: false,
    includeHistory: input.includeHistory !== false,
  });
}

export async function requireHomeworkItemById(input: HomeworkLookup) {
  const result = await readHomework(input, {
    includeDeleted: true,
    includeHistory: false,
  });
  if (!result) throw new Error(`Homework ${input.homeworkId} was not found`);
  return result.homework;
}
