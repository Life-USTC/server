<script lang="ts">
import type { BusOperatingService } from "@/features/bus/lib/bus-calendar-types";
import type { WorkspaceBusCopy } from "@/features/workspace/lib/bus-tab-types";

let {
  service,
  routeIds,
  copy,
}: {
  service: BusOperatingService;
  routeIds: number[];
  copy: WorkspaceBusCopy;
} = $props();
const sources = $derived(
  service.tables.filter((table) =>
    table.routeIds.some((id) => routeIds.includes(id)),
  ),
);
</script>

{#if sources.length}
  <div class="grid min-w-0 gap-2 text-sm">
    {#each sources as source (source.url)}
      <div class="grid gap-1">
        {#if source.boarding && source.pattern !== "off"}<p class="wrap-anywhere">{source.boarding}</p>{/if}
        <div class="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <a class="underline underline-offset-2" href={source.url} rel="noreferrer" target="_blank">
            {source.title} · {copy.service.source}
          </a>
          <span class="tabular-nums">{source.from} – {source.until}</span>
          {#if source.pattern === "off"}<span class="font-medium">{copy.service.off}</span>{/if}
        </div>
      </div>
    {/each}
    {#if service.sourceUrl && service.kind && service.kind !== "regular"}
      <a class="justify-self-start text-xs text-muted-foreground underline underline-offset-2" href={service.sourceUrl} rel="noreferrer" target="_blank">{copy.service.calendar}</a>
    {/if}
  </div>
{/if}
