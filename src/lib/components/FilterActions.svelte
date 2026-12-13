<script lang="ts">
import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
import FilterSubmit from "#lib/components/FilterSubmit.svelte";
import { Button } from "#lib/components/ui/button/index.js";

let {
  applyLabel,
  shortApplyLabel,
  resetLabel,
  onreset,
  disabled = false,
  form,
}: {
  applyLabel: string;
  shortApplyLabel?: string;
  resetLabel: string;
  onreset: () => void;
  disabled?: boolean;
  form?: string;
} = $props();
</script>

<div class="compact-toolbar flex flex-wrap items-center gap-2" data-slot="filter-actions">
  <FilterSubmit label={applyLabel} shortLabel={shortApplyLabel} {form} {disabled} />
  <Button type="button" variant="outline" {disabled} onclick={onreset} aria-label={resetLabel} title={resetLabel} class={shortApplyLabel ? "max-sm:size-11 max-sm:p-0" : undefined}>
    {#if shortApplyLabel}
      <RotateCcw class="sm:hidden" aria-hidden="true" />
      <span class="max-sm:hidden">{resetLabel}</span>
    {:else}
      {resetLabel}
    {/if}
  </Button>
</div>
