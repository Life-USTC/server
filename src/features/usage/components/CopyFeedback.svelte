<script lang="ts">
import CheckIcon from "@lucide/svelte/icons/check";
import CopyIcon from "@lucide/svelte/icons/copy";

let {
  copied,
  label,
  copiedLabel,
}: {
  copied: boolean;
  label: string;
  copiedLabel: string;
} = $props();
</script>

<span class="flex shrink-0 items-center gap-1.5 text-muted-foreground text-xs group-hover:text-foreground">
  {#if copied}
    <CheckIcon data-icon="inline-end" />
  {:else}
    <CopyIcon data-icon="inline-end" />
  {/if}
  <span class="sr-only sm:not-sr-only sm:inline-grid">
    <span class="col-start-1 row-start-1" class:invisible={copied} aria-hidden={copied}>{label}</span>
    {#if copied}
      <span class="col-start-1 row-start-1">{copiedLabel}</span>
    {/if}
  </span>
</span>
