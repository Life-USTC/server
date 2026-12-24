<script lang="ts">
import { onMount } from "svelte";
import LazyModuleStatus from "#lib/components/LazyModuleStatus.svelte";
import { getShellViewer } from "@/lib/shell/shell-viewer";
import { createCampusTimestampFormatter } from "@/lib/time/shanghai-format";
import type DescriptionCard from "./DescriptionCard.svelte";
import DescriptionReadPanel from "./DescriptionReadPanel.svelte";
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
  <div class="grid min-w-0 grid-cols-1 gap-3">
    <h2 class={props.targetType === "section" ? "section-heading flex min-h-11 items-center md:min-h-8" : "sr-only"}>{props.heading}</h2>
    {#if props.initialData.description.content || props.initialData.description.lastEditedAt}
      <DescriptionReadPanel copy={props.copy} description={props.initialData.description} formatDate={createCampusTimestampFormatter(props.locale)} />
    {/if}
  </div>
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
