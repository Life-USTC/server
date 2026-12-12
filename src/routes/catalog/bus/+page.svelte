<script lang="ts">
import { onMount } from "svelte";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";
import type { BusUserPreferenceSummary } from "@/features/bus/lib/bus-types";
import { CAMPUS_MAP_LINK } from "@/features/catalog-links/lib/catalog-link-catalog-official-services";
import {
  catalogLinkVisitHref,
  localizeCatalogLink,
} from "@/features/catalog-links/lib/catalog-links";
import BusTab from "@/features/workspace/components/BusTab.svelte";
import { getShellViewer } from "@/lib/shell/shell-viewer";
import type { PageData } from "./$types";
export let data: PageData;
let preferencesReady = false;
let preferencesFailed = false;
const shellViewer = getShellViewer();
$: viewerId = $shellViewer.viewer?.id ?? null;
$: viewerStatus = $shellViewer.status;
let mounted = false;
let resolvedViewerId: string | null | undefined;
$: viewerIdentity = `${viewerStatus}:${viewerId ?? ""}:${"public"}:${""}`;
$: if (mounted) resetPreferences(viewerIdentity);
function resetPreferences(_identity: string) {
  preferencesController?.abort();
  preferencesReady = false;
  preferencesFailed = viewerStatus === "error";
  signedIn = false;
  // Preserve choices made before the first shell response. Once an identity
  // is known, discard its planner whenever that identity becomes unavailable.
  if (resolvedViewerId !== undefined) {
    busData = data.bus;
    plannerInteracted = false;
    plannerVersion += 1;
  }
  if (viewerStatus === "ready") {
    resolvedViewerId = viewerId;
    void loadPreferences();
  }
}
let busData = data.bus;
let plannerInteracted = false;
let plannerVersion = 0;
let signedIn = false;
let preferencesController: AbortController | null = null;
async function loadPreferences() {
  preferencesController?.abort();
  const controller = new AbortController();
  preferencesController = controller;
  preferencesReady = false;
  preferencesFailed = false;
  if (!viewerId) {
    busData = data.bus;
    signedIn = false;
    preferencesReady = true;
    return;
  }
  try {
    const response = await fetch("/api/workspace/bus-preferences", {
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal,
    });
    if (controller.signal.aborted) return;
    if (response.status === 401) {
      signedIn = false;
      preferencesReady = true;
      return;
    }
    if (!response.ok) throw new Error(data.copy.bus.preferencesLoadFailed);
    const result = (await response.json()) as {
      preference: BusUserPreferenceSummary;
    };
    if (controller.signal.aborted) return;
    busData = data.bus ? { ...data.bus, preferences: result.preference } : null;
    signedIn = true;
    if (!plannerInteracted) plannerVersion += 1;
    preferencesReady = true;
  } catch {
    if (!controller.signal.aborted) preferencesFailed = true;
  }
}
async function retryPreferences() {
  if (viewerStatus === "error") {
    await shellViewer.retry();
    return;
  }
  if (viewerStatus === "ready") void loadPreferences();
}
onMount(() => {
  mounted = true;
  return () => preferencesController?.abort();
});
</script>

<svelte:head>
  <title>{data.copy.workspace.nav.bus.title} - Life@USTC</title>
</svelte:head>

<CollectionPage description={data.copy.workspace.nav.bus.description} panel={false} title={data.copy.workspace.nav.bus.title}>
  {#snippet actions()}
    <Button
      href={catalogLinkVisitHref(CAMPUS_MAP_LINK.slug)}
      rel="noopener noreferrer"
      target="_blank"
      variant="outline"
    >
      {localizeCatalogLink(CAMPUS_MAP_LINK, data.locale).title}
    </Button>
  {/snippet}

  {#if preferencesFailed}
    <Alert.Root variant="destructive">
      <Alert.Description>{data.copy.bus.preferencesLoadFailed}</Alert.Description>
      <Button variant="outline" onclick={() => void retryPreferences()}>{data.copy.bus.retry}</Button>
    </Alert.Root>
  {:else if !preferencesReady}
    <Skeleton class="h-9 w-32" />
  {/if}

  {#key `${plannerVersion}:${"public"}`}
  <BusTab
    busCopy={data.copy.bus}
    bus={busData}
    compact

    savePreferences={signedIn && preferencesReady}
    onPlannerChange={() => { plannerInteracted = true; }}
  />
  {/key}

</CollectionPage>
