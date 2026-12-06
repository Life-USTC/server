import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import {
  courseAdvancedFilters,
  sectionAdvancedFilters,
  validateNumericFilters,
} from "@/features/catalog/lib/catalog-advanced-filters";
import {
  CATALOG_ID_LIST_MAX_ITEMS,
  CATALOG_MAX_PAGE,
} from "@/features/catalog/lib/catalog-list-query";
import { catalogSearchSchema } from "@/features/catalog/lib/catalog-search-schema";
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

export function registerCourseSearchTools(server: McpServer) {
  server.registerTool(
    "catalog_course_search",
    {
      description:
        "Search public courses by Chinese/English name, course code, education level, category, or class type. Use this before catalog_section_search when starting from a course name.",
      inputSchema: z
        .object({
          ...courseAdvancedFilters.shape,
          search: catalogSearchSchema.optional(),
          educationLevelId: z.number().int().positive().optional(),
          categoryId: z.number().int().positive().optional(),
          classTypeId: z.number().int().positive().optional(),
          page: z.number().int().min(1).max(CATALOG_MAX_PAGE).default(1),
          limit: z.number().int().min(1).max(100).default(20),
          locale: mcpLocaleInputSchema,
          mode: mcpModeInputSchema,
        })
        .superRefine(validateNumericFilters),
    },
    searchCoursesTool,
  );

  server.registerTool(
    "catalog_course_get",
    {
      description:
        "Fetch one detailed course by USTC JW course ID, with its 20 most recent sections and complete section count.",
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
        "Fetch one detailed section by USTC JW section ID, including course, teachers, semester, schedules, exams, and homeworks.",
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
        "Search public sections by course, semester, campus, department, teacher, IDs, or text. " +
        "Use this to find a section jwId before subscription or section-scoped schedule/homework/exam calls.",
      inputSchema: z
        .object({
          ...sectionAdvancedFilters.shape,
          courseId: z.number().int().positive().optional(),
          courseJwId: z.number().int().positive().optional(),
          semesterId: z.number().int().positive().optional(),
          semesterJwId: z.number().int().positive().optional(),
          campusId: z.number().int().positive().optional(),
          departmentId: z.number().int().positive().optional(),
          teacherId: z.number().int().positive().optional(),
          teacherCode: z.string().trim().min(1).optional(),
          ids: z
            .array(z.number().int().positive())
            .max(CATALOG_ID_LIST_MAX_ITEMS)
            .optional(),
          jwIds: z
            .array(z.number().int().positive())
            .max(CATALOG_ID_LIST_MAX_ITEMS)
            .optional(),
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
