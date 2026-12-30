import { z } from "zod";
import {
  getSavedItemState,
  listSavedItems,
  readableSavedTypes,
  savedItemRequirement,
  setSavedItem,
} from "@/features/saved-items/server/saved-items";
import {
  savedItemId,
  savedItemQuery,
  savedItemType,
  savedTarget,
} from "@/features/saved-items/server/schema";
import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import {
  getUserId,
  jsonToolResult,
  mcpLocaleInputSchema,
  mcpModeInputSchema,
  resolveMcpMode,
} from "@/lib/mcp/tools/_shared/helpers";

import {
  expandScopeClaim,
  hasRequiredFeatureScope,
} from "@/lib/oauth/scope-registry";

function missingScope() {
  return jsonToolResult({
    success: false,
    error: "This favorite also requires its subscription permission.",
  });
}

export function registerSavedItems(server: McpToolRegistrar) {
  server.registerTool(
    "workspace_saved_item_list",
    {
      description:
        "Search your favorites, most recent first. Results include only types authorized by the corresponding grants.",
      inputSchema: {
        ...savedItemQuery.shape,
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
      },
    },
    async ({ mode, locale, ...query }, extra) => {
      const auth = extra.http?.authInfo;
      const allowed = readableSavedTypes({
        kind: "oauth",
        scopes: expandScopeClaim(auth?.scopes),
      });
      if (query.type && !allowed.includes(query.type)) return missingScope();
      return jsonToolResult(
        await listSavedItems(
          getUserId(auth),
          query,
          locale ?? "zh-cn",
          allowed,
        ),
        { mode: resolveMcpMode(mode) },
      );
    },
  );

  const targetInputs = {
    type: savedItemType,
    id: savedItemId.describe(
      "Public detail ID: course or section jwId, teacher id, Young event youngId, organizer ID, publication id or room map code.",
    ),
    mode: mcpModeInputSchema,
  };
  server.registerTool(
    "workspace_saved_item_get",
    {
      description:
        "Check a favorite. Classes and Young records require their subscription read permission.",
      inputSchema: targetInputs,
    },
    async ({ mode, ...args }, extra) => {
      const target = savedTarget.safeParse(args);
      if (!target.success)
        return jsonToolResult({
          success: false,
          error: "Invalid saved item target",
        });
      if (
        !hasRequiredFeatureScope(
          expandScopeClaim(extra.http?.authInfo?.scopes),
          savedItemRequirement(target.data.type, "read"),
        )
      )
        return missingScope();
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
        "Save (true) or remove (false) one favorite after confirmation. A class changes the personal timetable, an event includes reminders, and an organizer supplies updates. These targets require subscription write permission. Never registers with the university. Safe to repeat.",
      inputSchema: { ...targetInputs, saved: z.boolean() },
    },
    async ({ mode, saved, ...args }, extra) => {
      const target = savedTarget.safeParse(args);
      if (!target.success)
        return jsonToolResult({
          success: false,
          error: "Invalid saved item target",
        });
      if (
        !hasRequiredFeatureScope(
          expandScopeClaim(extra.http?.authInfo?.scopes),
          savedItemRequirement(target.data.type, "write"),
        )
      )
        return missingScope();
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
