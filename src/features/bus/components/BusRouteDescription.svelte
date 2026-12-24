<script lang="ts">
let {
  description,
  origin,
  destination,
  showTerminal = false,
}: {
  description: string;
  origin?: string;
  destination?: string;
  showTerminal?: boolean;
} = $props();

const stops = $derived(description.split(/\s*(?:->|→)\s*/u));
</script>

{#if showTerminal && destination}
  <strong class="block font-semibold">{destination}</strong>
  <span class="block text-xs/4 font-normal text-muted-foreground">{stops.join(" → ")}</span>
{:else}
  {#each stops as stop, index (index)}
    {#if index > 0}{" → "}{/if}{#if stop === origin || stop === destination}<strong class="font-bold">{stop}</strong>{:else}{stop}{/if}
  {/each}
{/if}
