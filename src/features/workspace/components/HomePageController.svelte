<script lang="ts">
import ArrowDown from "@lucide/svelte/icons/arrow-down";
import ArrowUp from "@lucide/svelte/icons/arrow-up";
import CalendarClockIcon from "@lucide/svelte/icons/calendar-clock";
import LayoutGrid from "@lucide/svelte/icons/layout-grid";
import LinkIcon from "@lucide/svelte/icons/link";
import NewspaperIcon from "@lucide/svelte/icons/newspaper";
import SearchIcon from "@lucide/svelte/icons/search";
import SparklesIcon from "@lucide/svelte/icons/sparkles";
import type { Snippet } from "svelte";
import { onMount, tick } from "svelte";
import { Button } from "#lib/components/ui/button/index.js";
import * as Item from "#lib/components/ui/item/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";
import { getShellViewer } from "#lib/shell/shell-viewer.js";
import HomeCampusNow from "@/features/workspace/components/HomeCampusNow.svelte";
import { HOME_COMPACT_ITEM_COUNT } from "@/features/workspace/lib/anonymous-home-layout";
import { homeCard } from "@/features/workspace/lib/home-card.svelte";
import {
  type HomePanel,
  type HomeTile,
  homePresets,
  presetTiles,
  readHomeLayout,
} from "@/features/workspace/lib/home-layout";
import { homeMasonry } from "@/features/workspace/lib/home-masonry";
import type { loadHomePage } from "@/features/workspace/server/anonymous-home-page-load";
import type { HomeListItem } from "@/features/workspace/server/anonymous-home-sections";
import HomeSection from "./HomeSection.svelte";

type HomePageData = Awaited<ReturnType<typeof loadHomePage>>;

let {
  data,
  overviewWeek = null,
}: {
  data: HomePageData;
  overviewWeek?: string | null;
} = $props();

const shellViewer = getShellViewer();
const ownerId = $derived($shellViewer.viewer?.id);
const locale = $derived(data.locale);
const viewer = $derived(ownerId ? { ownerId, locale, overviewWeek } : null);
const home = $derived(data.homeCopy.homepage);
const info = $derived(home.information);
const pub = $derived(home.publicWorkspace);
const currentLocale = () => locale;
const boards = {
  weather: homeCard("weather", currentLocale),
  bus: homeCard("bus", currentLocale),
};
const noticeList = homeCard(
  "notices",
  currentLocale,
  () => data.information.notices,
);
const activityList = homeCard(
  "activities",
  currentLocale,
  () => data.information.activities,
);
const notices = $derived(noticeList.items);
const activities = $derived(activityList.items);

const preferenceKey = "life-ustc-home-layout";
let custom = $state.raw<HomeTile[] | null>(null);
let editing = $state(false);
let editorRows = $state<HTMLOListElement>();
const dailyColumns = $derived(Boolean(viewer && !custom));
const tiles = $derived(custom ?? presetTiles("day"));
const activePreset = $derived(
  !dailyColumns &&
    homePresets.find((key) =>
      presetTiles(key).every(
        (tile, i) => tile.id === tiles[i].id && tile.full === tiles[i].full,
      ),
    ),
);
const panelNames = $derived({
  schedule: pub.layout.schedule,
  shortcuts: pub.layout.shortcuts,
  weather: data.homeCopy.weather.title,
  bus: pub.cards.bus.title,
  news: info.notices.title,
  activities: info.activities.title,
});
onMount(() => {
  try {
    custom = readHomeLayout(localStorage.getItem(preferenceKey));
  } catch {
    // Storage may be blocked for this browser.
  }
});

function applyLayout(next: HomeTile[] | null) {
  custom = next;
  try {
    localStorage.setItem(
      preferenceKey,
      next ? JSON.stringify(next) : "columns",
    );
  } catch {
    // The current visit still uses the chosen layout.
  }
}

function toggleWidth(id: HomePanel) {
  applyLayout(
    tiles.map((tile) =>
      tile.id === id ? { ...tile, full: !tile.full } : tile,
    ),
  );
}

async function move(index: number, offset: -1 | 1) {
  const next = [...tiles];
  const other = index + offset;
  if (other < 0 || other >= next.length) return;
  [next[index], next[other]] = [next[other], next[index]];
  applyLayout(next);
  await tick();

  // Moving a keyed row can drop focus. At either end only the reverse move is enabled.
  const direction = other === 0 ? 1 : other === next.length - 1 ? -1 : offset;
  editorRows?.children[other]
    ?.querySelector<HTMLButtonElement>(`[data-move="${direction}"]`)
    ?.focus();
}

