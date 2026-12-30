import * as z from "zod";
import type { SectionSummaryDto } from "@/features/catalog/lib/academic-section-list-response-schemas";
import {
  catalogId,
  catalogIds,
  courseAdvancedFilters,
  sectionAdvancedFilters,
  teacherAdvancedFilters,
  validateNumericFilters,
} from "@/features/catalog/lib/catalog-advanced-filters";
import { CATALOG_MAX_PAGE } from "@/features/catalog/lib/catalog-list-query";
import { catalogSearchSchema } from "@/features/catalog/lib/catalog-search-schema";
import { getCachedCurrentSemester } from "@/features/catalog/server/academic-metadata-read-model";
import {
  findCourseDetailByJwId,
  findSectionDetailByJwId,
  findTeacherDetailById,
  listCourseSummaries,
  listSectionSummaries,
  listTeacherSummaries,
} from "@/features/catalog/server/course-section-queries";
import { listProtocolSemesters } from "@/features/catalog/server/public-semester-reader";
import {
  listSectionHistory,
  type SectionHistoryScope,
} from "@/features/catalog/server/section-history-read-model";
import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import type { PaginatedResponse } from "@/lib/pagination";
import {
  jsonToolResult,
  type McpModeInput,
  mcpLocaleInputSchema,
  mcpModeInputSchema,
} from "../_shared/helpers";
import { sectionNotFoundToolResult } from "../_shared/section-tool-shared";
import { registerCourseSectionMatchTools } from "./course-section-match-tools";

const paginationFields = {
  page: z.number().int().min(1).max(CATALOG_MAX_PAGE).default(1),
  limit: z.number().int().min(1).max(100).default(20),
};
const detailFields = { locale: mcpLocaleInputSchema, mode: mcpModeInputSchema };
const historyInput = z.strictObject({ ...paginationFields, ...detailFields });

function omitLocalizedAliases<
  T extends { namePrimary: string; nameSecondary: string | null },
>({ namePrimary: _primary, nameSecondary: _secondary, ...label }: T) {
  return label;
}

function sectionListToolResult(
  result: PaginatedResponse<SectionSummaryDto & { retiredAt?: string | null }>,
  mode?: McpModeInput,
) {
  if (mode === "full") return jsonToolResult(result, { mode });

  // Keep the history-only retirement field local to these rows. The generic
  // section projection also serves nested schedules and personal calendars.
  const data = result.data.map((section) => ({
    id: section.id,
    jwId: section.jwId,
    code: section.code,
    campusId: section.campusId,
    openDepartmentId: section.openDepartmentId,
    ...(section.retiredAt !== undefined
      ? { retiredAt: section.retiredAt }
      : {}),
    course: omitLocalizedAliases(section.course),
    semester: section.semester,
    campus: section.campus && {
      id: section.campus.id,
      nameCn: section.campus.nameCn,
      nameEn: section.campus.nameEn,
    },
    teachers: section.teachers.map(omitLocalizedAliases),
  }));
  return jsonToolResult(
    { data, pagination: result.pagination },
    { mode: "full" },
  );
}

async function history(
  scope: SectionHistoryScope,
  { page, limit, locale, mode }: z.output<typeof historyInput>,
) {
  const result = await listSectionHistory({
    scope,
    locale,
    pagination: { page, pageSize: limit },
  });
  if (!result)
    return jsonToolResult({
      success: false,
      found: false,
      error: "not_found",
      message:
        scope.kind === "course" ? "Course not found" : "Teacher not found",
      hint: `Use catalog_${scope.kind}_search to find a valid ${scope.kind}.`,
    });
  return sectionListToolResult(result, mode);
}

