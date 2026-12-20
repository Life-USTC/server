<script lang="ts">
import type { BusTripInfo } from "@/features/bus/lib/bus-calendar-types";
import type { WorkspaceBusCopy } from "@/features/workspace/lib/bus-tab-types";

let { info, copy }: { info?: BusTripInfo; copy: WorkspaceBusCopy } = $props();
</script>

{#if info?.extra || info?.added}
  <span class="block text-xs font-medium text-primary-text">{info.extra ? copy.service.extra : copy.service.added}</span>
{/if}
{#if info?.via}
  <span class="block whitespace-normal wrap-anywhere text-xs text-muted-foreground">{info.via}</span>
{/if}
