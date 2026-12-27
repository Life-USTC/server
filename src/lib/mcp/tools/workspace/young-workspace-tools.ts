import { z } from "zod";
import {
  listYoungNotifications,
  readYoungNotification,
} from "@/features/young/server/young-notification-service";
import {
  getYoungEventSubscription,
  getYoungOrganizerSubscription,
  listYoungEventSubscriptions,
  listYoungOrganizerSubscriptions,
  setYoungEventSubscription,
  setYoungOrganizerSubscription,
  YoungSubscriptionNotFoundError,
} from "@/features/young/server/young-subscription-service";
import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import {
  getUserId,
  jsonToolResult,
  mcpModeInputSchema,
  resolveMcpMode,
} from "../_shared/helpers";

async function youngSubscriptionToolResult(
  action: () => Promise<unknown>,
  mode: z.infer<typeof mcpModeInputSchema>,
) {
  try {
    return jsonToolResult(await action(), { mode: resolveMcpMode(mode) });
  } catch (error) {
    if (!(error instanceof YoungSubscriptionNotFoundError)) throw error;
    return jsonToolResult(
      { success: false, error: "not_found", message: error.message },
      { mode: resolveMcpMode(mode) },
    );
  }
}

const id = z.string().trim().min(1).max(200);
const page = {
  page: z.number().int().min(1).max(100000).optional(),
  pageSize: z.number().int().min(1).max(100).optional(),
  mode: mcpModeInputSchema,
};

export function registerYoungWorkspaceTools(server: McpToolRegistrar) {
  server.registerTool(
    "workspace_young_organizer_subscription_get",
    {
      description: "Check whether an organizer is in your favorites.",
      inputSchema: { organizerId: id, mode: mcpModeInputSchema },
    },
    async (args, extra) =>
      jsonToolResult(
        await getYoungOrganizerSubscription(
          getUserId(extra.http?.authInfo),
          args.organizerId,
        ),
        { mode: resolveMcpMode(args.mode) },
      ),
  );
  server.registerTool(
    "workspace_young_event_subscription_list",
    {
      description:
        "List Young activities you saved directly and their reminder settings.",
      inputSchema: page,
    },
    async (args, extra) =>
      jsonToolResult(
        await listYoungEventSubscriptions(
          getUserId(extra.http?.authInfo),
          args,
        ),
        { mode: resolveMcpMode(args.mode) },
      ),
  );
  server.registerTool(
    "workspace_young_event_subscription_get",
    {
      description:
        "Check whether an activity is saved and read its reminder settings.",
      inputSchema: { youngId: id, mode: mcpModeInputSchema },
    },
    async (args, extra) =>
      jsonToolResult(
        await getYoungEventSubscription(
          getUserId(extra.http?.authInfo),
          args.youngId,
        ),
        { mode: resolveMcpMode(args.mode) },
      ),
  );
  server.registerTool(
    "workspace_young_event_subscription_set",
    {
      description:
        "Save or remove a Young activity. Saving adds timed activities to your calendar and enables signup, deadline (24h) and start (1h) reminders by default. Omitted settings preserve existing choices. Registration is separate.",
      inputSchema: {
        youngId: id,
        subscribed: z.boolean(),
        remindSignup: z.boolean().optional(),
        remindDeadline: z.boolean().optional(),
        remindStart: z.boolean().optional(),
        mode: mcpModeInputSchema,
      },
    },
    async ({ youngId, subscribed, mode, ...settings }, extra) =>
      youngSubscriptionToolResult(
        () =>
          setYoungEventSubscription(
            getUserId(extra.http?.authInfo),
            youngId,
            subscribed,
            settings,
          ),
        mode,
      ),
  );
  server.registerTool(
    "workspace_young_organizer_subscription_list",
    { description: "List favorite Young organizers.", inputSchema: page },
    async (args, extra) =>
      jsonToolResult(
        await listYoungOrganizerSubscriptions(
          getUserId(extra.http?.authInfo),
          args,
        ),
        { mode: resolveMcpMode(args.mode) },
      ),
  );
  server.registerTool(
    "workspace_young_organizer_subscription_set",
    {
      description:
        "Save or remove a school or legacy Young organizer by catalog ID for updates. Save individual activities to add them to your calendar.",
      inputSchema: {
        organizerId: id,
        subscribed: z.boolean(),
        mode: mcpModeInputSchema,
      },
    },
    async (args, extra) =>
      youngSubscriptionToolResult(
        () =>
          setYoungOrganizerSubscription(
            getUserId(extra.http?.authInfo),
            args.organizerId,
            args.subscribed,
          ),
        args.mode,
      ),
  );
  server.registerTool(
    "workspace_young_notification_list",
    {
      description:
        "List current activity reminders, changes and organizer digests; expired reminders are excluded.",
      inputSchema: { ...page, unread: z.boolean().optional() },
    },
    async (args, extra) =>
      jsonToolResult(
        await listYoungNotifications(getUserId(extra.http?.authInfo), args),
        { mode: resolveMcpMode(args.mode) },
      ),
  );
  server.registerTool(
    "workspace_young_notification_read",
    {
      description: "Mark one own activity notification read, idempotently.",
      inputSchema: { id, mode: mcpModeInputSchema },
    },
    async (args, extra) =>
      jsonToolResult(
        await readYoungNotification(getUserId(extra.http?.authInfo), args.id),
        { mode: resolveMcpMode(args.mode) },
      ),
  );
}
