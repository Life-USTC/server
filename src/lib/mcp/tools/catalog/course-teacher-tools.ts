import * as z from "zod";
import {
  catalogId,
  teacherAdvancedFilters,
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
  getTeacherByIdTool,
  searchTeachersTool,
} from "./course-teacher-tool-handlers";

export function registerCourseTeacherTools(server: McpToolRegistrar) {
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
        "Fetch one detailed teacher by numeric ID, including department, the 20 most recent sections, and complete section count. Use catalog_teacher_section_list to page through all offerings, including retired ones.",
      inputSchema: {
        id: z.number().int().positive(),
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
      },
    },
    getTeacherByIdTool,
  );
}
