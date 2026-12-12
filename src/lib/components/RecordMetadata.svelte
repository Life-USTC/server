<script lang="ts">
let {
  values,
  code,
}: { values: (string | null | undefined)[]; code?: string | null } = $props();
const visible = $derived(
  values.filter((value): value is string => Boolean(value?.trim())),
);
</script>

{#if code || visible.length}
  <div class="record-meta flex basis-full flex-wrap items-baseline gap-x-2 gap-y-1" data-slot="record-metadata">
    {#if code}<span class="font-mono">{code}</span>{/if}
    {#each visible as value, index}
      {#if index || code}<span aria-hidden="true">·</span>{/if}
      <span class="min-w-0 [overflow-wrap:anywhere]">{value}</span>
    {/each}
  </div>
{/if}
