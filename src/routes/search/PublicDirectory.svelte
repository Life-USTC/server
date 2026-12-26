<script lang="ts">
import MessageCircle from "@lucide/svelte/icons/message-circle";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import DirectoryTabs from "#lib/components/DirectoryTabs.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import GlobalSearchField from "@/features/search/components/GlobalSearchField.svelte";
import GlobalSearchResults from "@/features/search/components/GlobalSearchResults.svelte";
import { createGlobalSearch } from "@/features/search/lib/global-search.svelte";
import { getShellViewer } from "@/lib/shell/shell-viewer";
import { afterNavigate, goto } from "$app/navigation";
import { page } from "$app/state";
import type { PageData as DirectoryData } from "./$types";

type PageData = Extract<DirectoryData, { selection: null }>;

let { data }: { data: PageData } = $props();

const search = createGlobalSearch({
  variant: "page",
  locale: () => data.locale,
  onQueryChange(query) {
    const current = page.shallow?.url ?? page.url;
    const next = new URL(current.href);
    if (query) next.searchParams.set("q", query);
    else next.searchParams.delete("q");
    if (next.href !== current.href) {
      void goto(next, { shallow: true, replace: true, state: page.state });
    }
  },
});

const viewer = getShellViewer();
function askAssistant(event: MouseEvent) {
  const owner = $viewer?.status === "ready" && $viewer.viewer?.id;
  const query = search.input.text.trim();
  if (
    !owner ||
    !query ||
    event.button ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  event.preventDefault();
  // A draft belongs to this navigation and this signed-in viewer. It never
  // starts a model call, travels in a URL or goes through a login redirect.
  void goto("/assistant", {
    state: { assistantDraft: { owner, query: query.slice(0, 1200) } },
  });
}

afterNavigate(({ to, shallow, type }) => {
  if (!to || (shallow && type === "goto")) return;
  const query = to.url.searchParams.get("q") ?? "";
  search.update(query, "navigation");
  if (query.trim()) search.input.element?.focus();
});
</script>

<svelte:head><title>{data.copy.pageTitle} - Life@USTC</title></svelte:head>

<CollectionPage title={data.copy.pageTitle} width="reading" panel={false}>
  {#snippet actions()}
    {#if data.assistant}<Button variant="outline" href="/assistant" onclick={askAssistant}>
        <MessageCircle aria-hidden="true" />{data.copy.assistant}
      </Button>{/if}
  {/snippet}
  {#snippet before()}<DirectoryTabs />{/snippet}
  {#snippet toolbar()}
    <GlobalSearchField {search} copy={data.copy} />
  {/snippet}

  <GlobalSearchResults {search} copy={data.copy} />
</CollectionPage>
