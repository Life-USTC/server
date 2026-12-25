<script lang="ts">
import CloudSunIcon from "@lucide/svelte/icons/cloud-sun";
import { Button } from "#lib/components/ui/button/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";
import { modelIcons } from "#lib/model-icons.js";
import { HOME_COMPACT_ITEM_COUNT } from "@/features/workspace/lib/anonymous-home-layout";
import type { homeCard } from "@/features/workspace/lib/home-card.svelte";
import type { AnonymousHomePageCopy } from "@/features/workspace/server/workspace-page-load-types";
import HomeSection from "./HomeSection.svelte";

let {
  board,
  copy,
}: {
  board:
    | ReturnType<typeof homeCard<"bus">>
    | ReturnType<typeof homeCard<"weather">>;
  copy: AnonymousHomePageCopy;
} = $props();

const campusNow = $derived(copy.homepage.information.campusNow);
</script>

{#snippet note(message: string)}
  <p class="text-muted-foreground text-sm">{message}</p>
{/snippet}

{#snippet weatherPlaceholder()}
  <div aria-hidden="true" class="grid grid-cols-1 gap-x-4 gap-y-2 @min-[15rem]/home-card:grid-cols-2">
    {#each [0, 1] as tile (tile)}
      <div aria-hidden="true" class="grid min-w-0 gap-1">
        <Skeleton class="h-5 w-16 rounded" />
        <Skeleton class="h-8 w-20 rounded" />
        <Skeleton class="hidden h-5 w-24 rounded lg:block" />
        <Skeleton class="hidden h-8 w-full rounded lg:block" />
      </div>
    {/each}
  </div>
{/snippet}

{#snippet busPlaceholder()}
  <div aria-hidden="true" class="grid gap-1.5">
    <Skeleton aria-hidden="true" class="h-5 w-28 max-w-full rounded" />
    {#each Array.from({ length: HOME_COMPACT_ITEM_COUNT }, (_, index) => index) as row (row)}
      <Skeleton aria-hidden="true" class="h-6 w-full rounded" />
    {/each}
  </div>
{/snippet}

{#if board.section === "weather"}
  {@const weather = board.items}
  <HomeSection busy={board.loading}
    title={copy.weather.title} icon={CloudSunIcon} href="/catalog/weather" linkLabel={campusNow.weatherViewAll}
  >
    {#if weather === null || weather?.length === 0}
      {@render note(campusNow.weatherUnavailable)}
      <Button class="max-w-full justify-self-start whitespace-normal" variant="outline" size="sm" onclick={board.retry}>{campusNow.retryWeather}</Button>
    {:else if weather === undefined}
      {@render weatherPlaceholder()}
    {:else}
      <dl class="grid grid-cols-1 gap-x-4 gap-y-2 @min-[15rem]/home-card:grid-cols-2">
        {#each weather as tile (tile.locationKey)}
          <div class="min-w-0">
            <dt class="text-muted-foreground text-sm">
              {copy.weather.locationNames[tile.locationKey] ?? tile.locationKey}
            </dt>
            <dd class="grid min-w-0 gap-1">
              <span class="flex min-w-0 flex-wrap items-baseline gap-x-2">
                {#if tile.temperature}
                  <span class="font-semibold text-2xl tabular-nums tracking-tight">
                    {tile.temperature}
                  </span>
                {/if}
                <span class="min-w-0 text-muted-foreground text-sm">
                  {tile.condition}
                </span>
              </span>
              {#if tile.rangeLabel}
                <span class="hidden text-muted-foreground text-sm tabular-nums lg:block">
                  {tile.rangeLabel}
                </span>
              {/if}
              {#if tile.hourly.length > 0}
                <span class="hidden min-w-0 flex-wrap gap-x-3 gap-y-1 lg:flex">
                  <span class="sr-only">{campusNow.weatherHourly}</span>
                  {#each tile.hourly as hour (hour.key)}
                    <span class="grid shrink-0 justify-items-start">
                      <span class="text-muted-foreground text-xs tabular-nums">
                        {hour.label}
                      </span>
                      <span class="text-sm tabular-nums">{hour.temperature}</span>
                    </span>
                  {/each}
                </span>
              {/if}
            </dd>
          </div>
        {/each}
      </dl>
    {/if}
  </HomeSection>
{:else}
  {@const buses = board.items}
  <HomeSection busy={board.loading}
    title={copy.homepage.publicWorkspace.cards.bus.title} icon={modelIcons.bus} href="/catalog/bus" linkLabel={campusNow.busViewAll}
  >
    {#if buses === null}
      {@render note(campusNow.busUnavailable)}
      <Button class="max-w-full justify-self-start whitespace-normal" variant="outline" size="sm" onclick={board.retry}>{campusNow.retryBus}</Button>
    {:else if buses === undefined}
      {@render busPlaceholder()}
    {:else}
      {#each [buses, ...buses.additional] as bus (bus.originId)}
        <div class="grid min-w-0 gap-1" data-home-origin={bus.originId}>
          <a href={`/catalog/bus?from=${bus.originId}`} class="text-sm font-medium text-primary-text hover:underline">{bus.departures.length ? bus.originNote : bus.emptyNote}</a>
          {#if bus.departures.length}
            <ul class="record-list">
              {#each bus.departures as departure, index (departure.key)}
                <li
                  class={index < HOME_COMPACT_ITEM_COUNT ? "" : "hidden lg:block"}
                >
                  <a href={departure.href} class="flex min-h-11 min-w-0 py-3 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 hover:text-primary-text hover:underline">
                    <span class="record-title min-w-0">{departure.destination}</span>
                    <span class="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span class="tabular-nums">{departure.departureTime}</span>
                      <span class="record-meta">
                        {departure.relativeLabel}
                      </span>
                    </span>
                  </a>
                </li>
              {/each}
            </ul>
          {/if}
        </div>
      {/each}
    {/if}
  </HomeSection>
{/if}
