<script lang="ts">
import type { Snippet } from "svelte";
import type { ModelIconName } from "#lib/model-icons.js";
import ModelIcon from "./ModelIcon.svelte";

let { model, children }: { model?: ModelIconName; children: Snippet } =
  $props();
</script>

{#if model}
  <span class="flex w-full min-w-0 max-w-full items-start align-top">
    <span class="flex h-[1lh] shrink-0 items-center"><ModelIcon {model} /></span>
    <span class="min-w-0 flex-1 wrap-anywhere">{@render children()}</span>
  </span>
{:else}
  {@render children()}
{/if}
