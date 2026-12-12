<script lang="ts">
import type { Snippet } from "svelte";
import {
  collectionCompactClass,
  collectionDesktopClass,
  collectionDesktopScrollClass,
} from "#lib/components/collection-responsive-breakpoint.js";
import { cn } from "#lib/utils.js";

type Props = {
  class?: string;
  workspace?: boolean;
  view?: "cards" | "list";
  desktop: Snippet;
  mobile: Snippet;
};

let {
  class: className = "",
  workspace = false,
  view,
  desktop,
  mobile,
}: Props = $props();
const slot = $derived(
  workspace ? "workspace-collection" : "responsive-collection",
);
</script>

<div
  class={cn("min-w-0", className)}
  data-slot={slot}
>
  {#if view !== "list"}
  <div class={view ? "min-w-0" : collectionCompactClass} data-slot={`${slot}-mobile`}>
    {@render mobile()}
  </div>
  {/if}
  {#if view !== "cards"}
  <div class={view ? "min-w-0 overflow-x-auto" : workspace ? collectionDesktopScrollClass : collectionDesktopClass} data-slot={`${slot}-desktop`}>
    {@render desktop()}
  </div>
  {/if}
</div>
