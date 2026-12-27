import type { z } from "zod";
import { normalizeAdminCommentStatusFilter } from "@/features/admin/lib/admin-moderation-filters";
import {
  listAdminModerationComments,
  listAdminModerationDescriptions,
  listAdminModerationHomeworks,
} from "@/features/admin/server/admin-moderation-api-lists";
import {
  buildPaginatedResponse,
  getRequestSearchParams,
  jsonResponse,
  parseRouteQuery,
} from "@/lib/api/helpers";
import {
  adminCommentsQuerySchema,
  adminDescriptionsQuerySchema,
  adminHomeworksQuerySchema,
} from "@/lib/api/schemas/admin-query-schemas";
import { withAdminApiRoute } from "./admin-route-auth";

function moderationList<Query extends z.ZodObject>(
  schema: Query,
  options: {
    error: string;
    invalidQuery: string;
    allowSuspended?: boolean;
    headers?: HeadersInit;
  },
  list: (input: {
    query: z.output<Query>;
    userId: string;
    pageSize: number;
    skip: number;
  }) => Promise<{ data: unknown[]; total: number }>,
) {
  return (request: Request) =>
    withAdminApiRoute(
      request,
      options.error,
      async ({ userId }) => {
        const parsed = parseRouteQuery(
          getRequestSearchParams(request),
          schema,
          options.invalidQuery,
          {
            logErrors: true,
            pagination: { defaultPageSize: 50, maxPageSize: 200 },
          },
        );
        if (parsed instanceof Response) return parsed;
        const {
          query,
          pagination: { page, pageSize, skip },
        } = parsed;
        const { data, total } = await list({ query, userId, pageSize, skip });
        return jsonResponse(
          buildPaginatedResponse(data, page, pageSize, total),
          {
            headers: options.headers,
          },
        );
      },
      { allowSuspended: options.allowSuspended },
    );
}

export const getAdminCommentsRoute = moderationList(
  adminCommentsQuerySchema,
  {
    error: "Failed to fetch moderation queue",
    invalidQuery: "Invalid moderation query",
    headers: { "Cache-Control": "no-store" },
  },
  ({ query, userId, pageSize, skip }) =>
    listAdminModerationComments({
      adminUserId: userId,
      pageSize,
      skip,
      status: normalizeAdminCommentStatusFilter(query.status),
    }),
);

export const getAdminHomeworksRoute = moderationList(
  adminHomeworksQuerySchema,
  {
    error: "Failed to fetch homework moderation queue",
    invalidQuery: "Invalid homework moderation query",
    allowSuspended: true,
  },
  ({ query, pageSize, skip }) =>
    listAdminModerationHomeworks({
      pageSize,
      skip,
      search: query.search?.trim() ?? "",
      status: query.status ?? "all",
    }),
);

export const getAdminDescriptionsRoute = moderationList(
  adminDescriptionsQuerySchema,
  {
    error: "Failed to fetch descriptions moderation queue",
    invalidQuery: "Invalid descriptions moderation query",
    allowSuspended: true,
  },
  ({ query, pageSize, skip }) =>
    listAdminModerationDescriptions({
      pageSize,
      skip,
      search: query.search?.trim() ?? "",
      hasContent: query.hasContent ?? "withContent",
      targetType: query.targetType ?? "all",
    }),
);