const destinations = $derived([
  { href: "/catalog/sections", label: pub.cards.sections.title },
  { href: "/catalog/links", label: pub.cards.links.title },
  { href: "/catalog/bus", label: pub.cards.bus.title },
  { href: "/usage/mobile", label: pub.cards.mobileApp.title },
  { href: "/catalog/courses", label: pub.cards.courses.title },
  { href: "/catalog/teachers", label: pub.cards.teachers.title },
]);
</script>

{#snippet note(message: string)}
  <p class="text-muted-foreground text-sm">{message}</p>
{/snippet}

{#snippet itemList(items: HomeListItem[], emptyMessage: string)}
  {#if items.length === 0}
    {@render note(emptyMessage)}
  {:else}
    <Item.Group rows>
      {#each items as item, index (item.key)}
        <Item.Root
          class={["min-h-12 min-w-0 px-0", index >= HOME_COMPACT_ITEM_COUNT && "hidden lg:flex"]}
          size="sm"
        >
          {#snippet child({ props })}
            <a href={item.href} {...props}>
              <Item.Content class="grid! min-w-0 grid-cols-[minmax(0,1fr)_fit-content(48%)] items-baseline gap-x-3 gap-y-1">
                <Item.Title class="block w-full min-w-0 line-clamp-none break-words">{item.title}</Item.Title>
                {#if item.dateLabel}<span class="record-meta min-w-0 break-words text-end tabular-nums">{item.dateLabel}</span>{/if}
                {#if item.meta}<Item.Description class="col-span-full line-clamp-none">{item.meta}</Item.Description>{/if}
              </Item.Content>
            </a>
          {/snippet}
        </Item.Root>
      {/each}
    </Item.Group>
  {/if}
{/snippet}

<svelte:head>
  <title>{pub.title} - Life@USTC</title>
</svelte:head>

<div class="grid min-w-0 gap-4 pb-2 sm:gap-6 lg:gap-8">
  <header class="flex min-w-0 flex-wrap items-center justify-between gap-2">
    <h1 class="page-heading text-pretty">{pub.title}</h1>
    <div class="flex flex-wrap items-center gap-2">
      <Button icon={SearchIcon} href="/catalog/sections" variant="outline" size="sm" class="min-h-11 md:min-h-8">
        {pub.cards.sections.title}
      </Button>
      <Button
        variant={editing ? "secondary" : "outline"}
        size="sm"
        class="min-h-11 min-w-11 md:min-h-8"
        aria-expanded={editing}
        aria-controls="home-layout-editor"
        aria-label={editing ? pub.layout.done : pub.layout.edit}
        title={editing ? pub.layout.done : pub.layout.edit}
        onclick={() => editing = !editing}
      >
        {#if editing}
          {pub.layout.done}
        {:else}
          <LayoutGrid aria-hidden="true" class="size-4 min-[380px]:hidden" />
          <span class="max-[380px]:sr-only">{pub.layout.edit}</span>
        {/if}
      </Button>
    </div>
  </header>

  {#if editing}
    <section id="home-layout-editor" aria-label={pub.layout.label} class="grid gap-3 border-y py-4">
      <div class={viewer ? "grid grid-cols-2 gap-2 sm:flex sm:flex-wrap" : "flex flex-wrap gap-2"}>
        {#if viewer}
          <Button
            variant={dailyColumns ? "secondary" : "outline"}
            size="sm"
            aria-pressed={dailyColumns}
            onclick={() => applyLayout(null)}
          >
            {pub.layout.columns}
          </Button>
        {/if}
        {#each homePresets as key (key)}
          <Button
            size="sm"
            variant={activePreset === key ? "secondary" : "outline"}
            aria-pressed={activePreset === key}
            data-preset={key}
            onclick={() => applyLayout(presetTiles(key))}
          >
            {pub.layout[key]}
          </Button>
        {/each}
      </div>
      <p class="record-meta">{dailyColumns ? pub.layout.choose : pub.layout.help}</p>
      {#if !dailyColumns}
        <ol class="divide-y" bind:this={editorRows}>
          {#each tiles as tile, i (tile.id)}
            {@const name = panelNames[tile.id]}
            <li data-layout-row={tile.id} class="flex items-center justify-between gap-2 py-1">
              <span class="min-w-0 text-sm font-medium wrap-anywhere">{name}</span>
              <div class="flex shrink-0 items-center gap-1">
                <Button
                  variant="outline" size="sm" data-width-toggle
                  aria-label={name + " · " + pub.layout.full} aria-pressed={tile.full}
                  onclick={() => toggleWidth(tile.id)}
                >
                  {tile.full ? pub.layout.full : pub.layout.half}
                </Button>
                <Button
                  variant="ghost" size="icon" icon={ArrowUp} data-move="-1"
                  disabled={i === 0} aria-label={pub.layout.up + " · " + name}
                  onclick={() => move(i, -1)}
                />
                <Button
                  variant="ghost" size="icon" icon={ArrowDown} data-move="1"
                  disabled={i === tiles.length - 1} aria-label={pub.layout.down + " · " + name}
                  onclick={() => move(i, 1)}
                />
              </div>
            </li>
          {/each}
        </ol>
      {/if}
    </section>
  {/if}
  {#snippet boardCard(panel: HomePanel, personal?: Snippet<["schedule" | "shortcuts"]>, full = false)}
    <div class={["min-w-0", full && "lg:col-span-2"]} data-home-panel={panel} data-full={full}>
      {#if panel === "schedule" || panel === "shortcuts"}
        {#if personal}
          {@render personal(panel)}
        {:else if panel === "schedule"}
          <HomeSection title={info.signInPrompt.title} icon={CalendarClockIcon}>
            <Button class="justify-self-start" href="/account/sign-in">{home.actions.signIn}</Button>
          </HomeSection>
        {:else}
          <HomeSection title={pub.layout.shortcuts} icon={LinkIcon}>
            <nav aria-label={pub.exploreLabel} class="flex flex-wrap items-center gap-x-4 gap-y-1">
              {#each destinations as destination (destination.href)}
                <Button class="px-0" href={destination.href} size="sm" variant="link">{destination.label}</Button>
              {/each}
            </nav>
          </HomeSection>
        {/if}
      {:else if panel === "weather" || panel === "bus"}
        <HomeCampusNow board={boards[panel]} copy={data.homeCopy} />
      {:else if panel === "news"}
        <HomeSection busy={noticeList.loading}
          title={info.notices.title} icon={NewspaperIcon} href="/news" linkLabel={info.notices.viewAll}
        >
          {#if !notices}
            {@render note(info.notices.unavailable)}
            <Button class="justify-self-start" variant="outline" size="sm" disabled={noticeList.loading} onclick={noticeList.retry}>{info.notices.retry}</Button>
          {:else}
            {@render itemList(dailyColumns ? notices.slice(0, 3) : notices, info.notices.empty)}
          {/if}
        </HomeSection>
      {:else}
        <HomeSection busy={activityList.loading}
          title={info.activities.title} icon={SparklesIcon} href="/catalog/young-events" linkLabel={info.activities.viewAll}
        >
          {#if !activities}
            {@render note(info.activities.unavailable)}
            <Button class="justify-self-start" variant="outline" size="sm" disabled={activityList.loading} onclick={activityList.retry}>{info.activities.retry}</Button>
          {:else if activities.length === 0}
            {@render note(info.activities.empty)}
          {:else}
            {#each [false, true] as crossDay (crossDay)}
              {@const group = activities.filter((item) => item.crossDay === crossDay)}
              {#if group.length}
                <div class="grid min-w-0 gap-1">
                  {#if crossDay || activities.some((item) => item.crossDay)}<h3 class="text-sm font-medium leading-snug">{crossDay ? info.activities.crossDay : info.activities.upcoming}</h3>{/if}
                  {@render itemList(dailyColumns ? group.slice(0, 2) : group, info.activities.empty)}
                </div>
              {/if}
            {/each}
          {/if}
        </HomeSection>
      {/if}
    </div>
  {/snippet}
  {#snippet board(personal?: Snippet<["schedule" | "shortcuts"]>)}
    {#if dailyColumns}
      <div class="grid min-w-0 items-start gap-4 lg:grid-cols-2">
        <div class="grid min-w-0 gap-4">
          {@render boardCard("schedule", personal)}
          {@render boardCard("shortcuts", personal)}
          {@render boardCard("bus")}
        </div>
        <div class="grid min-w-0 gap-4">
          {@render boardCard("news")}
          {@render boardCard("activities")}
          {@render boardCard("weather")}
        </div>
      </div>
    {:else}
      <div use:homeMasonry={tiles} class="grid min-w-0 content-start items-start gap-4 lg:grid-cols-2 lg:[--home-columns:2]">
        {#each tiles as tile (tile.id)}
          {@render boardCard(tile.id, personal, tile.full)}
        {/each}
      </div>
    {/if}
  {/snippet}
  {#if viewer}
    {#await import("./HomePersonalOverview.svelte")}
      <Skeleton class="h-48 w-full" aria-hidden="true" />
    {:then { default: HomePersonalOverview }}
      {#key viewer}
        <HomePersonalOverview {...viewer} {home} children={board} />
      {/key}
    {/await}
  {:else}
    {@render board()}
  {/if}
</div>
