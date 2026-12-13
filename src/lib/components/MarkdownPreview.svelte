<script lang="ts">
import type { PluggableList } from "unified";
import { renderEmbeddedMarkdown } from "./markdown-preview-renderer";
import RenderedMarkdown from "./RenderedMarkdown.svelte";

let {
  content = "",
  emptyLabel = "",
  remarkPlugins = [],
  class: className = "",
}: {
  content?: string;
  emptyLabel?: string;
  remarkPlugins?: PluggableList;
  class?: string;
} = $props();

const html = $derived(
  content.trim() ? renderEmbeddedMarkdown(content, { remarkPlugins }) : "",
);
</script>

<RenderedMarkdown {html} {emptyLabel} class={className} />
