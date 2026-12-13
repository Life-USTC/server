<script lang="ts">
import type { ComponentProps } from "svelte";
import { getSectionFeatureCopy } from "@/i18n/section-copy";
import { page } from "$app/state";
import LazyModuleStatus from "./LazyModuleStatus.svelte";
import type MarkdownPreview from "./MarkdownPreview.svelte";
import RenderedMarkdown from "./RenderedMarkdown.svelte";

let props: ComponentProps<typeof MarkdownPreview> = $props();
const copy = $derived(
  getSectionFeatureCopy(page.data.locale ?? "zh-cn").comments,
);
const load = () => import("./MarkdownPreview.svelte");
let retry = $state.raw<ReturnType<typeof load>>();
</script>

{#if !props.content?.trim()}
  <RenderedMarkdown emptyLabel={props.emptyLabel} class={props.class} />
{:else}
  {#await retry ?? load()}
    <p class="whitespace-pre-wrap text-sm wrap-anywhere" aria-busy="true">{props.content}</p>
  {:then { default: Preview }}
    <Preview {...props} />
  {:catch}
    <p class="whitespace-pre-wrap text-sm wrap-anywhere">{props.content}</p>
    <LazyModuleStatus
      failed
      heading={copy.previewLabel}
      loadFailed={copy.previewFailed}
      retry={copy.retry}
      onRetry={() => { retry = load(); }}
    />
  {/await}
{/if}
