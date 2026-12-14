<script lang="ts">
import EllipsisIcon from "@lucide/svelte/icons/ellipsis";
import { Button } from "#lib/components/ui/button/index.js";
import * as DropdownMenu from "#lib/components/ui/dropdown-menu/index.js";
import type { CommentNodeWithContext } from "@/features/comments/lib/comment-ui";
import type { CommentNode } from "@/features/comments/server/comment-types";
import type { CommentsCopy } from "./comment-component-types";

export let actionMenuId: string | null;
export let comment: CommentNodeWithContext;
export let commentCopy: CommentsCopy;
export let copyCommentLink: (comment: CommentNodeWithContext) => void;
export let busy: boolean;
export let openDeleteDialog: (comment: CommentNode) => void;
export let startEdit: (comment: CommentNode) => void;
export let toggleReply: (comment: CommentNode) => void;
</script>

<div class="flex flex-wrap items-center gap-1">
  {#if comment.canReply}
    <Button
      id={"comment-reply-" + comment.id}
      class="px-2"
      variant="ghost"
      disabled={busy}
      onclick={() => {
        toggleReply(comment);
      }}
    >
      {commentCopy.replyAction}
    </Button>
  {/if}
  {#if comment.canEdit}
    <Button
      id={"comment-edit-" + comment.id}
      class="px-2"
      variant="ghost"
      disabled={busy}
      onclick={() => startEdit(comment)}
    >
      {commentCopy.editAction}
    </Button>
  {/if}
  <div class="relative">
    <DropdownMenu.Root
      open={actionMenuId === comment.id}
      onOpenChange={(open) => {
        actionMenuId = open ? comment.id : null;
      }}
    >
      <DropdownMenu.ButtonTrigger
        disabled={busy}
        aria-label={commentCopy.moreActions}
        title={commentCopy.moreActions}
        icon={EllipsisIcon}
        size="icon"
        variant="ghost"
      />
      <DropdownMenu.Content align="end">
        <DropdownMenu.Group>
          <DropdownMenu.Item onSelect={() => copyCommentLink(comment)}>
            {commentCopy.copyLinkAction}
          </DropdownMenu.Item>
          {#if comment.canDelete}
            <DropdownMenu.Separator />
            <DropdownMenu.Item onSelect={() => openDeleteDialog(comment)} variant="destructive">
              {commentCopy.deleteAction}
            </DropdownMenu.Item>
          {/if}
        </DropdownMenu.Group>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  </div>
</div>
