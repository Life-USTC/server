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
import { mcpModeInputSchema } from "../_shared/helpers";
import { ownedJsonTools } from "../_shared/owned-tools";

const id = z.string().trim().min(1).max(200);
const page = {
  page: z.number().int().min(1).max(100000).optional(),
  pageSize: z.number().int().min(1).max(100).optional(),
  mode: mcpModeInputSchema,
};

export function registerYoungWorkspaceTools(server: McpToolRegistrar) {
  const tool = ownedJsonTools(server);
  const mutation = ownedJsonTools(server, (error) =>
    error instanceof YoungSubscriptionNotFoundError
      ? { success: false, error: "not_found", message: error.message }
      : undefined,
  );

  tool(
    "workspace_young_organizer_subscription_get",
    "Check whether an organizer is in your favorites.",
    { organizerId: id, mode: mcpModeInputSchema },
    (userId, { organizerId }) =>
      getYoungOrganizerSubscription(userId, organizerId),
  );
  tool(
    "workspace_young_event_subscription_list",
    "List Young activities you saved directly and their reminder settings.",
    page,
    listYoungEventSubscriptions,
  );
  tool(
    "workspace_young_event_subscription_get",
    "Check whether an activity is saved and read its reminder settings.",
    { youngId: id, mode: mcpModeInputSchema },
    (userId, { youngId }) => getYoungEventSubscription(userId, youngId),
  );
  mutation(
    "workspace_young_event_subscription_set",
    "Save or remove a Young activity. Saving adds timed activities to your calendar and enables signup, deadline (24h) and start (1h) reminders by default. Omitted settings preserve existing choices. Registration is separate.",
    {
      youngId: id,
      subscribed: z.boolean(),
      remindSignup: z.boolean().optional(),
      remindDeadline: z.boolean().optional(),
      remindStart: z.boolean().optional(),
      mode: mcpModeInputSchema,
    },
    (userId, { youngId, subscribed, ...settings }) =>
      setYoungEventSubscription(userId, youngId, subscribed, settings),
  );
  tool(
    "workspace_young_organizer_subscription_list",
    "List favorite Young organizers.",
    page,
    listYoungOrganizerSubscriptions,
  );
  mutation(
    "workspace_young_organizer_subscription_set",
    "Save or remove a school or legacy Young organizer by catalog ID for updates. Save individual activities to add them to your calendar.",
    { organizerId: id, subscribed: z.boolean(), mode: mcpModeInputSchema },
    (userId, { organizerId, subscribed }) =>
      setYoungOrganizerSubscription(userId, organizerId, subscribed),
  );
  tool(
    "workspace_young_notification_list",
    "List current activity reminders, changes and organizer digests; expired reminders are excluded.",
    { ...page, unread: z.boolean().optional() },
    (userId, input) => listYoungNotifications(userId, input),
  );
  tool(
    "workspace_young_notification_read",
    "Mark one own activity notification read, idempotently.",
    { id, mode: mcpModeInputSchema },
    (userId, { id }) => readYoungNotification(userId, id),
  );
}
