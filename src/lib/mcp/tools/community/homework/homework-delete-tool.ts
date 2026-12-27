import * as z from "zod";
import { deleteHomework } from "@/features/homeworks/server/homework-mutations";
import { attributionFromMcpAuthInfo } from "@/lib/audit/principal-attribution";
import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import {
  getUserId,
  jsonToolResult,
  mcpModeInputSchema,
  resolveMcpMode,
} from "@/lib/mcp/tools/_shared/helpers";

export function registerDeleteHomeworkOnSectionTool(server: McpToolRegistrar) {
  server.registerTool(
    "community_section_homework_delete",
    {
      description:
        "Delete a homework by ID. Requires the unsuspended signed-in creator. Administrator accounts cannot delete other users' homework through this tool; use the admin moderation surface.",
      inputSchema: {
        homeworkId: z.string().trim().min(1),
        mode: mcpModeInputSchema,
      },
    },
    async ({ homeworkId, mode }, extra) => {
      const resolvedMode = resolveMcpMode(mode);
      const userId = getUserId(extra.http?.authInfo);
      const result = await deleteHomework({
        audit: extra.http?.authInfo
          ? (attributionFromMcpAuthInfo(extra.http?.authInfo) ?? undefined)
          : undefined,
        homeworkId,
        userId,
      });

      if (!result.ok) {
        if (result.error === "not_found") {
          return jsonToolResult(
            {
              success: false,
              error: "not_found",
              message: "Homework not found",
              hint: "Use community_section_homework_list or workspace_homework_list to confirm the homeworkId before deleting it.",
            },
            { mode: resolvedMode },
          );
        }
        if (result.error === "suspended") {
          return jsonToolResult(
            {
              success: false,
              error: "suspended",
              message: "Suspended",
              reason: "reason" in result ? (result.reason ?? null) : null,
            },
            { mode: resolvedMode },
          );
        }
        return jsonToolResult(
          {
            success: false,
            error: "forbidden",
            message: "Forbidden",
          },
          { mode: resolvedMode },
        );
      }

      return jsonToolResult(
        {
          success: true,
          deletedId: homeworkId,
          alreadyDeleted: result.alreadyDeleted,
        },
        { mode: resolvedMode },
      );
    },
  );
}
