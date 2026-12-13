<script lang="ts">
import LazyMarkdownPreview from "#lib/components/LazyMarkdownPreview.svelte";
import RenderedMarkdown from "#lib/components/RenderedMarkdown.svelte";
import type { HomeworkDetailModel } from "@/features/homeworks/lib/homework-presentation";
import { campusReferenceMarkdownPlugins } from "@/features/markdown/lib/campus-reference-markdown";
import type { HomeworkDetailCopy } from "./homework-detail-types";

let {
  copy,
  homework,
}: { copy: HomeworkDetailCopy; homework: HomeworkDetailModel } = $props();
</script>

<section class="grid min-w-0 gap-3">
  <h2 class="section-heading">{copy.descriptionLabel}</h2>
  <div class="text-sm leading-6">
    {#if !homework.description?.trim()}
      <p class="text-muted-foreground">{copy.descriptionEmpty}</p>
    {:else if homework.renderedDescriptionHtml}
      <RenderedMarkdown html={homework.renderedDescriptionHtml} />
    {:else}
      <LazyMarkdownPreview content={homework.description} remarkPlugins={campusReferenceMarkdownPlugins} />
    {/if}
  </div>
</section>
