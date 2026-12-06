<script lang="ts">
import ArrowDown from "@lucide/svelte/icons/arrow-down";
import ArrowUp from "@lucide/svelte/icons/arrow-up";
import CalendarClockIcon from "@lucide/svelte/icons/calendar-clock";
import LinkIcon from "@lucide/svelte/icons/link";
import NewspaperIcon from "@lucide/svelte/icons/newspaper";
import SearchIcon from "@lucide/svelte/icons/search";
import SparklesIcon from "@lucide/svelte/icons/sparkles";
import type { Snippet } from "svelte";
import { onMount } from "svelte";
import { Button } from "#lib/components/ui/button/index.js";
import * as Item from "#lib/components/ui/item/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";
import { getShellViewer } from "#lib/shell/shell-viewer.js";
import DemoNotice from "@/features/demo/components/DemoNotice.svelte";
import { homePublicReadEpoch } from "@/features/demo/lib/demo-home-owner";
import { isDemoNavigationDestination } from "@/features/demo/lib/demo-navigation";
import type { DemoView } from "@/features/demo/lib/demo-types";
import HomeCampusNow from "@/features/workspace/components/HomeCampusNow.svelte";
import { HOME_COMPACT_ITEM_COUNT } from "@/features/workspace/lib/anonymous-home-layout";
import { homeMasonry } from "@/features/workspace/lib/home-masonry";
import type { loadHomePage } from "@/features/workspace/server/anonymous-home-page-load";
import type {
  AnonymousHomeInformation,
  HomeListItem,
} from "@/features/workspace/server/anonymous-home-sections";
import {
  HOME_ACTIVITIES_PATH,
  HOME_NOTICES_PATH,
} from "@/lib/navigation/internal-routes";
import HomeSection from "./HomeSection.svelte";

type HomePageData = Awaited<ReturnType<typeof loadHomePage>> & {
  demo?: DemoView | null;
};

let {
  data,
  snapshotAt = null,
  overviewWeek = null,
}: {
  data: HomePageData;
  snapshotAt?: string | null;
  overviewWeek?: string | null;
} = $props();

const shellViewer = getShellViewer();
const pageDemo = $derived(data.demo ?? null);
const demo = $derived(pageDemo ?? $shellViewer.demo ?? null);
const hasPersonalOverview = $derived(
  Boolean(pageDemo || $shellViewer.demo || $shellViewer.viewer),
);
const publicReadEpoch = $derived(homePublicReadEpoch($shellViewer, pageDemo));
// Trusted SSR demo samples may render while bootstrap verifies client ownership.
const publicDataReady = $derived(
  Boolean(
    publicReadEpoch ||
      (pageDemo &&
        $shellViewer.demo?.fixtureVersion === pageDemo.fixtureVersion &&
        $shellViewer.demo?.expiresAt === pageDemo.expiresAt),
  ),
);
const home = $derived(data.homeCopy.homepage);
const info = $derived(home.information);
const campusNow = $derived(info.campusNow);
const pub = $derived(home.publicWorkspace);
function publicList<K extends "notices" | "activities">(
  section: K,
  path: string,
) {
  let recovered = $state<{
    epoch: string;
    items: AnonymousHomeInformation[K];
  }>();
  let request = $state.raw<AbortController>();

  $effect(() => {
    void data.information[section];
    void data.locale;
    void pageDemo?.expiresAt;
    void publicReadEpoch;
    recovered = undefined;
    return () => {
      request?.abort();
      request = undefined;
    };
  });

  async function retry() {
    const epoch = publicReadEpoch;
    if (!epoch || request) return;
    const controller = new AbortController();
    request = controller;
    try {
      const response = await fetch(path, {
        cache: "no-store",
        headers: { accept: "application/json" },
        signal: controller.signal,
      });
      if (!response.ok) return;
      const body: Partial<AnonymousHomeInformation> = await response.json();
      const items = body[section];
      if (
        items != null &&
        !controller.signal.aborted &&
        epoch === publicReadEpoch
      )
        recovered = { epoch, items };
    } catch {
      // Leave the retry action available after a network failure.
    } finally {
      if (request === controller) request = undefined;
    }
  }

  return {
    get items() {
      if (!publicDataReady) return null;
      return recovered?.epoch === publicReadEpoch
        ? recovered.items
        : data.information[section];
    },
    get loading() {
      return Boolean(request);
    },
    retry,
  };
}

const noticeList = publicList("notices", HOME_NOTICES_PATH);
const activityList = publicList("activities", HOME_ACTIVITIES_PATH);
const notices = $derived(noticeList.items);
const activities = $derived(activityList.items);

