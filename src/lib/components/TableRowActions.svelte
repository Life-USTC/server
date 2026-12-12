<script lang="ts">
import type { Snippet } from "svelte";
import { cn } from "#lib/utils.js";

let { class: className, children }: { class?: string; children: Snippet } =
  $props();
</script>

<div
  class={cn(
    "flex justify-start gap-1 transition-opacity md:pointer-fine:opacity-0 md:pointer-fine:group-focus-within:opacity-100 md:pointer-fine:group-hover:opacity-100",
    className,
  )}
>
  {@render children()}
</div>
