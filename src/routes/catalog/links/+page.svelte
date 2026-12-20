<script lang="ts">
import { latestRead } from "#lib/browser/latest-read.svelte.js";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import DirectoryTabs from "#lib/components/DirectoryTabs.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import type { CatalogLinkPreferences } from "@/features/catalog-links/lib/catalog-links";
import LinkPinFeedback from "@/features/workspace/components/LinkPinFeedback.svelte";
import LinksTab from "@/features/workspace/components/LinksTab.svelte";
import { LinkPins } from "@/features/workspace/lib/link-pins.svelte";
import { sessionChanged, viewerHeaders } from "@/lib/api/expected-viewer";
import { CATALOG_LINKS_VIEWER_PATH } from "@/lib/navigation/internal-routes";
import { getShellViewer } from "@/lib/shell/shell-viewer";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
const shellViewer = getShellViewer();
const copy = $derived(data.copy.workspace);
const ownerId = $derived(
  $shellViewer.status === "ready" ? $shellViewer.viewer?.id : undefined,
);
let attempt = $state(0);
const preferences = latestRead(
  () => (ownerId ? { ownerId, locale: data.locale, attempt } : null),
  async ({ ownerId }, signal) => {
    const response = await fetch(
      `${CATALOG_LINKS_VIEWER_PATH}?view=preferences`,
      {
        cache: "no-store",
        credentials: "same-origin",
        headers: viewerHeaders(ownerId),
        signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      },
    );
    if (sessionChanged(response)) return "stale" as const;
    if (!response.ok) return null;
    const result: CatalogLinkPreferences & { signedIn: boolean } =
      await response.json();
    if (!result.signedIn) return "stale" as const;
    if (!Array.isArray(result.pinnedSlugs) || !result.clickStats) return null;
    return new LinkPins(ownerId, result);
  },
);

function retry() {
  if ($shellViewer.status === "error") void shellViewer.retry();
  else attempt += 1;
}
</script>

<svelte:head>
  <title>{copy.nav.links.title} - Life@USTC</title>
</svelte:head>

<CollectionPage
  description={copy.nav.links.description}
  panel={false}
  title={copy.nav.links.title}
>
  {#snippet before()}<DirectoryTabs />{/snippet}
  {#if preferences.value === "stale"}
    <LinkPinFeedback copy={copy.linkHub} stale />
  {:else if $shellViewer.status === "error" || preferences.value === null}
    <Alert.Root variant="destructive">
      <Alert.Description>{copy.linkHub.loadFailed}</Alert.Description>
      <Button variant="outline" onclick={retry}>{copy.linkHub.retry}</Button>
    </Alert.Root>
  {/if}
  <LinksTab
    common={data.copy.common}
    workspaceCopy={copy}
    links={data.links}
    pins={preferences.value === "stale" ? undefined : preferences.value ?? undefined}
  />
</CollectionPage>
