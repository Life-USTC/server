import * as z from "zod";
import { findSectionPublicContextByJwId } from "@/features/catalog/server/course-section-queries";
import { listSectionHomeworkItems } from "@/features/homeworks/server/homework-list-read-model";
import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import {
  jsonToolResult,
  mcpLocaleInputSchema,
  mcpModeInputSchema,
  resolveMcpMode,
} from "@/lib/mcp/tools/_shared/helpers";
import { sectionNotFoundToolResult } from "@/lib/mcp/tools/_shared/section-tool-shared";
import { registerCreateHomeworkOnSectionTool } from "./homework-create-tool";
import { registerDeleteHomeworkOnSectionTool } from "./homework-delete-tool";
import { registerUpdateHomeworkOnSectionTool } from "./homework-update-tool";

export function registerSectionHomeworkTools(server: McpToolRegistrar) {
  server.registerTool(
    "community_section_homework_list",
    {
      description:
        "Homeworks for one section by JW ID. Includes viewer completion state when authenticated. " +
        "Use workspace_homework_list for all your saved sections.",
      inputSchema: {
        sectionJwId: z.number().int().positive(),
        includeDeleted: z.boolean().default(false),
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
      },
    },
    async ({ sectionJwId, includeDeleted, locale, mode }, extra) => {
      const resolvedMode = resolveMcpMode(mode);
      const section = await findSectionPublicContextByJwId(sectionJwId, locale);

      if (!section) {
        return sectionNotFoundToolResult(sectionJwId, mode);
      }

      const viewerUserId =
        typeof extra.http?.authInfo?.extra?.userId === "string"
          ? extra.http?.authInfo.extra.userId
          : null;
      const homeworkItems = await listSectionHomeworkItems({
        includeDeleted,
        sectionIds: [section.id],
        userId: viewerUserId,
      });
      const scopedHomeworkItems = homeworkItems.map(
        ({
          createdById: _createdById,
          updatedById: _updatedById,
          deletedById: _deletedById,
          ...homework
        }) => homework,
      );

      return jsonToolResult(
        {
          found: true,
          section,
          homeworks: scopedHomeworkItems,
        },
        {
          mode: resolvedMode,
        },
      );
    },
  );

  registerCreateHomeworkOnSectionTool(server);
  registerUpdateHomeworkOnSectionTool(server);
  registerDeleteHomeworkOnSectionTool(server);
}
