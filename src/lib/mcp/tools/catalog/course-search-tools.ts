import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import {
  CATALOG_ID_LIST_MAX_ITEMS,
  CATALOG_MAX_PAGE,
  CATALOG_SEARCH_MAX_LENGTH,
  CATALOG_SEARCH_MIN_LENGTH,
} from "@/features/catalog/lib/catalog-list-query";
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
        "Find public courses. Pass search for a Chinese/English name or course code; use the returned id or jwId to filter catalog_section_search.",
      inputSchema: z.strictObject({
        search: z
          .string()
          .trim()
          .min(CATALOG_SEARCH_MIN_LENGTH)
          .max(CATALOG_SEARCH_MAX_LENGTH)
          .optional(),
        educationLevelId: z.number().int().positive().optional(),
        categoryId: z.number().int().positive().optional(),
        classTypeId: z.number().int().positive().optional(),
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
        "Get a course by JW ID with a teaching-section count. Full mode adds up to 20 recent sections. Use catalog_section_search for a term or a specific page.",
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
        "Find public teaching sections. Pass search for a course name or section code, or use course, semester, campus, department, teacher or ID filters. " +
        "Use the returned section jwId for details, schedules, exams or subscriptions.",
      inputSchema: z.strictObject({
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
        search: z
          .string()
          .trim()
          .min(CATALOG_SEARCH_MIN_LENGTH)
          .max(CATALOG_SEARCH_MAX_LENGTH)
          .optional(),
        page: z.number().int().min(1).max(CATALOG_MAX_PAGE).default(1),
        limit: z.number().int().min(1).max(100).default(20),
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
      }),
    },
    searchSectionsTool,
  );
}
