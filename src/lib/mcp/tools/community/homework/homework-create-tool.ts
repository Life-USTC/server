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
import { createHomeworkOnSectionTool } from "./homework-create-tool-handler";

export function registerCreateHomeworkOnSectionTool(server: McpToolRegistrar) {
  server.registerTool(
    "community_section_homework_create",
    {
      description:
        "Create a homework under one section by section JW ID. Requires unsuspended signed-in user; does not mutate JW/import facts. " +
        MCP_HOMEWORK_STYLE_GUIDE,
      inputSchema: {
        sectionJwId: z.number().int().positive(),
        title: homeworkTitleSchema,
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
    createHomeworkOnSectionTool,
  );
}
