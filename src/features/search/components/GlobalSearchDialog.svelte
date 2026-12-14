<script lang="ts">
import ArrowRightIcon from "@lucide/svelte/icons/arrow-right";
import XIcon from "@lucide/svelte/icons/x";
import { Button } from "#lib/components/ui/button/index.js";
import * as Dialog from "#lib/components/ui/dialog/index.js";
import { ScrollArea } from "#lib/components/ui/scroll-area/index.js";
import type { LayoutCopy } from "#lib/shell/layout-server-data.js";
import { createGlobalSearch } from "@/features/search/lib/global-search.svelte";
import type { AppLocale } from "@/i18n/config";
import { goto } from "$app/navigation";
import GlobalSearchField from "./GlobalSearchField.svelte";
import GlobalSearchResults from "./GlobalSearchResults.svelte";

let {
  copy,
  locale,
  open = $bindable(false),
}: {
  copy: LayoutCopy["globalSearch"];
  locale: AppLocale;
  open: boolean;
} = $props();

const search = createGlobalSearch({
  variant: "dialog",
  locale: () => locale,
  onNavigate: () => {
    open = false;
  },
});

$effect(() => {
  if (open) search.input.element?.focus();
  else search.update("", "navigation");
});

function openSearchPage() {
  const href = search.href;
  open = false;
  void goto(href, { refreshAll: true });
}
</script>

<Dialog.Root bind:open>
  <Dialog.Content
    class="w-[calc(100%-24px)] max-w-xl grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0 sm:max-w-xl [@media(max-height:30rem)]:max-h-[calc(100dvh-1rem)]"
    showCloseButton={false}
  >
    <Dialog.Title class="sr-only">{copy.title}</Dialog.Title>
    <div class="search-controls @container/search-dialog flex min-w-0 items-center gap-2 border-b px-[min(3vw,0.75rem)] py-2 [@media(max-height:30rem)]:py-1">
      <GlobalSearchField {search} {copy} />
      <Button
        aria-label={copy.viewAllResults}
        title={copy.viewAllResults}
        variant="ghost"
        class="hidden shrink-0 @max-[26rem]/search-dialog:size-11 @max-[26rem]/search-dialog:px-0 [@media(max-height:30rem)]:inline-flex"
        onclick={openSearchPage}
      >
        <span class="@max-[26rem]/search-dialog:hidden">{copy.allResults}</span>
        <ArrowRightIcon aria-hidden="true" />
      </Button>
      <Button
        icon={XIcon}
        aria-label={copy.close}
        class="icon-action shrink-0"
        onclick={() => { open = false; }}
        size="icon-sm"
        variant="ghost"
      />
    </div>

    <ScrollArea class="min-h-0 max-h-[min(60dvh,28rem)]">
      <div class="min-h-[min(8rem,32dvh)] p-2 [@media(max-height:30rem)]:py-1">
        <GlobalSearchResults {search} {copy} />
      </div>
    </ScrollArea>

    <div class="@container/results-action border-t px-4 py-2 [@media(max-height:30rem)]:hidden">
      <Button
        aria-label={copy.viewAllResults}
        class="w-full min-w-0 justify-center whitespace-normal px-2 py-2"
        onclick={openSearchPage}
        variant="ghost"
      >
        <span class="@max-[14rem]/results-action:hidden">{copy.viewAllResults}</span>
        <span class="@min-[14rem]/results-action:hidden">{copy.allResults}</span>
      </Button>
    </div>
  </Dialog.Content>
</Dialog.Root>

<style>
  /* At large text sizes the two icon buttons can crowd out the input. */
  @container search-dialog (width < 14rem) {
    .search-controls > :global(button) {
      min-width: 44px;
      min-height: 44px;
      max-width: 56px;
      max-height: 56px;
    }
  }
</style>
