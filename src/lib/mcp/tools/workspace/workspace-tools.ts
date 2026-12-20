import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import { CATALOG_MAX_PAGE } from "@/features/catalog/lib/catalog-list-query";
import {
  listWorkspaceNotifications,
  personalInboxAccess,
  readWorkspaceNotification,
} from "@/features/workspace/server/workspace-notification-service";
import {
  anchorTimeInputSchema,
  getUserId,
  jsonToolResult,
  mcpLocaleInputSchema,
  mcpModeInputSchema,
  resolveMcpMode,
} from "@/lib/mcp/tools/_shared/helpers";
import { expandScopeClaim } from "@/lib/oauth/scope-registry";
import { registerReminderTools } from "./reminder-tools";
import { registerSavedItems } from "./saved-items";
import {
  listCatalogLinksTool,
  listWorkspaceLinkPinsTool,
  setWorkspaceLinkPinStateTool,
} from "./workspace-link-tool-actions";
import {
  getNextClassTool,
  getUpcomingDeadlinesTool,
  getWorkspaceTool,
} from "./workspace-tool-actions";

function mcpInboxAccess(scopes?: string[]) {
  return personalInboxAccess({
    kind: "oauth",
    scopes: expandScopeClaim(scopes),
  });
}

export function registerWorkspaceTools(server: McpServer) {
  registerReminderTools(server);
  registerSavedItems(server);
  server.registerTool(
    "workspace_notification_list",
    {
      description:
        "List campus changes, reminders and authorized notice matches. Delivery mode excludes keyword subscriptions and includes actionable unread reminders covered by a change.",
      inputSchema: {
        unread: z.boolean().optional(),
        delivery: z.boolean().optional(),
        page: z.number().int().min(1).max(100000).optional(),
        pageSize: z.number().int().min(1).max(100).optional(),
        mode: mcpModeInputSchema,
      },
    },
    async (args, extra) =>
      jsonToolResult(
        await listWorkspaceNotifications(getUserId(extra.http?.authInfo), {
          ...args,
          ...mcpInboxAccess(extra.http?.authInfo?.scopes),
        }),
        { mode: resolveMcpMode(args.mode) },
      ),
  );
  server.registerTool(
    "workspace_notification_read",
    {
      description: "Mark one campus notification read in your inbox.",
      inputSchema: {
        id: z.string().trim().min(1).max(200),
        mode: mcpModeInputSchema,
      },
    },
    async (args, extra) =>
      jsonToolResult(
        await readWorkspaceNotification(
          getUserId(extra.http?.authInfo),
          args.id,
          mcpInboxAccess(extra.http?.authInfo?.scopes),
        ),
        { mode: resolveMcpMode(args.mode) },
      ),
  );
  server.registerTool(
    "workspace_snapshot_get",
    {
      description:
        "Single-call snapshot: current courses, next class, upcoming deadlines, todo count, and preferred shuttle. " +
        "Start here for most assistant workflows before fanning out to specific tools. " +
        "If subscriptions.totalCount exceeds currentSemesterCount, past-term subscriptions still exist; use workspace_subscription_list and semester-scoped personal list tools for history.",
      inputSchema: {
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
        atTime: anchorTimeInputSchema
          .optional()
          .describe(
            "Override the reference time for next class, deadlines, events, current semester, and preferred shuttle. Defaults to now.",
          ),
      },
    },
    getWorkspaceTool,
  );

  server.registerTool(
    "workspace_schedule_next",
    {
      description:
        "Focused extract for 'what is my next class?' from subscribed sections. " +
        "Prefer workspace_snapshot_get when deadlines, todos, or bus context are also needed. " +
        "Default mode compacts schedule payloads; use full mode for raw nested room and teacher fields.",
      inputSchema: {
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
        atTime: anchorTimeInputSchema
          .optional()
          .describe(
            "Override the reference time for the next-class lookup. Defaults to now.",
          ),
      },
    },
    getNextClassTool,
  );

  server.registerTool(
    "workspace_deadline_list",
    {
      description:
        "List upcoming homework deadlines, exams, and due todos in time order. " +
        "Reuse range.fromMs as atTime when requesting subsequent pages.",
      inputSchema: {
        dayLimit: z.number().int().min(1).max(30).default(7),
        atTime: anchorTimeInputSchema
          .optional()
          .describe(
            "Override the reference time for the deadline window. Defaults to now. Accepts Unix milliseconds, YYYY-MM-DD, or ISO 8601 with offset.",
          ),
        page: z.number().int().min(1).max(CATALOG_MAX_PAGE).default(1),
        limit: z.number().int().min(1).max(100).default(20),
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
      },
    },
    getUpcomingDeadlinesTool,
  );

  server.registerTool(
    "catalog_link_list",
    {
      description:
        "Find official USTC and campus service links. Pass query to search; use page and limit to browse more matches.",
      inputSchema: {
        locale: mcpLocaleInputSchema,
        query: z
          .string()
          .trim()
          .max(80)
          .optional()
          .describe(
            "Optional search query matched against title, description, and pinyin fields.",
          ),
        page: z.number().int().min(1).max(CATALOG_MAX_PAGE).default(1),
        limit: z.number().int().min(1).max(100).default(20),
        mode: mcpModeInputSchema,
      },
    },
    listCatalogLinksTool,
  );

  server.registerTool(
    "workspace_link_pin_list",
    {
      description: "List campus link slugs pinned by the authenticated user.",
      inputSchema: { mode: mcpModeInputSchema },
    },
    listWorkspaceLinkPinsTool,
  );

  server.registerTool(
    "workspace_link_pin_set",
    {
      description:
        "Pin or unpin one USTC catalog link for the authenticated user.",
      inputSchema: {
        slug: z
          .string()
          .trim()
          .min(1)
          .describe("Campus link slug from catalog_link_list."),
        action: z.enum(["pin", "unpin"]).describe("Pin or unpin the link."),
        mode: mcpModeInputSchema,
      },
    },
    setWorkspaceLinkPinStateTool,
  );
}
