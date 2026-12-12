import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import {
  CATALOG_MAX_PAGE,
  CATALOG_SEARCH_MAX_LENGTH,
  CATALOG_SEARCH_MIN_LENGTH,
} from "@/features/catalog/lib/catalog-list-query";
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
        "Find teachers. Pass search for a name or code, or filter by departmentId. Use the returned id or code to filter catalog_section_search or catalog_schedule_list.",
      inputSchema: z.strictObject({
        departmentId: z.number().int().positive().optional(),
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
