import * as z from "zod";
import { CATALOG_MAX_PAGE } from "@/features/catalog/lib/catalog-list-query";
import { subscriptionKindSchema } from "@/features/subscriptions/lib/subscription-kind";
import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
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

export function registerCalendarSubscriptionTools(server: McpToolRegistrar) {
  server.registerTool(
    "workspace_subscription_kind_update",
    {
      description:
        "Change your role in a saved section. This keeps your favorites and teaching permissions unchanged.",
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
        "Get saved section counts and up to five current-term sections. Use workspace_subscription_list for other terms or more sections. Personal iCal URLs and credentials stay in Life@USTC.",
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
        "List your saved sections across terms. Pass semesterId for one term. Follow pagination for the next page.",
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
        "Save a section by JW ID to add it to your timetable, exams and assignments. Official USTC enrollment is unchanged. " +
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
      description:
        "Remove a section from your favorites and personal schedule by JW ID.",
      inputSchema: {
        jwId: z.number().int().positive(),
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
      },
    },
    unsubscribeSectionByJwIdTool,
  );
}
