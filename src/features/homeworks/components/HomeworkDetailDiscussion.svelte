<script lang="ts">
import LazyCommentsPanel from "@/features/comments/components/LazyCommentsPanel.svelte";
import { getCommentsCopy } from "@/features/comments/lib/comments-copy";
import type { HomeworkDetailModel } from "@/features/homeworks/lib/homework-presentation";
import { page } from "$app/state";
import type { HomeworkDetailCopy } from "./homework-detail-types";

let {
  copy,
  homework,
  permalinkBaseHref,
}: {
  copy: HomeworkDetailCopy;
  homework: HomeworkDetailModel;
  permalinkBaseHref?: string | null;
} = $props();

const messages = $derived(getCommentsCopy(page.data.locale ?? "zh-cn"));
</script>

<section class="min-w-0">
  {#key homework.id}
    <LazyCommentsPanel
      copy={messages.comments}
      heading={copy.commentsTitle}
      {permalinkBaseHref}
      targetId={homework.id}
      targetType="homework"
    />
  {/key}
</section>
