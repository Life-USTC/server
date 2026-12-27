import * as z from "zod";
import { projectAuthenticatedUserProfile } from "@/features/profile/lib/account-profile-projection";
import { findAuthenticatedUserProfileById } from "@/features/profile/server/profile-read-model";
import {
  getUserProfileById,
  getUserProfileByUsername,
} from "@/features/profile/server/user-profile-page-data";
import { listOAuthClientActivityPage } from "@/features/settings/server/account-activity";
import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import { OAUTH_EMAIL_SCOPE } from "@/lib/oauth/constants";
import { jsonToolResult, mcpModeInputSchema } from "../_shared/helpers";
import { ownedJsonTools } from "../_shared/owned-tools";
import { registerTodoTools } from "./todo-tools";

export function registerProfileTools(server: McpToolRegistrar) {
  const tool = ownedJsonTools(server);
  tool(
    "account_profile_get",
    "Return the authenticated user's Life@USTC profile. Email is included only with the standard email scope; administrative status is never disclosed to OAuth clients.",
    { mode: mcpModeInputSchema },
    async (userId, _query, auth) => {
      const user = await findAuthenticatedUserProfileById(userId);
      return user
        ? projectAuthenticatedUserProfile(user, {
            email: auth?.scopes.includes(OAUTH_EMAIL_SCOPE) ?? false,
            adminStatus: false,
          })
        : { success: false, error: "not_found", message: "User not found" };
    },
  );
  tool(
    "account_client_activity_list",
    "List security-relevant activity performed by this OAuth client for the authenticated user. Other clients, network addresses, devices, grants, and sessions are never returned.",
    {
      cursor: z.string().max(256).optional(),
      limit: z.number().int().min(1).max(50).default(30),
      mode: mcpModeInputSchema,
    },
    (userId, query, auth) => {
      if (!auth?.clientId || auth.clientId === "unknown") {
        throw new Error("Authenticated OAuth client context is missing");
      }
      const grantId = auth.extra?.grantId;
      if (typeof grantId !== "string" || !grantId) {
        throw new Error("Authenticated OAuth grant context is missing");
      }
      return listOAuthClientActivityPage(
        { userId, clientId: auth.clientId, grantId },
        query,
      );
    },
  );

  server.registerTool(
    "community_user_get",
    {
      description:
        "Return a public Life@USTC user profile by username or user ID, including visible stats and contribution heatmap data.",
      inputSchema: {
        identifier: z.string().trim().min(1),
        mode: mcpModeInputSchema,
      },
    },
    async ({ identifier, mode }) => {
      const profile =
        (await getUserProfileByUsername(identifier.toLowerCase())) ??
        (await getUserProfileById(identifier));
      return jsonToolResult(
        profile
          ? { found: true, ...profile }
          : {
              success: false,
              found: false,
              error: "not_found",
              message: "User not found",
            },
        { mode },
      );
    },
  );
  registerTodoTools(server);
}