export function registerCourseTools(server: McpToolRegistrar) {
  server.registerTool(
    "catalog_course_section_list",
    {
      description:
        "List all teaching sections for a course by course jwId, including retired offerings. Newest semesters first. Use page and limit to continue.",
      inputSchema: historyInput.extend({ jwId: catalogId }),
    },
    (args) => history({ kind: "course", jwId: args.jwId }, args),
  );
  server.registerTool(
    "catalog_teacher_section_list",
    {
      description:
        "List all sections taught by a teacher by teacher id, including retired offerings. Newest semesters first. Use page and limit to continue.",
      inputSchema: historyInput.extend({ id: catalogId }),
    },
    (args) => history({ kind: "teacher", id: args.id }, args),
  );
  server.registerTool(
    "catalog_semester_list",
    {
      description:
        "List semesters with pagination. Use catalog_semester_current when you only need the active term.",
      inputSchema: {
        ...paginationFields,
        mode: mcpModeInputSchema,
      },
    },
    async ({ page, limit, mode }) => {
      const result = await listProtocolSemesters({ page, pageSize: limit });

      return jsonToolResult(result, {
        mode,
      });
    },
  );

  server.registerTool(
    "catalog_semester_current",
    {
      description:
        "Get the semester active today. Use its id to constrain section-code matching and section search.",
      inputSchema: {
        mode: mcpModeInputSchema,
      },
    },
    async ({ mode }) => {
      const semester = await getCachedCurrentSemester(new Date());

      return jsonToolResult(
        {
          success: Boolean(semester),
          ...(semester
            ? {}
            : { error: "not_found", message: "Semester not found" }),
          found: Boolean(semester),
          semester,
        },
        {
          mode,
        },
      );
    },
  );
  server.registerTool(
    "catalog_course_search",
    {
      description:
        "Find public courses. Pass search for a Chinese/English name or course code; use the returned id or jwId to filter catalog_section_search.",
      inputSchema: z.strictObject({
        ...courseAdvancedFilters.shape,
        search: catalogSearchSchema.optional(),
        educationLevelId: catalogId.optional(),
        categoryId: catalogId.optional(),
        classTypeId: catalogId.optional(),
        ...paginationFields,
        ...detailFields,
      }),
    },
    async ({ page, limit, locale, mode, ...filters }) =>
      jsonToolResult(
        await listCourseSummaries({
          filters,
          locale,
          pagination: { page, pageSize: limit },
        }),
        { mode },
      ),
  );

  server.registerTool(
    "catalog_course_get",
    {
      description:
        "Get a course by JW ID with a teaching-section count. Full mode adds up to 20 recent sections. Use catalog_course_section_list for complete history or catalog_section_search for active offerings in a term.",
      inputSchema: {
        jwId: z.number().int().positive(),
        ...detailFields,
      },
    },
    async ({ jwId, locale, mode }) => {
      const course = await findCourseDetailByJwId(jwId, locale);
      return jsonToolResult(
        {
          success: Boolean(course),
          ...(course
            ? {
                sectionCount: course._count.sections,
                hint:
                  locale === "zh-cn"
                    ? "用 catalog_course_section_list 传 jwId 查看全部历史班级，或用 catalog_section_search 按学期筛选有效班级。"
                    : "Use catalog_course_section_list with jwId for complete history or catalog_section_search with courseJwId and semesterId for active sections.",
              }
            : {
                error: "not_found",
                message: "Course not found",
                hint: "Use catalog_course_search to find a valid course jwId.",
              }),
          found: Boolean(course),
          course,
        },
        { mode },
      );
    },
  );

  server.registerTool(
    "catalog_section_get",
    {
      description:
        "Fetch a section by USTC JW section ID. Full mode includes teachers, semester, exams and schedules with localized rooms or custom venues.",
      inputSchema: {
        jwId: z.number().int().positive(),
        ...detailFields,
      },
    },
    async ({ jwId, locale, mode }) => {
      const section = await findSectionDetailByJwId(jwId, locale);
      return section
        ? jsonToolResult({ found: true, section }, { mode })
        : sectionNotFoundToolResult(jwId, mode);
    },
  );

  server.registerTool(
    "catalog_section_search",
    {
      description:
        "Find public teaching sections. Pass search for a course name or section code, or use course, semester, campus, department, teacher or ID filters. " +
        "Use the returned section jwId for details, schedules, exams or subscriptions.",
      inputSchema: z
        .strictObject({
          ...sectionAdvancedFilters.shape,
          courseId: catalogId.optional(),
          courseJwId: catalogId.optional(),
          semesterId: catalogId.optional(),
          semesterJwId: catalogId.optional(),
          campusId: catalogId.optional(),
          departmentId: catalogId.optional(),
          teacherId: catalogId.optional(),
          teacherCode: z.string().trim().min(1).optional(),
          ids: catalogIds.optional(),
          jwIds: catalogIds.optional(),
          search: catalogSearchSchema.optional(),
          ...paginationFields,
          ...detailFields,
        })
        .superRefine(validateNumericFilters),
    },
    async ({ page, limit, locale, mode, ...filters }) =>
      sectionListToolResult(
        await listSectionSummaries({
          filters,
          locale,
          pagination: { page, pageSize: limit },
        }),
        mode,
      ),
  );
  server.registerTool(
    "catalog_teacher_search",
    {
      description:
        "Find teachers. Pass search for a name or code, or filter by departmentId. Use the returned id or code to filter catalog_section_search or catalog_schedule_list.",
      inputSchema: z
        .strictObject({
          ...teacherAdvancedFilters.shape,
          departmentId: catalogId.optional(),
          search: catalogSearchSchema.optional(),
          ...paginationFields,
          ...detailFields,
        })
        .superRefine(validateNumericFilters),
    },
    async ({ page, limit, locale, mode, ...filters }) =>
      jsonToolResult(
        await listTeacherSummaries({
          filters,
          locale,
          pagination: { page, pageSize: limit },
        }),
        { mode },
      ),
  );

  server.registerTool(
    "catalog_teacher_get",
    {
      description:
        "Fetch one detailed teacher by numeric ID, including department, the 20 most recent sections, and complete section count. Use catalog_teacher_section_list to page through all offerings, including retired ones.",
      inputSchema: {
        id: z.number().int().positive(),
        ...detailFields,
      },
    },
    async ({ id, locale, mode }) => {
      const teacher = await findTeacherDetailById(id, locale);
      return jsonToolResult(
        {
          success: Boolean(teacher),
          ...(!teacher && {
            error: "not_found",
            message: "Teacher not found",
            hint: "Use catalog_teacher_search to find a valid teacher id.",
          }),
          found: Boolean(teacher),
          teacher,
        },
        { mode },
      );
    },
  );
  registerCourseSectionMatchTools(server);
}
