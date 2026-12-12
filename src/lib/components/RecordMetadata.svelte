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
  <div class="record-meta flex min-w-0 basis-full flex-wrap items-baseline gap-x-3 gap-y-1" data-slot="record-metadata">
    {#if code}<span class="min-w-0 font-mono wrap-anywhere">{code}</span>{/if}
    {#each visible as value, index (index)}
      <span class="min-w-0 wrap-anywhere">{value}</span>
    {/each}
  </div>
{/if}
