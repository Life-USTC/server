<script lang="ts">
import { getContentStatus } from "#lib/components/shell/app-shell-actions.js";
import LazyCommentsPanel from "@/features/comments/components/LazyCommentsPanel.svelte";
import type { HomeworkDetailModel } from "@/features/homeworks/lib/homework-presentation";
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

const status = getContentStatus();
</script>

<section class="min-w-0">
  {#key homework.id}
    <LazyCommentsPanel
      copy={status()}
      heading={copy.commentsTitle}
      {permalinkBaseHref}
      targetId={homework.id}
      targetType="homework"
    />
  {/key}
</section>
