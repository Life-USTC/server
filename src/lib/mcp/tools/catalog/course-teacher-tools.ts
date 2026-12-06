import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import {
  teacherAdvancedFilters,
  validateNumericFilters,
} from "@/features/catalog/lib/catalog-advanced-filters";
import { CATALOG_MAX_PAGE } from "@/features/catalog/lib/catalog-list-query";
import { catalogSearchSchema } from "@/features/catalog/lib/catalog-search-schema";
import {
  mcpLocaleInputSchema,
  mcpModeInputSchema,
} from "@/lib/mcp/tools/_shared/helpers";
import {
  getTeacherByIdTool,
  searchTeachersTool,
} from "./course-teacher-tool-handlers";

export function registerCourseTeacherTools(server: McpServer) {
  server.registerTool(
    "catalog_teacher_search",
    {
      description:
        "Search teachers by department or name/code. Use the returned id/code to filter catalog_section_search or catalog_schedule_list.",
      inputSchema: z
        .object({
          ...teacherAdvancedFilters.shape,
          departmentId: z.number().int().positive().optional(),
          search: catalogSearchSchema.optional(),
          page: z.number().int().min(1).max(CATALOG_MAX_PAGE).default(1),
          limit: z.number().int().min(1).max(100).default(20),
          locale: mcpLocaleInputSchema,
          mode: mcpModeInputSchema,
        })
        .superRefine(validateNumericFilters),
    },
    searchTeachersTool,
  );

  server.registerTool(
    "catalog_teacher_get",
    {
      description:
        "Fetch one detailed teacher by numeric ID, including department, the 20 most recent sections, and complete section count.",
      inputSchema: {
        id: z.number().int().positive(),
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
      },
    },
    getTeacherByIdTool,
  );
}
