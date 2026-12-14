import type { CommentNode } from "@/features/comments/server/comment-types";
import { writeClipboardText } from "@/lib/browser/clipboard";
import { type CommentChange, changeComment } from "./comment-panel-actions";
import {
  type CommentDraft,
  createCommentDraft,
} from "./comment-panel-default-state";
import { absoluteCommentPermalinkHref } from "./comment-panel-links";
import type {
  CommentPanelContext,
  createCommentReader,
} from "./comment-panel-reader";
import { selectedCommentTarget } from "./comment-panel-target-data";
import {
  type CommentNodeWithContext,
  nextCommentReactions,
  updateCommentTree,
} from "./comment-ui";

function payload(draft: CommentDraft) {
  return {
    body: draft.body.trim(),
    isAnonymous: draft.isAnonymous,
    visibility: draft.visibility,
    attachmentIds: draft.files.map((file) => file.id),
  };
}

export function createCommentPanelInteractions(
  input: CommentPanelContext,
  reader: ReturnType<typeof createCommentReader>,
  announce: (message: string) => void,
) {
  const { panel, signal } = input;

  async function commit(
    change: CommentChange,
    apply: (id: string) => void | Promise<void>,
  ) {
    function setError(text: string) {
      if (change.kind === "reaction")
        panel.reactionError = text ? { id: change.id, text } : null;
      else if (change.kind === "delete") panel.deleteError = text;
      else panel.drafts[change.kind].error = text;
    }
    if (panel.pending || panel.retrying || signal.aborted) return;
    const { userId, isSuspended } = panel.viewer;
    if (!userId || isSuspended) {
      setError(
        isSuspended
          ? input.copy.suspendedMessage
          : input.copy.loginRequiredDescription,
      );
      return;
    }
    panel.pending = change.kind;
    setError("");
    try {
      const result = await changeComment(change, userId, input.copy, signal);
      if (signal.aborted) return;
      if (!result.ok) {
        setError(result.error);
        return;
      }
      reader.cancelPendingReads();
      await apply(result.id);
      if (signal.aborted || panel.notice) return;
      const copy = input.copy;
      announce(
        {
          new: copy.postSuccess,
          reply: copy.replySuccess,
          edit: copy.editSuccess,
          reaction: copy.reactionSuccess,
          delete: copy.deleteSuccess,
        }[change.kind],
      );
    } finally {
      panel.pending = null;
    }
  }

  async function submitComment(parent?: CommentNodeWithContext) {
    const mode = parent ? "reply" : "new";
    const draft = panel.drafts[mode];
    if (
      !draft.body.trim() ||
      draft.uploading ||
      (parent && parent.id !== panel.replyingId)
    )
      return;
    const target = parent
      ? input.targets.find((item) => item.key === parent.contextKey)
      : selectedCommentTarget(input.targets, panel.postTargetKey);
    if (!target) {
      draft.error = input.copy.draftOutdated;
      return;
    }
    await commit(
      {
        kind: mode,
        parentId: parent?.id ?? null,
        target,
        draft: payload(draft),
      },
      (id) => {
        panel.drafts[mode] = createCommentDraft();
        if (parent) panel.replyingId = null;
        else panel.composing = false;
        return reader.refreshThread(id, target);
      },
    );
  }

  function saveEdit(comment: CommentNodeWithContext) {
    const draft = panel.drafts.edit;
    if (!draft.body.trim() || draft.uploading || panel.editingId !== comment.id)
      return;
    const target = input.targets.find((t) => t.key === comment.contextKey);
    if (!target) {
      draft.error = input.copy.draftOutdated;
      return;
    }
    return commit(
      { kind: "edit", id: comment.id, draft: payload(draft) },
      (id) => {
        panel.editingId = null;
        panel.drafts.edit = createCommentDraft();
        return reader.refreshThread(id, target);
      },
    );
  }

  function deleteComment() {
    const target = panel.deleteTarget;
    if (!target) return;
    return commit({ kind: "delete", id: target.id }, () => {
      panel.deleteTarget = null;
      return reader.refreshAfterDelete();
    });
  }

  async function react(comment: CommentNode, type: string) {
    panel.reactionMenuId = null;
    if (panel.pending || panel.retrying) return;
    const remove =
      comment.reactions.find((entry) => entry.type === type)
        ?.viewerHasReacted ?? false;
    await commit({ kind: "reaction", id: comment.id, type, remove }, (id) => {
      for (const state of panel.targetLoadStates) {
        state.comments = updateCommentTree(state.comments, id, (current) => ({
          ...current,
          reactions: nextCommentReactions(current.reactions, type, remove),
        }));
      }
    });
  }

  async function copyCommentLink(comment: CommentNodeWithContext) {
    panel.actionMenuId = null;
    const currentHref = location.href;
    try {
      await writeClipboardText(
        absoluteCommentPermalinkHref({
          commentId: comment.id,
          currentHref,
          permalinkBaseHref: comment.permalinkBaseHref ?? currentHref,
        }),
      );
      if (!signal.aborted) announce(input.copy.linkCopied);
    } catch {
      panel.notice = { text: input.copy.pleaseRetry };
    }
  }
  return { copyCommentLink, deleteComment, react, saveEdit, submitComment };
}
