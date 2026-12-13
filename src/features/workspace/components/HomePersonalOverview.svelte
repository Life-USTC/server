<script lang="ts">
import { onMount, type Snippet } from "svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";
import { personalCalendar } from "@/features/workspace/lib/personal-calendar.svelte";
import type { HomeViewerData } from "@/features/workspace/lib/workspace-controller-types";
import {
  applyCatalogLinkPinnedSlugs,
  currentCatalogLinkReturnTo,
  submitWorkspaceLinkPinRequest,
} from "@/features/workspace/lib/workspace-link-pin-client";
import type { AppLocale } from "@/i18n/config";
import { HOME_VIEWER_PATH } from "@/lib/navigation/internal-routes";
import type { getAnonymousHomePageCopy } from "@/lib/shell/page-copy";
import { addCampusDays } from "@/lib/time/campus-date";
import OverviewLinksGrid from "./OverviewLinksGrid.svelte";
import OverviewTab from "./OverviewTab.svelte";

let {
  children,
  home,
  ownerId,
  locale,
  overviewWeek,
}: {
  children: Snippet<[Snippet<["schedule" | "shortcuts"]>]>;
  ownerId: string;
  home: ReturnType<typeof getAnonymousHomePageCopy>["homepage"];
  locale: AppLocale;
  overviewWeek: string | null;
} = $props();

// The parent keys this component by account, locale and requested preview week.
const controller = new AbortController();
const { signal } = controller;
const copy = $derived(home.personal);
const labels = $derived(home.publicWorkspace.layout);
let data = $state.raw<HomeViewerData | null>();
let pinnedSlugs = $state.raw<string[]>();
const links = $derived(data?.overview?.overviewLinks ?? []);
const today = $derived(data?.overview?.calendar?.todayDate);
const calendar = personalCalendar(() =>
  today ? { ownerId, locale, from: today, to: addCampusDays(today, 6) } : null,
);

let view = $state("today");
let updatingCatalogLinkSlug = $state<string | null>(null);
let pinError = $state<string | null>(null);

async function load() {
  data = undefined;
  const query = overviewWeek ? `?${new URLSearchParams({ overviewWeek })}` : "";
  try {
    const res = await fetch(`${HOME_VIEWER_PATH}${query}`, {
      cache: "no-store",
      headers: { accept: "application/json" },
      signal,
    });
    if (res.ok) {
      const body: HomeViewerData = await res.json();
      if (
        body.signedIn &&
        body.locale === locale &&
        body.copy &&
        body.navStats?.user.id === ownerId &&
        body.overview?.calendar
      ) {
        if (!signal.aborted) data = body;
        return;
      }
    }
  } catch {
    // The schedule owns the retry action for both private panels.
  }
  if (!signal.aborted) data = null;
}

onMount(() => {
  void load();
  return () => controller.abort();
});

async function submitWorkspaceLinkPin(slug: string, action: "pin" | "unpin") {
  if (!data?.overview || updatingCatalogLinkSlug) return;
  updatingCatalogLinkSlug = slug;
  pinError = null;
  try {
    const pinned = await submitWorkspaceLinkPinRequest({
      action,
      fallbackMessage: data.copy.workspace.linkHub.pinFailedDescription,
      returnTo: currentCatalogLinkReturnTo(),
      slug,
    });
    if (!signal.aborted) pinnedSlugs = pinned;
  } catch (error) {
    if (!signal.aborted)
      pinError = error instanceof Error ? error.message : copy.failed;
  } finally {
    if (!signal.aborted) updatingCatalogLinkSlug = null;
  }
}
</script>

{#snippet personal(panel: "schedule" | "shortcuts")}
  {#if data === undefined}
    <div aria-busy="true" aria-label={copy.title} role="status" class="grid min-w-0 gap-3">
      <Skeleton class="h-6 w-32" />
      <Skeleton class="h-32 w-full" />
    </div>
  {:else if data === null}
    {#if panel === "schedule"}
      <Alert.Message variant="destructive">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span>{copy.failed}</span>
          <Button variant="outline" class="min-h-11 text-foreground md:min-h-8" onclick={load}>
            {copy.retry}
          </Button>
        </div>
      </Alert.Message>
    {:else}
      <Button class="justify-self-start" href="/catalog/links" variant="outline">
        {copy.linksTitle}
      </Button>
    {/if}
  {:else if panel === "schedule"}
    <OverviewTab signedData={data} {labels} {calendar} bind:view />
  {:else}
    {#if pinError}
      <Alert.Message variant="destructive">{pinError}</Alert.Message>
    {/if}
    <OverviewLinksGrid
      title={labels.shortcuts}
      workspaceCopy={data.copy.workspace}
      links={pinnedSlugs ? applyCatalogLinkPinnedSlugs(links, pinnedSlugs) : links}
      {submitWorkspaceLinkPin}
      {updatingCatalogLinkSlug}
    />
  {/if}
{/snippet}

{@render children(personal)}
