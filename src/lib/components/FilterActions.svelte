<script lang="ts">
import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
import { Button } from "#lib/components/ui/button/index.js";

let {
  compact = false,
  resetLabel,
  onreset,
  disabled = false,
}: {
  compact?: boolean;
  resetLabel: string;
  onreset: () => void;
  disabled?: boolean;
} = $props();
</script>

<div class="compact-toolbar flex flex-wrap items-center gap-2" data-slot="filter-actions">
  <Button type="button" variant="outline" {disabled} onclick={onreset} aria-label={resetLabel} title={resetLabel} class={compact ? "max-sm:size-11 max-sm:p-0" : undefined}>
    {#if compact}
      <RotateCcw class="sm:hidden" aria-hidden="true" />
      <span class="max-sm:hidden">{resetLabel}</span>
    {:else}
      {resetLabel}
    {/if}
  </Button>
</div>
