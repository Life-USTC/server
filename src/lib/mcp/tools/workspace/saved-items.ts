import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import {
  getSavedItemState,
  listSavedItems,
  setSavedItem,
} from "@/features/saved-items/server/saved-items";
import {
  savedItemId,
  savedItemQuery,
  savedItemType,
  savedTarget,
} from "@/features/saved-items/server/schema";
import {
  getUserId,
  jsonToolResult,
  mcpLocaleInputSchema,
  mcpModeInputSchema,
  resolveMcpMode,
} from "@/lib/mcp/tools/_shared/helpers";

export function registerSavedItems(server: McpServer) {
  server.registerTool(
    "workspace_saved_item_list",
    {
      description:
        "Search only your bookmarks, most recent first. Filter by target type. Joining a schedule, following an organizer or pinning a site does not bookmark it.",
      inputSchema: {
        ...savedItemQuery.shape,
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
      },
    },
    async ({ mode, locale, ...query }, extra) =>
      jsonToolResult(
        await listSavedItems(getUserId(extra.http?.authInfo), query, locale),
        { mode: resolveMcpMode(mode) },
      ),
  );

  const targetInputs = {
    type: savedItemType,
    id: savedItemId.describe(
      "Public detail ID: course or section jwId, teacher id, Young event youngId, publication id or room map code.",
    ),
    mode: mcpModeInputSchema,
  };
  server.registerTool(
    "workspace_saved_item_get",
    {
      description: "Check if a particular public record is in your bookmarks.",
      inputSchema: targetInputs,
    },
    async ({ mode, ...args }, extra) => {
      const target = savedTarget.safeParse(args);
      if (!target.success)
        return jsonToolResult({
          success: false,
          error: "Invalid saved item target",
        });
      return jsonToolResult(
        await getSavedItemState(getUserId(extra.http?.authInfo), target.data),
        { mode: resolveMcpMode(mode) },
      );
    },
  );
  server.registerTool(
    "workspace_saved_item_set",
    {
      description:
        "Save (true) or remove (false) one bookmark after confirmation. Does not change enrollment, schedules, follows or notifications. Safe to repeat.",
      inputSchema: { ...targetInputs, saved: z.boolean() },
    },
    async ({ mode, saved, ...args }, extra) => {
      const target = savedTarget.safeParse(args);
      if (!target.success)
        return jsonToolResult({
          success: false,
          error: "Invalid saved item target",
        });
      const result = await setSavedItem(
        getUserId(extra.http?.authInfo),
        target.data,
        saved,
      );
      return jsonToolResult(
        result ?? { success: false, error: "Saved item target not found" },
        { mode: resolveMcpMode(mode) },
      );
    },
  );
}
