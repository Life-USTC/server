<script lang="ts">
import { Button } from "#lib/components/ui/button/index.js";
import * as DropdownMenu from "#lib/components/ui/dropdown-menu/index.js";
import {
  COMMENT_REACTION_OPTIONS,
  commentReactionEntry,
  commentReactionLabel,
  commentReactionName,
} from "@/features/comments/lib/comment-ui";
import type { CommentNode } from "@/features/comments/server/comment-types";
import type { ViewerContext } from "@/lib/auth/viewer-context";
import type { CommentsCopy } from "./comment-component-types";

export let comment: CommentNode;
export let commentCopy: CommentsCopy;
export let pending: boolean;
export let react: (comment: CommentNode, type: string) => void;
export let reactionMenuId: string | null;
export let viewer: ViewerContext;

$: if (
  (!comment.canReact || viewer.isSuspended) &&
  reactionMenuId === comment.id
) {
  reactionMenuId = null;
}
</script>

<div class="flex flex-wrap items-center gap-2">
  <div class="relative">
    <DropdownMenu.Root
      open={reactionMenuId === comment.id}
      onOpenChange={(open) => {
        reactionMenuId = open ? comment.id : null;
      }}
    >
      <DropdownMenu.ButtonTrigger
        aria-label={commentCopy.reactionMenu}
        disabled={!comment.canReact || pending}
        variant="outline"
      >
        {commentCopy.reactionMenu}
      </DropdownMenu.ButtonTrigger>
      <DropdownMenu.Content class="w-56">
        <DropdownMenu.Group>
          {#each COMMENT_REACTION_OPTIONS as option (option.type)}
            {@const entry = commentReactionEntry(comment, option.type)}
            <DropdownMenu.CheckboxItem
              value={option.type}
              checked={entry?.viewerHasReacted ?? false}
              disabled={!comment.canReact || pending}
              onCheckedChange={() => react(comment, option.type)}
            >
              <span>{option.emoji}</span>
              <span>{commentReactionName(option.type, commentCopy.reaction ?? {})}</span>
              {#if (entry?.count ?? 0) > 0}
                <DropdownMenu.Shortcut>
                  {entry?.count}
                </DropdownMenu.Shortcut>
              {/if}
            </DropdownMenu.CheckboxItem>
          {/each}
        </DropdownMenu.Group>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  </div>
  {#each comment.reactions as reaction (reaction.type)}
    <Button
      size="sm"
      aria-label={`${commentReactionLabel(reaction.type)} ${reaction.count}`}
      disabled={!comment.canReact || pending}
      variant={reaction.viewerHasReacted ? "default" : "outline"}
      onclick={() => react(comment, reaction.type)}
    >
      {commentReactionLabel(reaction.type)}
      {reaction.count}
    </Button>
  {/each}
</div>
