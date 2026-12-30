<script lang="ts">
import type { Snippet } from "svelte";
import type { ModelIconName } from "#lib/model-icons.js";
import ModelIcon from "./ModelIcon.svelte";

let { model, children }: { model?: ModelIconName; children: Snippet } =
  $props();
</script>

{#if model}
  <span class="grid w-full min-w-0 max-w-full grid-cols-[auto_minmax(0,1fr)] items-start">
    <span class="flex h-[1lh] shrink-0 items-center"><ModelIcon {model} /></span>
    <span class="min-w-0 wrap-anywhere">{@render children()}</span>
  </span>
{:else}
  {@render children()}
{/if}
