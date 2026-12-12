import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import { CATALOG_MAX_PAGE } from "@/features/catalog/lib/catalog-list-query";
import { subscriptionKindSchema } from "@/features/subscriptions/lib/subscription-kind";
import {
  mcpLocaleInputSchema,
  mcpModeInputSchema,
} from "@/lib/mcp/tools/_shared/helpers";
import {
  subscribeSectionByJwIdTool,
  unsubscribeSectionByJwIdTool,
} from "./calendar-subscription-mutation-tools";
import {
  getMyCalendarSubscriptionTool,
  listMySubscribedSectionsTool,
} from "./calendar-subscription-read-tools";
import { updateSubscriptionKindTool } from "./subscription-kind-tool";

export function registerCalendarSubscriptionTools(server: McpServer) {
  server.registerTool(
    "workspace_subscription_kind_update",
    {
      description:
        "Update the personal kind of an already subscribed section. Does not create a subscription or grant teaching permissions.",
      inputSchema: {
        jwId: z.number().int().positive(),
        kind: subscriptionKindSchema,
      },
    },
    updateSubscriptionKindTool,
  );

  server.registerTool(
    "workspace_calendar_feed_get",
    {
      description:
        "Get calendar subscription counts and up to five current-term sections. Use workspace_subscription_list for other terms or more sections. Personal iCal URLs and credentials stay in Life@USTC.",
      inputSchema: {
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
      },
    },
    getMyCalendarSubscriptionTool,
  );

  server.registerTool(
    "workspace_subscription_list",
    {
      description:
        "List a page of personal workspace/calendar subscriptions across terms. Pass semesterId for one term. Follow pagination for the next page.",
      inputSchema: {
        semesterId: z.number().int().positive().optional(),
        page: z.number().int().min(1).max(CATALOG_MAX_PAGE).default(1),
        limit: z.number().int().min(1).max(100).default(20),
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
      },
    },
    listMySubscribedSectionsTool,
  );

  server.registerTool(
    "workspace_subscription_add",
    {
      description:
        "Subscribe to one section by JW ID for workspace/calendar. Not official USTC enrollment. " +
        "Use catalog_section_match_preview or catalog_section_search first to find the jwId.",
      inputSchema: {
        jwId: z.number().int().positive(),
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
      },
    },
    subscribeSectionByJwIdTool,
  );

  server.registerTool(
    "workspace_subscription_remove",
    {
      description: "Unsubscribe from one section by JW ID.",
      inputSchema: {
        jwId: z.number().int().positive(),
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
      },
    },
    unsubscribeSectionByJwIdTool,
  );
}
