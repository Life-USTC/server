<script lang="ts">
import MapIcon from "@lucide/svelte/icons/map";
import { latestRead } from "#lib/browser/latest-read.svelte.js";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";
import { CAMPUS_MAP_LINK } from "@/features/catalog-links/lib/catalog-link-catalog-official-services";
import {
  catalogLinkVisitHref,
  localizeCatalogLink,
} from "@/features/catalog-links/lib/catalog-links";
import BusTab from "@/features/workspace/components/BusTab.svelte";
import { readBusPreference } from "@/features/workspace/lib/bus-preferences.svelte";
import { getShellViewer } from "@/lib/shell/shell-viewer";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
const shell = getShellViewer();
const viewer = $derived(
  $shell.status === "ready" ? ($shell.viewer?.id ?? null) : undefined,
);
let attempt = $state(0);
const preferences = latestRead(
  () => (viewer ? { viewer, attempt } : null),
  (request, signal) => readBusPreference(request.viewer, signal),
);
const failed = $derived(
  $shell.status === "error" || preferences.value === null,
);
const loading = $derived(
  viewer === undefined || (viewer && preferences.value === undefined),
);

function retryPreferences() {
  if ($shell.status === "error") void shell.retry();
  else attempt++;
}

// Keep edits made during the initial public load. Once a viewer is known,
// a change or loss of identity retires that planner and its pending saves.
let previousViewer: string | null | undefined;
let planner = $state(Symbol());
$effect.pre(() => {
  const current = viewer;
  if (previousViewer !== undefined && previousViewer !== current)
    planner = Symbol();
  previousViewer = current;
});
</script>

<svelte:head>
  <title>{data.copy.workspace.nav.bus.title} - Life@USTC</title>
</svelte:head>

<CollectionPage actionsClass="w-auto self-center" width="reading" title={data.copy.workspace.nav.bus.title}>
  {#snippet actions()}
    <Button href="/campus/map?tab=bus&panel=schedule" variant="outline">{data.locale==="zh-cn"?"地图看校车":"Shuttles on campus map"}</Button>
    <Button
      icon={MapIcon}
      class="max-[22rem]:px-3 max-[22rem]:[&_svg]:hidden"
      href={catalogLinkVisitHref(CAMPUS_MAP_LINK.slug)}
      rel="noopener noreferrer"
      target="_blank"
      variant="outline"
    >
      {localizeCatalogLink(CAMPUS_MAP_LINK, data.locale).title}
    </Button>
  {/snippet}

  {#if preferences.value === "session-changed"}
    <Alert.Root variant="destructive" class="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Alert.Description>{data.copy.bus.preferences.sessionChanged}</Alert.Description>
      <Button variant="outline" onclick={() => window.location.reload()}>{data.copy.bus.retry}</Button>
    </Alert.Root>
  {:else if failed}
    <Alert.Root variant="destructive" class="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Alert.Description>{data.copy.bus.preferencesLoadFailed}</Alert.Description>
      <Button variant="outline" onclick={retryPreferences}>{data.copy.bus.retry}</Button>
    </Alert.Root>
  {:else if loading}
    <Skeleton class="h-9 w-32" />
  {/if}

  {#key planner}
    <BusTab
      busCopy={data.copy.bus}
      bus={data.bus}
      savedPreference={preferences.value === "session-changed" ? undefined : preferences.value}
      {viewer}
    />
  {/key}
</CollectionPage>
