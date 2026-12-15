import { createAnonymousViewerContext } from "@/lib/auth/viewer-context-data";
import type { CommentNode } from "../server/comment-types";
import type { CommentChange } from "./comment-panel-actions";
import type { CommentTargetLoadState } from "./comment-panel-load-data";
import type { CommentUploadOption } from "./comment-upload-types";

export type CommentEditorMode = "new" | "edit" | "reply";

export function createCommentDraft(comment?: CommentNode) {
  const files: CommentUploadOption[] =
    comment?.attachments.map(({ uploadId, filename, size }) => ({
      id: uploadId,
      filename,
      size,
    })) ?? [];
  return {
    body: comment?.body ?? "",
    visibility:
      comment?.visibility === "logged_in_only" ? "logged_in_only" : "public",
    isAnonymous: comment?.isAnonymous ?? false,
    files,
    uploading: null as { controller: AbortController; count: number } | null,
    error: "",
  };
}

export type CommentDraft = ReturnType<typeof createCommentDraft>;

export function createCommentPanelDefaultState() {
  return {
    actionMenuId: null as string | null,
    composing: false,
    deleteTarget: null as CommentNode | null,
    deleteError: "",
    drafts: {
      new: createCommentDraft(),
      reply: createCommentDraft(),
      edit: createCommentDraft(),
    },
    editingId: null as string | null,
    replyingId: null as string | null,
    highlightedId: null as string | null,
    loading: true,
    loadingReplyRootId: null as string | null,
    loadingTargetKey: null as string | null,
    reactionError: null as { id: string; text: string } | null,
    notice: null as { text: string; retry?: () => Promise<void> } | null,
    retrying: false,
    pending: null as CommentChange["kind"] | null,
    postTargetKey: "",
    reactionMenuId: null as string | null,
    targetLoadStates: [] as CommentTargetLoadState[],
    viewer: createAnonymousViewerContext(),
  };
}

export type CommentPanelState = ReturnType<
  typeof createCommentPanelDefaultState
>;
