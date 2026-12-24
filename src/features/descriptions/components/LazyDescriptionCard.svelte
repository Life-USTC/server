<script lang="ts">
import { onMount } from "svelte";
import LazyModuleStatus from "#lib/components/LazyModuleStatus.svelte";
import RenderedMarkdown from "#lib/components/RenderedMarkdown.svelte";
import { getShellViewer } from "@/lib/shell/shell-viewer";
import type DescriptionCard from "./DescriptionCard.svelte";
import type { DescriptionCardProps } from "./description-component-types";

let props: DescriptionCardProps = $props();
const shellViewer = getShellViewer();
let Card = $state<typeof DescriptionCard>();
let loading = $state(false);
let failed = $state(false);

async function loadCard() {
  if (loading) return;
  loading = true;
  failed = false;
  try {
    Card = (await import("./DescriptionCard.svelte")).default;
  } catch {
    failed = true;
  } finally {
    loading = false;
  }
}

onMount(() => {
  void loadCard();
});
</script>

{#if Card}
  {#key `${$shellViewer.status}:${$shellViewer.viewer?.id ?? ""}`}
    <Card {...props} session={$shellViewer} retryViewer={shellViewer.retry} />
  {/key}
{:else}
  <h2 class={props.targetType === "section" ? "mb-3 section-heading" : "sr-only"}>{props.heading}</h2>
  {#if props.initialData.description.renderedHtml}
    <RenderedMarkdown html={props.initialData.description.renderedHtml} />
  {/if}
  {#if failed || !props.initialData.description.renderedHtml}
    <LazyModuleStatus
      {failed}
      heading={props.heading}
      loadFailed={props.copy.loadFailed}
      retry={props.copy.retry}
      onRetry={() => void loadCard()}
    />
  {/if}
{/if}
