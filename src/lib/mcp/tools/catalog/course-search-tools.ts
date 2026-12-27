import * as z from "zod";
import {
  catalogId,
  catalogIds,
  courseAdvancedFilters,
  sectionAdvancedFilters,
  validateNumericFilters,
} from "@/features/catalog/lib/catalog-advanced-filters";
import { CATALOG_MAX_PAGE } from "@/features/catalog/lib/catalog-list-query";
import { catalogSearchSchema } from "@/features/catalog/lib/catalog-search-schema";
import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import {
  mcpLocaleInputSchema,
  mcpModeInputSchema,
} from "@/lib/mcp/tools/_shared/helpers";
import {
  getCourseByJwIdTool,
  searchCoursesTool,
} from "./course-search-course-tool-handlers";
import {
  getSectionByJwIdTool,
  searchSectionsTool,
} from "./course-search-section-tool-handlers";

export function registerCourseSearchTools(server: McpToolRegistrar) {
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
        page: z.number().int().min(1).max(CATALOG_MAX_PAGE).default(1),
        limit: z.number().int().min(1).max(100).default(20),
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
      }),
    },
    searchCoursesTool,
  );

  server.registerTool(
    "catalog_course_get",
    {
      description:
        "Get a course by JW ID with a teaching-section count. Full mode adds up to 20 recent sections. Use catalog_course_section_list for complete history or catalog_section_search for active offerings in a term.",
      inputSchema: {
        jwId: z.number().int().positive(),
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
      },
    },
    getCourseByJwIdTool,
  );

  server.registerTool(
    "catalog_section_get",
    {
      description:
        "Fetch a section by USTC JW section ID. Full mode includes teachers, semester, exams and schedules with localized rooms or custom venues.",
      inputSchema: {
        jwId: z.number().int().positive(),
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
      },
    },
    getSectionByJwIdTool,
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
          page: z.number().int().min(1).max(CATALOG_MAX_PAGE).default(1),
          limit: z.number().int().min(1).max(100).default(20),
          locale: mcpLocaleInputSchema,
          mode: mcpModeInputSchema,
        })
        .superRefine(validateNumericFilters),
    },
    searchSectionsTool,
  );
}
