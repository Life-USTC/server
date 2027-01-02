<script lang="ts">
import type { Snippet } from "svelte";
import ModelLabel from "#lib/components/ModelLabel.svelte";

interface Props {
  title: string;
  source?: string | null;
  time?: string | null;
  location?: string | null;
  facts?: string[];
  status?: Snippet;
}

let { title, source, time, location, facts = [], status }: Props = $props();
const sourceLine = $derived([source, ...facts].filter(Boolean).join(" · "));
</script>

<span class="grid w-full min-w-0 max-w-full gap-y-0.5">
  <span class="@container/activity-card-row flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
    <span class="record-title w-0 min-w-0 flex-1 group-hover:underline group-hover:underline-offset-4 @max-[16rem]/activity-card-row:w-full @max-[16rem]/activity-card-row:flex-none @max-[16rem]/activity-card-row:[&_svg]:me-px" data-slot="item-title">
      <ModelLabel model="activity"><span class="line-clamp-2">{title}</span></ModelLabel>
    </span>
    {#if status}
      <span class="shrink-0 @max-[16rem]/activity-card-row:basis-full">{@render status()}</span>
    {/if}
  </span>
  {#if time || location}
    <span class="record-meta flex min-w-0 flex-wrap gap-x-3 wrap-anywhere" data-slot="item-description">
      {#if time}<span class="tabular-nums">{time}</span>{/if}
      {#if location}<span>{location}</span>{/if}
    </span>
  {/if}
  {#if sourceLine}<span class="text-xs leading-5 text-muted-foreground wrap-anywhere">{sourceLine}</span>{/if}
</span>
