import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { toLocalizedNameDto } from "@/lib/localized-name";
import { buildPaginatedResponse, normalizePagination } from "@/lib/pagination";
import {
  getSubscribedSectionIds,
  getSubscribedSectionIdsForSemester,
} from "./subscription-read-model-shared";
import { restSectionCourseProjection } from "./subscription-rest-academic-projection";

type Exam = Prisma.ExamGetPayload<{
  include: {
    examBatch: true;
    examRooms: true;
    section: { include: { course: true; semester: true } };
  };
}>;

type RawExam = Omit<Exam, "examDate" | "section" | "jwId"> & {
  jwId: number;
  examDate: string | null;
  section: Omit<Exam["section"], "officialProfile" | "semester" | "course"> & {
    course: Omit<
      Exam["section"]["course"],
      "officialProfile" | "officialCatalogOnly"
    >;
    semester:
      | (Omit<
          NonNullable<Exam["section"]["semester"]>,
          "startDate" | "endDate"
        > & {
          startDate: string | null;
          endDate: string | null;
        })
      | null;
  };
};

export async function listRestSubscribedExamPage(
  userId: string,
  options: {
    locale: string;
    dateFrom?: Date;
    dateTo?: Date;
    includeDateUnknown: boolean;
    semesterId?: number;
    pagination: { page: number; pageSize: number };
  },
) {
  const { locale, dateFrom, dateTo, includeDateUnknown, semesterId } = options;
  const { page, pageSize, skip } = normalizePagination(options.pagination);
  const sectionIds =
    semesterId === undefined
      ? await getSubscribedSectionIds(userId)
      : await getSubscribedSectionIdsForSemester(userId, semesterId);
  if (sectionIds.length === 0)
    return buildPaginatedResponse([], page, pageSize, 0);

  const dates = [];
  if (dateFrom)
    dates.push(
      Prisma.sql`e."examDate" >= ${dateFrom.toISOString().slice(0, 10)}::date`,
    );
  if (dateTo)
    dates.push(
      Prisma.sql`e."examDate" <= ${dateTo.toISOString().slice(0, 10)}::date`,
    );
  const dateFilter = dates.length
    ? Prisma.sql`AND (${Prisma.join(dates, " AND ")}
        ${includeDateUnknown ? Prisma.sql`OR e."examDate" IS NULL` : Prisma.empty})`
    : includeDateUnknown
      ? Prisma.empty
      : Prisma.sql`AND e."examDate" IS NOT NULL`;

  // Page and count use one snapshot. Relations are read only for the selected exams.
  const [result] = await prisma.$queryRaw<[{ total: bigint; data: RawExam[] }]>`
    WITH eligible AS NOT MATERIALIZED (
      SELECT e.id, e."examDate", e."startTime", e."jwId"
      FROM "Exam" e
      JOIN "Section" s ON s.id = e."sectionId" AND s."retiredAt" IS NULL
      WHERE e."sectionId" = ANY(${sectionIds}) ${dateFilter}
    ), exam_page AS MATERIALIZED (
      SELECT * FROM eligible
      ORDER BY "examDate", "startTime", "jwId"
      LIMIT ${pageSize} OFFSET ${skip}
    ), page_count AS (
      SELECT count(*) AS size FROM exam_page
    )
    SELECT CASE
        WHEN ${page} = 1 AND size < ${pageSize} THEN size
        ELSE (SELECT count(*) FROM eligible)
      END AS total,
      COALESCE((
        SELECT jsonb_agg(to_jsonb(e) || jsonb_build_object(
          'examBatch', to_jsonb(batch),
          'examRooms', COALESCE((
            SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id)
            FROM "ExamRoom" r WHERE r."examId" = e.id
          ), '[]'::jsonb),
          'section', to_jsonb(projected_section) || jsonb_build_object(
            'course', to_jsonb(projected_course),
            'semester', to_jsonb(semester))
        ) ORDER BY p."examDate", p."startTime", p."jwId")
        FROM exam_page p
        JOIN "Exam" e ON e.id = p.id
        JOIN "Section" s ON s.id = e."sectionId"
        JOIN "Course" c ON c.id = s."courseId"
        ${restSectionCourseProjection}
        LEFT JOIN "Semester" semester ON semester.id = s."semesterId"
        LEFT JOIN "ExamBatch" batch ON batch.id = e."examBatchId"
      ), '[]'::jsonb) AS data
    FROM page_count
  `;

  const data = result.data.map(({ examDate, examBatch, section, ...exam }) => {
    const { course, semester } = section;
    return {
      ...exam,
      examDate: examDate ? new Date(examDate) : null,
      examBatch: examBatch && {
        ...examBatch,
        ...toLocalizedNameDto(examBatch, locale),
      },
      section: {
        ...section,
        course: { ...course, ...toLocalizedNameDto(course, locale) },
        semester: semester && {
          ...semester,
          startDate: semester.startDate ? new Date(semester.startDate) : null,
          endDate: semester.endDate ? new Date(semester.endDate) : null,
        },
      },
    };
  });
  return buildPaginatedResponse(data, page, pageSize, Number(result.total));
}
