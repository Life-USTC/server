<script lang="ts">
import CircleCheck from "@lucide/svelte/icons/circle-check";
import CircleX from "@lucide/svelte/icons/circle-x";
import type { DeviceCopy } from "./device-component-types";

let { copy, result }: { copy: DeviceCopy; result: "approved" | "denied" } =
  $props();
</script>

<div class="flex items-start gap-3">
  {#if result === "approved"}
    <CircleCheck class="mt-0.5 size-5 shrink-0 text-success-text" aria-hidden="true" />
  {:else}
    <CircleX class="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
  {/if}
  <p class="text-sm leading-relaxed">
    {result === "approved" ? copy.deviceApprovedDescription : copy.deviceDeniedDescription}
  </p>
</div>
