import {
  type CommentNodeWithContext,
  type CommentTargetOption,
  withCommentContext,
} from "@/features/comments/lib/comment-ui";
import type { CommentNode } from "@/features/comments/server/comment-types";
import { apiClient } from "@/lib/api/client";
import {
  commentRepliesResponseSchema,
  commentsListResponseSchema,
  commentThreadResponseSchema,
} from "@/lib/api/schemas/comments-response-schemas";
import { ACTIVITY_HEADER } from "@/lib/metrics/activity-header";
import {
  commentTargetCanLoad,
  commentTargetSearchParams,
} from "./comment-panel-target-loading";

export type CommentTargetLoadState = {
  comments: CommentNodeWithContext[];
  hiddenCount: number;
  loaded: boolean;
  page: number;
  target: CommentTargetOption;
  total: number;
  totalPages: number;
};

/**
 * Load exactly one bounded root page per requested target. Callers decide
 * which target/page to continue; this function never walks later pages.
 */
export async function loadCommentsForTargets({
  signal,
  background,
  page = 1,
  showAllTargets,
  targetKeys,
  targets,
}: {
  signal: AbortSignal;
  background?: boolean;
  page?: number;
  showAllTargets: boolean;
  targetKeys?: string[];
  targets: CommentTargetOption[];
}) {
  const loadableTargets = targets.filter(commentTargetCanLoad);
  const requestedKeys = new Set(
    targetKeys ?? loadableTargets.slice(0, 1).map((target) => target.key),
  );
  return Promise.all(
    loadableTargets
      .filter((target) => requestedKeys.has(target.key))
      .map(async (target) => {
        const params = commentTargetSearchParams(target);
        params.set("pageSize", "20");
        params.set("page", String(page));
        const response = await loadCommentPage(params, signal, background);
        return {
          comments: response.data.map((comment) =>
            withCommentContext(comment, target, showAllTargets),
          ),
          hiddenCount: response.meta.hiddenCount,
          page: response.pagination.page,
          target,
          total: response.pagination.total,
          totalPages: response.pagination.totalPages,
          viewer: response.meta.viewer,
        };
      }),
  );
}

export async function loadCommentRepliesPage({
  cursor,
  signal,
  pageSize = 20,
  rootId,
}: {
  cursor: string;
  signal: AbortSignal;
  pageSize?: number;
  rootId: string;
}) {
  const params = new URLSearchParams({ cursor, pageSize: String(pageSize) });
  const result = await apiClient.GET(
    `/api/community/comments/${encodeURIComponent(rootId)}/replies?${params.toString()}`,
    { signal },
  );
  if (!result.response.ok) throw new Error("Invalid comment response");
  const parsed = commentRepliesResponseSchema.safeParse(result.data);
  if (!parsed.success) throw new Error("Invalid comment response");
  return parsed.data;
}

export async function loadCommentThreadPage({
  commentId,
  signal,
}: {
  commentId: string;
  signal: AbortSignal;
}) {
  const result = await apiClient.GET(
    `/api/community/comments/${encodeURIComponent(commentId)}`,
    { signal },
  );
  if (!result.response.ok) throw new Error("Invalid comment response");
  const parsed = commentThreadResponseSchema.safeParse(result.data);
  if (!parsed.success) throw new Error("Invalid comment response");
  return parsed.data;
}

export function mergeCommentThread({
  comments,
  showAllTargets,
  target,
  thread,
}: {
  comments: CommentNodeWithContext[];
  showAllTargets: boolean;
  target: CommentTargetOption;
  thread: CommentNode[];
}) {
  const incoming = thread.map((comment) =>
    withCommentContext(comment, target, showAllTargets),
  );
  return mergeCommentNodes(comments, incoming);
}

function mergeCommentNode(
  existing: CommentNodeWithContext,
  incoming: CommentNodeWithContext,
): CommentNodeWithContext {
  // A continuation may only contain later visible descendants, so its
  // privacy-inert root placeholder can have a later source timestamp. Keep
  // the ordering key established by the first page until the root is visible.
  const preservePlaceholderOrdering =
    existing.isAncestryPlaceholder && incoming.isAncestryPlaceholder
      ? {
          createdAt: existing.createdAt,
          updatedAt: existing.updatedAt,
        }
      : {};
  return {
    ...existing,
    ...incoming,
    ...preservePlaceholderOrdering,
    isAncestryPlaceholder: incoming.isAncestryPlaceholder,
    replies: mergeCommentNodes(existing.replies, incoming.replies),
  };
}

export function mergeCommentNodes(
  existing: CommentNodeWithContext[],
  incoming: CommentNodeWithContext[],
) {
  const byId = new Map(existing.map((comment) => [comment.id, comment]));
  for (const comment of incoming) {
    const previous = byId.get(comment.id);
    byId.set(
      comment.id,
      previous ? mergeCommentNode(previous, comment) : comment,
    );
  }
  return sortCommentNodes(Array.from(byId.values()));
}

function sortCommentNodes(
  nodes: CommentNodeWithContext[],
): CommentNodeWithContext[] {
  return nodes
    .map((node) => ({ ...node, replies: sortCommentNodes(node.replies) }))
    .sort((a, b) => {
      return a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
    });
}

async function loadCommentPage(
  params: URLSearchParams,
  signal: AbortSignal,
  background = false,
) {
  const result = await apiClient.GET(
    `/api/community/comments?${params.toString()}`,
    {
      signal,
      ...(background ? { headers: { [ACTIVITY_HEADER]: "background" } } : {}),
    },
  );
  if (!result.response.ok) throw new Error("Invalid comment response");
  const parsed = commentsListResponseSchema.safeParse(result.data);
  if (!parsed.success) throw new Error("Invalid comment response");
  return parsed.data;
}
