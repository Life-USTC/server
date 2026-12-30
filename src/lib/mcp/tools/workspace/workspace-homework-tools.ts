import * as z from "zod";
import { listSubscribedHomeworkItems } from "@/features/subscriptions/server/subscription-homework-page";
import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import {
  getUserId,
  jsonToolResult,
  mcpLocaleInputSchema,
  mcpModeInputSchema,
  resolveMcpMode,
} from "@/lib/mcp/tools/_shared/helpers";
import { setMyHomeworkCompletionTool } from "./workspace-homework-completion-tool";

export function registerWorkspaceHomeworkTools(server: McpToolRegistrar) {
  server.registerTool(
    "workspace_homework_list",
    {
      description:
        "List assignments across your saved sections in all semesters, including your personal completion state and comment count. " +
        "Use community_section_homework_list for a single section's homeworks without completion state. " +
        "Pass semesterId to list homeworks from a specific semester (e.g. a previous semester).",
      inputSchema: {
        completed: z.boolean().optional(),
        limit: z.number().int().min(1).max(200).default(100),
        semesterId: z.number().int().min(1).optional(),
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
      },
    },
    async ({ completed, limit, semesterId, locale, mode }, extra) => {
      const resolvedMode = resolveMcpMode(mode);
      const userId = getUserId(extra.http?.authInfo);
      const homeworks = await listSubscribedHomeworkItems(userId, {
        locale,
        completed,
        limit,
        semesterId,
      });
      return jsonToolResult({ homeworks }, { mode: resolvedMode });
    },
  );

  server.registerTool(
    "workspace_homework_completion_set",
    {
      description:
        "Mark a homework as completed or incomplete. Pass completed: false to revert to incomplete.",
      inputSchema: {
        homeworkId: z.string().trim().min(1),
        completed: z.boolean(),
        mode: mcpModeInputSchema,
      },
    },
    setMyHomeworkCompletionTool,
  );
}
