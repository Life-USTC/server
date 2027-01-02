<script lang="ts">
import BotIcon from "@lucide/svelte/icons/bot";
import CalendarClockIcon from "@lucide/svelte/icons/calendar-clock";
import LayoutGrid from "@lucide/svelte/icons/layout-grid";
import LinkIcon from "@lucide/svelte/icons/link";
import StarIcon from "@lucide/svelte/icons/star";
import XIcon from "@lucide/svelte/icons/x";
import type { Snippet } from "svelte";
import { onMount } from "svelte";
import { latestRead } from "#lib/browser/latest-read.svelte.js";
import ModelLabel from "#lib/components/ModelLabel.svelte";
import { getShellCopy } from "#lib/components/shell/app-shell-actions.js";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Item from "#lib/components/ui/item/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";
import { type ModelIconName, modelIcons } from "#lib/model-icons.js";
import { getShellViewer } from "#lib/shell/shell-viewer.js";
import { savedOrigins } from "@/features/bus/lib/saved-origins";
import HomeCampusNow from "@/features/workspace/components/HomeCampusNow.svelte";
import { HOME_COMPACT_ITEM_COUNT } from "@/features/workspace/lib/anonymous-home-layout";
import { homeCard } from "@/features/workspace/lib/home-card.svelte";
import {
  type HomePanel,
  type HomeTile,
  readHomeLayout,
} from "@/features/workspace/lib/home-layout";
import { homeMasonry } from "@/features/workspace/lib/home-masonry";
import { fetchHomeViewer } from "@/features/workspace/lib/home-viewer-client";
import type { loadHomePage } from "@/features/workspace/server/anonymous-home-page-load";
import type { HomeListItem } from "@/features/workspace/server/anonymous-home-sections";
import {
  getLocalStorageItem,
  setLocalStorageItem,
} from "@/lib/browser/local-storage";
import {
  savedEventsPath,
  savedSearchPath,
  savedSectionsPath,
} from "@/lib/navigation/directory";
import HomeGuestPanel from "./HomeGuestPanel.svelte";
import HomeLayoutEditor from "./HomeLayoutEditor.svelte";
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
const shellCopy = getShellCopy();
const personalLinks = $derived([
  {
    href: savedSectionsPath,
    icon: modelIcons.section,
    label: shellCopy().nav.subscriptions,
  },
  {
    href: savedEventsPath,
    icon: modelIcons.activity,
    label: shellCopy().nav.activityFavorites,
  },
  { href: savedSearchPath, icon: StarIcon, label: shellCopy().nav.saved },
]);
const ownerId = $derived($shellViewer.viewer?.id);
const locale = $derived(data.locale);
let attempt = $state(0);
const viewer = $derived(
  ownerId ? { ownerId, locale, overviewWeek, attempt } : null,
);
const personal = latestRead(
  () => viewer,
  async (request, signal) => {
    const [{ default: Panel }, data] = await Promise.all([
      import("./HomePersonalOverview.svelte"),
      fetchHomeViewer(request, signal),
    ]);
    return data ? { Panel, data } : null;
  },
);
const overview = $derived(personal.value);

