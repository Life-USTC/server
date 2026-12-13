<script lang="ts">
import { Button } from "#lib/components/ui/button/index.js";

let {
  label,
  shortLabel,
  disabled = false,
  form,
}: {
  label: string;
  shortLabel?: string;
  disabled?: boolean;
  form?: string;
} = $props();
</script>

<Button type="submit" {form} {disabled} aria-label={label} class={shortLabel ? "max-sm:px-2.5" : undefined}>
  {#if shortLabel}
    <span class="sm:hidden">{shortLabel}</span>
    <span class="max-sm:hidden">{label}</span>
  {:else}
    {label}
  {/if}
</Button>
