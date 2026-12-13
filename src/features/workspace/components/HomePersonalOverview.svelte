<script lang="ts">
import { onMount, type Snippet } from "svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import { personalCalendar } from "@/features/workspace/lib/personal-calendar.svelte";
import type { HomeViewerData } from "@/features/workspace/lib/workspace-controller-types";
import {
  applyCatalogLinkPinnedSlugs,
  currentCatalogLinkReturnTo,
  submitWorkspaceLinkPinRequest,
} from "@/features/workspace/lib/workspace-link-pin-client";
import type { AnonymousHomePageCopy } from "@/features/workspace/server/workspace-page-load-types";
import { addCampusDays } from "@/lib/time/campus-date";
import OverviewLinksGrid from "./OverviewLinksGrid.svelte";
import OverviewTab from "./OverviewTab.svelte";

let {
  attach,
  home,
  data,
}: {
  attach: (render: Snippet<["schedule" | "shortcuts"]>) => () => void;
  home: AnonymousHomePageCopy["homepage"];
  data: HomeViewerData;
} = $props();

const copy = $derived(home.personal);
const labels = $derived(home.publicWorkspace.layout);
let pinnedSlugs = $state.raw<string[]>();
const links = $derived(data.overview?.overviewLinks ?? []);
const today = $derived(data.overview?.calendar?.todayDate);
const calendar = personalCalendar(() =>
  today
    ? {
        ownerId: data.navStats.user.id,
        locale: data.locale,
        from: today,
        to: addCampusDays(today, 6),
      }
    : null,
);

let view = $state("today");
let updatingCatalogLinkSlug = $state<string | null>(null);
let pinError = $state<string | null>(null);

onMount(() => attach(personal));

async function submitWorkspaceLinkPin(slug: string, action: "pin" | "unpin") {
  if (updatingCatalogLinkSlug) return;
  updatingCatalogLinkSlug = slug;
  pinError = null;
  try {
    const pinned = await submitWorkspaceLinkPinRequest({
      action,
      fallbackMessage: data.copy.workspace.linkHub.pinFailedDescription,
      returnTo: currentCatalogLinkReturnTo(),
      slug,
    });
    pinnedSlugs = pinned;
  } catch (error) {
    pinError = error instanceof Error ? error.message : copy.failed;
  } finally {
    updatingCatalogLinkSlug = null;
  }
}
</script>

{#snippet personal(panel: "schedule" | "shortcuts")}
  {#if panel === "schedule"}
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