const layouts = {
  day: ["schedule", "shortcuts", "news", "activities", "weather", "bus"],
  campus: ["news", "activities", "weather", "bus", "schedule", "shortcuts"],
  links: ["shortcuts", "weather", "bus", "schedule", "news", "activities"],
} as const;
type Preset = keyof typeof layouts;
const presets: Preset[] = ["day", "campus", "links"];
type Panel = (typeof layouts.day)[number];
type Tile = { id: Panel; full: boolean };
function presetTiles(key: Preset): Tile[] {
  return layouts[key].map((id) => ({
    id,
    full: key === "day" && id === "schedule",
  }));
}
const preferenceKey = "life-ustc-home-layout";
let tiles = $state<Tile[]>(presetTiles("day"));
let editing = $state(false);
let useColumns = $state(true);
const dailyColumns = $derived(hasPersonalOverview && useColumns);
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
    const saved = localStorage.getItem(preferenceKey);
    if (!saved || saved === "columns") return;
    const legacy = presets.find((key) => key === saved);
    if (legacy) {
      useColumns = false;
      tiles = presetTiles(legacy);
      return;
    }
    const parsed = JSON.parse(saved);
    if (
      !Array.isArray(parsed) ||
      parsed.some((tile) => !tile || typeof tile.full !== "boolean")
    )
      return;
    const migrated: Tile[] = parsed.flatMap((tile) =>
      tile.id === "links"
        ? [
            { ...tile, id: "weather" },
            { ...tile, id: "bus" },
          ]
        : tile.id === "schedule" && parsed.some((item) => item.id === "links")
          ? [tile, { ...tile, id: "shortcuts" }]
          : [tile],
    );
    if (
      migrated.length === layouts.day.length &&
      layouts.day.every((id) => migrated.some((tile) => tile.id === id))
    ) {
      useColumns = false;
      tiles = migrated;
    }
  } catch {
    // Keep the default layout when the preference cannot be read.
  }
});
function restoreColumns() {
  useColumns = true;
  try {
    localStorage.setItem(preferenceKey, "columns");
  } catch {
    // Storage is optional.
  }
}
function applyLayout(next: Tile[]) {
  useColumns = false;
  tiles = next;
  try {
    localStorage.setItem(preferenceKey, JSON.stringify(next));
  } catch {
    // The current visit still uses the chosen layout.
  }
}
function move(index: number, offset: number) {
  const next = [...tiles];
  const other = index + offset;
  if (other < 0 || other >= next.length) return;
  [next[index], next[other]] = [next[other], next[index]];
  applyLayout(next);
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
        {@const disabled = Boolean(demo && !isDemoNavigationDestination(item.href))}
        <Item.Root
          class={["min-h-12 min-w-0 px-0", index >= HOME_COMPACT_ITEM_COUNT && "hidden lg:flex"]}
          size="sm"
        >
          {#snippet child({ props })}
            <svelte:element this={disabled ? "div" : "a"} href={disabled ? undefined : item.href} role={disabled ? "link" : undefined} aria-disabled={disabled ? true : undefined} aria-describedby={disabled ? "demo-unavailable" : undefined} tabindex={disabled ? -1 : undefined} {...props}>
              <Item.Content class="grid! min-w-0 grid-cols-[minmax(0,1fr)_fit-content(48%)] items-baseline gap-x-3 gap-y-1">
                <Item.Title class="block w-full min-w-0 line-clamp-none break-words">{item.title}</Item.Title>
                {#if item.dateLabel}<span class="record-meta min-w-0 break-words text-end tabular-nums">{item.dateLabel}</span>{/if}
                {#if item.meta}<Item.Description class="col-span-full line-clamp-none">{item.meta}</Item.Description>{/if}
              </Item.Content>
            </svelte:element>
          {/snippet}
        </Item.Root>
      {/each}
    </Item.Group>
  {/if}
{/snippet}

<svelte:head>
  <title>{pub.title} - Life@USTC</title>
</svelte:head>

<div class="grid min-w-0 gap-6 pb-2 lg:gap-8">
  {#if demo}
    <DemoNotice {demo} locale={data.locale}><p>{data.locale === "en-us" ? "September 24, 2026 snapshot. Notices, events and shuttle times come from USTC. The personal schedule and weather are examples." : "2026 年 9 月 24 日快照。通知、活动和班次取自校方公开资料；个人安排和天气为示例。"}</p></DemoNotice>
  {/if}
  <header class="flex min-w-0 flex-wrap items-center justify-between gap-4">
    <div class="grid min-w-0 gap-1">
      <h1 class="page-heading text-pretty">{pub.title}</h1>
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <Button icon={SearchIcon} href="/catalog/sections" variant="outline" data-testid="home-section-search">
        {pub.cards.sections.title}
      </Button>
      <Button variant="outline" aria-expanded={editing} aria-controls="home-layout-editor" onclick={() => editing = !editing}>
        {editing ? pub.layout.done : pub.layout.edit}
      </Button>
    </div>
  </header>

  {#if editing}
    <section id="home-layout-editor" aria-label={pub.layout.label} class="grid gap-3 border-y py-4">
      <div class="flex flex-wrap gap-2">
        {#if hasPersonalOverview}<Button variant={dailyColumns ? "secondary" : "outline"} size="sm" aria-pressed={dailyColumns} onclick={restoreColumns}>{pub.layout.columns}</Button>{/if}
        {#each presets as key (key)}
          {@const active = !dailyColumns && presetTiles(key).every((tile, i) => tile.id === tiles[i].id && tile.full === tiles[i].full)}
          <Button size="sm" variant={active ? "secondary" : "outline"} aria-pressed={active} data-preset={key}
            onclick={() => applyLayout(presetTiles(key))}>{pub.layout[key]}</Button>
        {/each}
      </div>
      {#if !dailyColumns}
      <ol class="divide-y">
        {#each tiles as tile, i (tile.id)}
          <li data-layout-row={tile.id} class="flex flex-wrap items-center justify-between gap-2 py-1">
            <span class="text-sm font-medium">{panelNames[tile.id]}</span>
            <div class="flex items-center gap-1">
              <Button variant="outline" size="sm" data-width-toggle aria-label={panelNames[tile.id] + " · " + pub.layout.full} aria-pressed={tile.full}
                onclick={() => applyLayout(tiles.map((item) => item.id === tile.id ? { ...item, full: !item.full } : item))}>{tile.full ? pub.layout.full : pub.layout.half}</Button>
              <Button variant="ghost" size="icon" icon={ArrowUp} disabled={i === 0} aria-label={pub.layout.up + " · " + panelNames[tile.id]} onclick={() => move(i, -1)} />
              <Button variant="ghost" size="icon" icon={ArrowDown} disabled={i === tiles.length - 1} aria-label={pub.layout.down + " · " + panelNames[tile.id]} onclick={() => move(i, 1)} />
            </div>
          </li>
        {/each}
      </ol>
      {/if}
    </section>
  {/if}
  {#snippet boardCard(panel: Panel, personal?: Snippet<["schedule" | "shortcuts"]>, full = false)}
    <div class={["min-w-0", full && "lg:col-span-2"]} data-home-panel={panel} data-full={full}>
      {#if panel === "schedule" || panel === "shortcuts"}
        {#if personal}
          {@render personal(panel)}
        {:else if panel === "schedule"}
          <HomeSection title={info.signInPrompt.title} icon={CalendarClockIcon} testId="home-sign-in">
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
        <HomeCampusNow section={panel} demo={pageDemo} busTitle={pub.cards.bus.title} locale={data.locale}
          {campusNow} weatherLocationNames={data.homeCopy.weather.locationNames} weatherTitle={data.homeCopy.weather.title} />
        {:else if panel === "news"}
          <HomeSection demo={Boolean(demo)} testId="home-notices" busy={!publicDataReady || noticeList.loading}
            title={info.notices.title} icon={NewspaperIcon} href={demo ? undefined : "/news"} linkLabel={info.notices.viewAll}
          >
            {#if !publicDataReady}
              <Skeleton class="h-24 w-full" aria-hidden="true" />
            {:else if notices === null}
              {@render note(info.notices.unavailable)}
              <Button class="justify-self-start" variant="outline" size="sm" disabled={noticeList.loading} onclick={noticeList.retry}>{info.notices.retry}</Button>
            {:else}
              {@render itemList(dailyColumns ? notices.slice(0, 3) : notices, info.notices.empty)}
            {/if}
          </HomeSection>
        {:else}
          <HomeSection demo={Boolean(demo)} testId="home-activities" busy={!publicDataReady || activityList.loading}
            title={info.activities.title} icon={SparklesIcon} href={demo ? undefined : "/catalog/young-events"} linkLabel={info.activities.viewAll}
          >
            {#if !publicDataReady}
              <Skeleton class="h-24 w-full" aria-hidden="true" />
            {:else if activities === null}
              {@render note(info.activities.unavailable)}
              <Button class="justify-self-start" variant="outline" size="sm" disabled={activityList.loading} onclick={activityList.retry}>{info.activities.retry}</Button>
            {:else if activities.length === 0}
              {@render note(info.activities.empty)}
            {:else}
              {#each [false, true] as crossDay}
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
      <div data-testid="home-daily-columns" class="grid min-w-0 items-start gap-4 lg:grid-cols-2">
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
  {#if hasPersonalOverview}
    {#await import("./HomePersonalOverview.svelte")}
      <Skeleton class="h-48 w-full" aria-hidden="true" />
    {:then { default: HomePersonalOverview }}
      <HomePersonalOverview copy={home.personal} locale={data.locale} {snapshotAt} {overviewWeek} demo={pageDemo} children={board} />
    {/await}
  {:else}
    {@render board()}
  {/if}
</div>
