import { apiClient, apiErrorMessage } from "@/lib/api/client";
import { formatMessage } from "@/shared/lib/format-message";
import { moderationTargetHref } from "./moderation-display";
import type { ModerationCommentLike } from "./moderation-display-types";
import { suspensionExpiresAt } from "./suspension-expiration";

export function moderationCommentDialogState(input: {
  comment: ModerationCommentLike;
  copy: {
    defaultBanReason: string;
  };
  formatDate: (value: string | Date) => string;
  origin: string | null;
}) {
  const href = moderationTargetHref(input.comment);
  return {
    commentStatus: input.comment.status,
    customExpiresAt: "",
    dialogMessage: "",
    dialogMessageVariant: "default" as const,
    moderationNote: input.comment.moderationNote ?? "",
    suspensionDuration: "7d",
    suspensionReason: formatMessage(input.copy.defaultBanReason, {
      date: input.formatDate(input.comment.createdAt),
      url: input.origin ? input.origin + href : href,
      content:
        input.comment.body.length > 50
          ? `${input.comment.body.slice(0, 50)}...`
          : input.comment.body,
    }),
  };
}

export async function saveModerationCommentRequest(input: {
  commentId: string | number;
  fallbackMessage: string;
  moderationNote: string;
  status: "active" | "softbanned" | "deleted";
}) {
  const result = await apiClient.PATCH(
    `/api/admin/comments/${input.commentId}`,
    {
      body: {
        status: input.status,
        moderationNote: input.moderationNote.trim() || null,
      },
    },
  );
  if (!result.response.ok) {
    throw new Error(apiErrorMessage(result.error, input.fallbackMessage));
  }
}

export async function suspendModerationCommentAuthorRequest(input: {
  customExpiresAt: string;
  duration: string;
  fallbackMessage: string;
  reason: string;
  userId: string;
}) {
  let expiresAt: string | undefined;
  try {
    expiresAt = suspensionExpiresAt(input.duration, input.customExpiresAt);
  } catch {
    throw new Error(input.fallbackMessage);
  }
  const result = await apiClient.POST("/api/admin/suspensions", {
    body: {
      userId: input.userId,
      reason: input.reason.trim() || undefined,
      expiresAt,
    },
  });
  if (!result.response.ok) {
    throw new Error(apiErrorMessage(result.error, input.fallbackMessage));
  }
}
