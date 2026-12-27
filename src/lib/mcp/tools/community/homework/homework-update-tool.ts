import * as z from "zod";
import {
  homeworkDateInputSchema,
  homeworkDescriptionInputSchema,
  homeworkTitleSchema,
} from "@/features/homeworks/lib/homework-schema";
import { MCP_HOMEWORK_STYLE_GUIDE } from "@/features/homeworks/lib/homework-style-guide";
import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import {
  mcpLocaleInputSchema,
  mcpModeInputSchema,
} from "@/lib/mcp/tools/_shared/helpers";
import { updateHomeworkOnSectionTool } from "./homework-update-tool-handler";

export function registerUpdateHomeworkOnSectionTool(server: McpToolRegistrar) {
  server.registerTool(
    "community_section_homework_update",
    {
      description:
        "Update a homework by ID and optionally replace/upsert its description. Requires collaborator permissions and unsuspended user. " +
        MCP_HOMEWORK_STYLE_GUIDE,
      inputSchema: {
        homeworkId: z.string().trim().min(1),
        title: homeworkTitleSchema.optional(),
        description: homeworkDescriptionInputSchema,
        isMajor: z.boolean().optional(),
        requiresTeam: z.boolean().optional(),
        publishedAt: homeworkDateInputSchema,
        submissionStartAt: homeworkDateInputSchema,
        submissionDueAt: homeworkDateInputSchema,
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
      },
    },
    updateHomeworkOnSectionTool,
  );
}
