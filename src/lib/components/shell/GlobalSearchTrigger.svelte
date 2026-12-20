<script lang="ts">
import SearchIcon from "@lucide/svelte/icons/search";
import { toolbarFieldClass } from "#lib/components/toolbar-control.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Kbd from "#lib/components/ui/kbd/index.js";
import type { LayoutCopy } from "#lib/shell/layout-server-data.js";

let {
  copy,
  onOpen,
  shortcutLabel,
}: {
  copy: LayoutCopy["globalSearch"];
  onOpen: () => void;
  shortcutLabel: string;
} = $props();
</script>

<div class="search-slot compact-toolbar @container/search flex w-[clamp(44px,2.75rem,56px)] shrink-0 lg:@min-[40rem]/topbar:w-60">
  <Button
    aria-label={copy.openSearch}
    aria-haspopup="dialog"
    title={copy.openSearch}
    class="{toolbarFieldClass} w-full max-w-sm justify-start gap-2 px-3 text-muted-foreground @min-[10rem]/search:mx-auto @max-[10rem]/search:size-11 @max-[10rem]/search:justify-center @max-[10rem]/search:p-0"
    onclick={onOpen}
    variant="outline"
  >
    <SearchIcon class="shrink-0" aria-hidden="true" />
    <span class="@max-[10rem]/search:hidden">{copy.title}</span>
    <span class="ml-auto hidden items-center @min-[15rem]/search:inline-flex">
      <Kbd.Root>{shortcutLabel}</Kbd.Root>
    </span>
  </Button>
</div>

<style>
  @container search (width < 10rem) {
    .search-slot :global(button) {
      min-width: 44px;
      min-height: 44px;
      max-width: 56px;
      max-height: 56px;
    }
  }
</style>
