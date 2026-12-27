<script lang="ts">
import { onMount, type Snippet } from "svelte";
import { personalCalendar } from "@/features/calendar/lib/personal-calendar.svelte";
import { LinkPins } from "@/features/workspace/lib/link-pins.svelte";
import type { HomeViewerData } from "@/features/workspace/lib/workspace-controller-types";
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
const owner = $derived(data.navStats.user.id);
const pins = $derived(new LinkPins(owner));
const links = $derived(data.overview?.overviewLinks ?? []);
const today = $derived(data.overview?.calendar?.todayDate);
const calendar = personalCalendar(() =>
  today
    ? {
        ownerId: owner,
        activitiesOnly: true,
        locale: data.locale,
        from: today,
        to: addCampusDays(today, 6),
      }
    : null,
);

let view = $state("today");

onMount(() => attach(personal));
</script>

{#snippet personal(panel: "schedule" | "shortcuts")}
  {#if panel === "schedule"}
    <OverviewTab signedData={data} {labels} {calendar} bind:view />
  {:else}
    <OverviewLinksGrid
      title={labels.shortcuts}
      workspaceCopy={data.copy.workspace}
      links={pins.apply(links)}
      {pins}
    />
  {/if}
{/snippet}