// Mount outside the boards to retain focus on public links during sign-in.
// Only render the two private snippets for the session that supplied them.
type PersonalPanel = Snippet<["schedule" | "shortcuts"]>;
let panels = $state.raw<{
  session: NonNullable<typeof overview>;
  render: PersonalPanel;
}>();
const home = $derived(data.homeCopy.homepage);
const info = $derived(home.information);
const pub = $derived(home.publicWorkspace);
const currentLocale = () => locale;
const boards = {
  weather: homeCard("weather", currentLocale),
  bus: homeCard("bus", currentLocale, undefined, () =>
    $shellViewer.status === "loading"
      ? null
      : savedOrigins(
          $shellViewer.status === "ready" ? (ownerId ?? null) : undefined,
        ).join(","),
  ),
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

const botNoticeKey = "life-ustc-home-bot-dismissed";
let showBotNotice = $state(false);

function dismissBotNotice() {
  showBotNotice = false;
  setLocalStorageItem(botNoticeKey, "1");
}

const preferenceKey = "life-ustc-home-layout";
let custom = $state.raw<HomeTile[] | null>(null);
let editing = $state(false);
const compactLists = $derived(viewer && !custom);
const panelNames = $derived({
  schedule: pub.layout.schedule,
  shortcuts: pub.layout.shortcuts,
  weather: data.homeCopy.weather.title,
  bus: pub.cards.bus.title,
  news: info.notices.title,
  activities: info.activities.title,
});

onMount(() => {
  showBotNotice = getLocalStorageItem(botNoticeKey) !== "1";
  custom = readHomeLayout(getLocalStorageItem(preferenceKey));
});

function applyLayout(next: HomeTile[] | null) {
  custom = next;
  setLocalStorageItem(preferenceKey, next ? JSON.stringify(next) : "columns");
}
</script>

{#snippet note(message: string)}
  <p class="text-muted-foreground text-sm">{message}</p>
{/snippet}

{#snippet itemList(items: HomeListItem[], emptyMessage: string, model?: ModelIconName)}
  {#if items.length === 0}
    {@render note(emptyMessage)}
  {:else}
    <Item.Group rows>
      {#each items as item, index (item.key)}
        {#if item.dayHeading && item.dayHeading !== items[index - 1]?.dayHeading}
          <h3 class={["pt-2 text-sm font-medium leading-snug", index >= HOME_COMPACT_ITEM_COUNT && "hidden lg:block"]}>{item.dayHeading}</h3>
        {/if}
        <Item.Root
          class={["min-h-12 min-w-0 px-0", index >= HOME_COMPACT_ITEM_COUNT && "hidden lg:flex"]}
          size="sm"
        >
          {#snippet child({ props })}
            <a href={item.href} {...props}>
              <Item.Content class="grid! min-w-0 grid-cols-1 items-baseline gap-x-3 gap-y-1 @min-[16rem]/home-card:grid-cols-[minmax(0,1fr)_fit-content(48%)]">
                <Item.Title class="block w-full min-w-0 line-clamp-none wrap-anywhere">
                  <ModelLabel {model}>{item.title}</ModelLabel>
                </Item.Title>
                {#if item.dateLabel}<span title={item.exactDate} class="record-meta min-w-0 text-balance tabular-nums @min-[16rem]/home-card:text-end">{item.dateLabel}</span>{/if}
                {#if item.meta}<Item.Description class="col-span-full line-clamp-none">{item.meta}</Item.Description>{/if}
              </Item.Content>
            </a>
          {/snippet}
        </Item.Root>
      {/each}
    </Item.Group>
  {/if}
{/snippet}

<div class="grid min-w-0 gap-4 pb-2 sm:gap-6 lg:gap-8">
  <header class="flex min-w-0 flex-wrap items-center justify-between gap-2">
    <h1 class="page-heading text-pretty">{pub.title}</h1>
    <div class="flex flex-wrap items-center gap-2">
      <Button
        variant={editing ? "secondary" : "ghost"}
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

  {#if showBotNotice}
    <div class="flex min-w-0 items-center rounded-lg bg-accent text-accent-foreground">
      <a class="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-3 py-2 text-sm wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring" href="/usage/bot">
        <BotIcon class="size-5 shrink-0 text-primary-text" aria-hidden="true" />
        <span>{pub.botNotice.title} <span class="font-medium text-primary-text underline underline-offset-4">{pub.botNotice.guide}</span></span>
      </a>
      <Button variant="ghost" class="size-11 shrink-0" aria-label={pub.botNotice.dismiss} onclick={dismissBotNotice}>
        <XIcon class="size-4" aria-hidden="true" />
      </Button>
    </div>
  {/if}

  {#if ownerId}
    <nav aria-label={shellCopy().shell.directory.shortcuts} class="grid grid-cols-3 gap-2 sm:gap-4" data-home-shortcuts>
      {#each personalLinks as link (link.href)}
        <a href={link.href} class="flex min-h-12 min-w-0 items-center justify-center gap-1 rounded-lg border bg-card px-1 py-2 text-center text-sm font-medium text-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring sm:gap-2 max-[380px]:flex-col">
          <link.icon class="size-4 shrink-0 text-primary-text" aria-hidden="true"/>
          <span class="text-balance [overflow-wrap:anywhere]">{link.label}</span>
        </a>
      {/each}
    </nav>
  {/if}
  {#snippet pending(panel: "schedule" | "shortcuts")}
    <HomeSection title={panelNames[panel]} icon={panel === "schedule" ? CalendarClockIcon : LinkIcon} busy>
      <div role="status" aria-label={panelNames[panel]} aria-busy="true" class="grid gap-3">
        {#if panel === "schedule"}
          <Skeleton class="h-11 w-full md:h-9" />
          <div aria-hidden="true" class="grid">
            {#each [0, 1, 2] as row (row)}
              <div class="grid min-h-16 grid-cols-[4rem_1fr] items-center gap-4 md:min-h-14">
                <Skeleton class="h-4 w-12" />
                <Skeleton class={row === 1 ? "h-4 w-1/2" : "h-4 w-3/4"} />
              </div>
            {/each}
          </div>
        {:else}
          <div aria-hidden="true" class="grid gap-1 @md/home-card:grid-cols-2">
            {#each [0, 1, 2, 3] as slot (slot)}
              <div class="flex min-h-13 items-center gap-3 px-2">
                <Skeleton class="size-8" />
                <Skeleton class="h-4 w-1/2" />
              </div>
            {/each}
          </div>
        {/if}
      </div>
    </HomeSection>
  {/snippet}

  {#if overview}
    {#key overview}
      {@const session = overview}
      <session.Panel
        data={session.data}
        {home}
        attach={(render) => {
          panels = { session, render };
          return () => { panels = undefined; };
        }}
      />
    {/key}
  {/if}

  {#snippet boardCard(panel: HomePanel, full = false)}
    <div class={["min-w-0", full ? "lg:col-[1/-1]" : "lg:col-start-(--home-column)"]} data-home-panel={panel} data-full={full}>
      {#if panel === "schedule" || panel === "shortcuts"}
        {#if !viewer}
          <HomeGuestPanel {panel} {home} />
        {:else if overview === null}
          {#if panel === "schedule"}
            <Alert.Message variant="destructive">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span>{home.personal.failed}</span>
                <Button variant="outline" class="min-h-11 text-foreground md:min-h-8" onclick={() => attempt++}>
                  {home.personal.retry}
                </Button>
              </div>
            </Alert.Message>
          {:else}
            <Button class="max-w-full justify-self-start whitespace-normal" href="/catalog/links" variant="outline">
              {home.personal.linksTitle}
            </Button>
          {/if}
        {:else if overview && panels?.session === overview}
          {@render panels.render(panel)}
        {:else}
          {@render pending(panel)}
        {/if}
      {:else if panel === "weather" || panel === "bus"}
        <HomeCampusNow board={boards[panel]} copy={data.homeCopy} />
      {:else if panel === "news"}
        <HomeSection busy={noticeList.loading}
          title={info.notices.title} icon={modelIcons.notification} href="/notices" linkLabel={info.notices.viewAll}
        >
          {#if !notices}
            {@render note(info.notices.unavailable)}
            <Button class="max-w-full justify-self-start whitespace-normal" variant="outline" size="sm" disabled={noticeList.loading} onclick={noticeList.retry}>{info.notices.retry}</Button>
          {:else}
            {@render itemList(compactLists ? notices.slice(0, 3) : notices, info.notices.empty)}
          {/if}
        </HomeSection>
      {:else}
        <HomeSection busy={activityList.loading}
          title={info.activities.title} icon={modelIcons.activity} href="/activities" linkLabel={info.activities.viewAll}
        >
          {#if !activities}
            {@render note(info.activities.unavailable)}
            <Button class="max-w-full justify-self-start whitespace-normal" variant="outline" size="sm" disabled={activityList.loading} onclick={activityList.retry}>{info.activities.retry}</Button>
          {:else if activities.length === 0}
            {@render note(info.activities.empty)}
          {:else}
            {#each [false, true] as crossDay (crossDay)}
              {@const group = activities.filter((item) => item.crossDay === crossDay)}
              {#if group.length}
                <div class="grid min-w-0 gap-1">
                  {#if crossDay || !group[0]?.dayHeading}<h3 class="text-sm font-medium leading-snug">{crossDay ? info.activities.crossDay : info.activities.upcoming}</h3>{/if}
                  {@render itemList(compactLists ? group.slice(0, 2) : group, info.activities.empty, "activity")}
                </div>
              {/if}
            {/each}
          {/if}
        </HomeSection>
      {/if}
    </div>
  {/snippet}
  {#if editing}
    <HomeLayoutEditor {custom} {panelNames} labels={pub.layout} {applyLayout} {boardCard} signedIn={!!viewer} />
  {:else if !custom}
    <div class="grid min-w-0 items-start gap-4 lg:grid-cols-2">
      <div class="grid min-w-0 gap-4">
        {#if viewer}
          {@render boardCard("schedule")}
          {@render boardCard("bus")}
        {:else}
          {@render boardCard("bus")}
          {@render boardCard("schedule")}
        {/if}
        {@render boardCard("shortcuts")}
      </div>
      <div class="grid min-w-0 gap-4">
        {@render boardCard("news")}
        {@render boardCard("activities")}
        {@render boardCard("weather")}
      </div>
    </div>
  {:else}
    <div use:homeMasonry={custom} class="grid min-w-0 content-start items-start gap-4 lg:grid-cols-2 lg:[--home-columns:2]">
      {#each custom as tile (tile.id)}
        {@render boardCard(tile.id, tile.full)}
      {/each}
    </div>
  {/if}
</div>
