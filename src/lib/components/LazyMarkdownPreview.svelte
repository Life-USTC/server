<script lang="ts">
import type { PluggableList } from "unified";
import { getContentStatus } from "#lib/components/shell/app-shell-actions.js";
import LazyModuleStatus from "./LazyModuleStatus.svelte";
import RenderedMarkdown from "./RenderedMarkdown.svelte";

let {
  content = "",
  emptyLabel,
  remarkPlugins,
  class: className,
}: {
  content?: string;
  emptyLabel?: string;
  remarkPlugins?: PluggableList;
  class?: string;
} = $props();

const status = getContentStatus();

async function format(text: string, plugins?: PluggableList) {
  const { renderPreview } = await import("./markdown-preview-client");
  return renderPreview(text, plugins);
}

let preview = $derived(content.trim() ? format(content, remarkPlugins) : null);
</script>

{#if !preview}
  <RenderedMarkdown {emptyLabel} class={className} />
{:else}
  {#await preview}
    <p class="whitespace-pre-wrap text-sm wrap-anywhere" aria-busy="true">{content}</p>
  {:then html}
    <RenderedMarkdown {html} {emptyLabel} class={className} />
  {:catch}
    <p class="whitespace-pre-wrap text-sm wrap-anywhere">{content}</p>
    <LazyModuleStatus
      failed
      heading={status().previewLabel}
      loadFailed={status().previewFailed}
      retry={status().retry}
      onRetry={() => { preview = format(content, remarkPlugins); }}
    />
  {/await}
{/if}
