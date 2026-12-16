<script lang="ts">
let {
  description,
  origin,
  destination,
}: {
  description: string;
  origin?: string;
  destination?: string;
} = $props();

const stops = $derived(description.split(/\s*(?:->|→)\s*/u));
</script>

{#each stops as stop, index (index)}
  {#if index > 0}{" → "}{/if}{#if stop === origin || stop === destination}<strong class="font-bold">{stop}</strong>{:else}{stop}{/if}
{/each}
